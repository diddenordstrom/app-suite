import { describe, expect, it } from "vitest";
import { createApp } from "./app";
import { loadConfig } from "./config";
import { createDb } from "./db";
import { syncProvider } from "./sync";
import type { Provider } from "./providers/types";
import { activityLoad, rpeIntensity } from "../shared/load";

const ORIGIN = "http://localhost:5173";
const config = loadConfig({ AUTH_MODE: "dev" } as NodeJS.ProcessEnv);
const send = (body: unknown, method = "POST") => ({ method, body: JSON.stringify(body), headers: { "content-type": "application/json", origin: ORIGIN } });

async function setup() {
  const db = createDb(":memory:");
  const app = createApp(db, config);
  await app.request("/api/settings");
  return { db, app };
}

const syncing = (activities: Awaited<ReturnType<Provider["activities"]>>): Provider => ({
  name: "test", pageSize: 20,
  activities: async (page) => page ? [] : activities,
  detail: async () => { throw new Error("no detail"); },
  wellness: async () => [],
});
const garminRun = (id: string, start: string, typeKey = "running") =>
  ({ id, name: "Löpning", typeKey, startTimeLocal: start, distanceM: 8000, durationS: 2700, avgHr: 145, maxHr: 160, elevationGain: 20, zoneSecs: null, eventType: "training" });

describe("activities logged by hand", () => {
  it("logs a run from a planned session, ticks it off, and keeps sRPE and the note", async () => {
    const { db, app } = await setup();
    const w = await (await app.request("/api/workouts", send({ date: "2026-11-03", type: "easy", distanceKm: 8 }))).json() as { id: number };
    const res = await app.request("/api/activities/manual", send({ date: "2026-11-03", sport: "run", durationMin: 45, distanceKm: 8, rpe: 4, note: "Lugnt", workoutId: w.id }));
    expect(res.status).toBe(200);
    const { id } = await res.json() as { id: string };
    expect(id).toMatch(/^manual:/);
    expect(db.$client.prepare("select type_key as k, distance_m as d, duration_s as s, is_run as r, start_time_local as t from activities").get())
      .toEqual({ k: "running", d: 8000, s: 2700, r: 1, t: "2026-11-03 12:00:00" });
    expect(db.$client.prepare("select manual_activity_id as m from workouts").get()).toEqual({ m: id });
    expect(db.$client.prepare("select rpe, note from activity_logs").get()).toEqual({ rpe: 4, note: "Lugnt" });
  });

  it("checks what is sent", async () => {
    const { app } = await setup();
    expect((await app.request("/api/activities/manual", send({ date: "2026-11-03", sport: "run" }))).status).toBe(400);
    expect((await app.request("/api/activities/manual", send({ date: "2026-11-03", sport: "dance", durationMin: 30 }))).status).toBe(400);
    expect((await app.request("/api/activities/manual", send({ date: "2026-11-03", sport: "run", durationMin: 30, rpe: 11 }))).status).toBe(400);
    expect((await app.request("/api/activities/manual", send({ date: "2026-11-03", sport: "run", durationMin: 30, time: "25:00" }))).status).toBe(400);
    expect((await app.request("/api/activities/manual", send({ date: "2026-11-03", sport: "run", durationMin: 30, workoutId: 99 }))).status).toBe(404);
  });

  it("deletes only runs logged by hand, and opens the planned session again", async () => {
    const { db, app } = await setup();
    const w = await (await app.request("/api/workouts", send({ date: "2026-11-03", type: "easy", distanceKm: 8 }))).json() as { id: number };
    const { id } = await (await app.request("/api/activities/manual", send({ date: "2026-11-03", sport: "run", durationMin: 45, rpe: 4, workoutId: w.id }))).json() as { id: string };
    expect((await app.request(`/api/activities/${encodeURIComponent(id)}`, { method: "DELETE", headers: { origin: ORIGIN } })).status).toBe(200);
    expect(db.$client.prepare("select count(*) as n from activities").get()).toEqual({ n: 0 });
    expect(db.$client.prepare("select count(*) as n from activity_logs").get()).toEqual({ n: 0 });
    expect(db.$client.prepare("select manual_activity_id as m from workouts").get()).toEqual({ m: null });
    expect((await app.request("/api/activities/garmin:1", { method: "DELETE", headers: { origin: ORIGIN } })).status).toBe(400);
  });

  it("the watch wins: a synced run the same day and sport takes over, with the log and plan link", async () => {
    const { db, app } = await setup();
    const w = await (await app.request("/api/workouts", send({ date: "2026-11-03", type: "easy", distanceKm: 8 }))).json() as { id: number };
    await app.request("/api/activities/manual", send({ date: "2026-11-03", sport: "run", durationMin: 40, rpe: 4, note: "Lugnt", workoutId: w.id }));
    await app.request("/api/activities/manual", send({ date: "2026-11-03", sport: "bike", durationMin: 60 }));
    const res = await syncProvider(db, 1, syncing([garminRun("garmin:7", "2026-11-03 07:10:00")]), { today: "2026-11-04", wellnessDays: 0 });
    expect(res).toMatchObject({ added: 0, updated: 1 });
    const rows = db.$client.prepare("select id, duration_s as s, detail_status as d from activities order by id").all() as { id: string; s: number; d: string }[];
    expect(rows.map((r) => r.id.startsWith("manual:") ? "manual" : r.id)).toEqual(["garmin:7", "manual"]); // the bike ride stays
    expect(rows[0]).toMatchObject({ s: 2700, d: "failed" }); // its detail was fetched (this provider has none to give)
    expect(db.$client.prepare("select activity_id as a, rpe, note from activity_logs").get()).toEqual({ a: "garmin:7", rpe: 4, note: "Lugnt" });
    expect(db.$client.prepare("select manual_activity_id as m from workouts").get()).toEqual({ m: "garmin:7" });
  });

  it("a second hand-logged run on a double day stays when the watch has only one", async () => {
    const { db, app } = await setup();
    await app.request("/api/activities/manual", send({ date: "2026-11-03", sport: "run", durationMin: 40, time: "07:00" }));
    await app.request("/api/activities/manual", send({ date: "2026-11-03", sport: "run", durationMin: 20, time: "18:00" }));
    await syncProvider(db, 1, syncing([garminRun("garmin:7", "2026-11-03 07:05:00")]), { today: "2026-11-04", wellnessDays: 0 });
    const ids = (db.$client.prepare("select id from activities order by start_time_local").all() as { id: string }[]).map((r) => r.id);
    expect(ids[0]).toBe("garmin:7");
    expect(ids[1]).toMatch(/^manual:/);
  });
});

describe("light mode", () => {
  it("is on without a watch until something comes from one", async () => {
    const { db, app } = await setup();
    const light = async () => ((await (await app.request("/api/garmin")).json()) as { light: boolean }).light;
    expect(await light()).toBe(true);
    await app.request("/api/activities/manual", send({ date: "2026-11-03", sport: "run", durationMin: 40 }));
    expect(await light()).toBe(true);
    await syncProvider(db, 1, syncing([garminRun("garmin:7", "2026-11-04 07:00:00")]), { today: "2026-11-05", wellnessDays: 0 });
    expect(await light()).toBe(false);
  });
});

describe("load from session RPE", () => {
  it("is used without pace against a threshold or a heart rate, and grows with the RPE", () => {
    const run = { typeKey: "running", isRun: true, distanceM: 8000, durationS: 3600, avgHr: null, gapRatio: null };
    expect(activityLoad({ ...run, rpe: null }, null).method).toBe("duration");
    const easy = activityLoad({ ...run, rpe: 3 }, null);
    const hard = activityLoad({ ...run, rpe: 8 }, null);
    expect(easy.method).toBe("sRPE");
    expect(easy.load).toBe(Math.round(rpeIntensity(3) ** 2 * 100));
    expect(hard.load).toBeGreaterThan(easy.load);
    // Pace against a threshold still comes first.
    expect(activityLoad({ ...run, rpe: 8 }, { date: "2026-01-01", paceSecPerKm: 270, hr: 170 } as never).method).toBe("rTSS");
  });
});
