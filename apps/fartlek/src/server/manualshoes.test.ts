import { describe, expect, it } from "vitest";
import { createApp } from "./app";
import { loadConfig } from "./config";
import { createDb } from "./db";
import { syncProvider, syncShoes } from "./sync";
import type { Provider } from "./providers/types";
import * as schema from "./db/schema";
import { addDays } from "../shared/dates";
import type { ShoeRow } from "./shoes";

const ORIGIN = "http://localhost:5173";
const config = loadConfig({ AUTH_MODE: "dev" } as NodeJS.ProcessEnv);
const send = (body: unknown, method = "POST") => ({ method, body: JSON.stringify(body), headers: { "content-type": "application/json", origin: ORIGIN } });

async function setup() {
  const db = createDb(":memory:");
  const app = createApp(db, config);
  await app.request("/api/settings");
  return { db, app };
}

const syncing = (activities: Awaited<ReturnType<Provider["activities"]>>, shoes?: Provider["shoes"]): Provider => ({
  name: "intervals.icu", pageSize: 20,
  activities: async (page) => page ? [] : activities,
  detail: async () => { throw new Error("no detail"); },
  wellness: async () => [],
  shoes,
});
const run = (id: string, start: string, distanceM = 8000) =>
  ({ id, name: "Löpning", typeKey: "running", startTimeLocal: start, distanceM, durationS: 2700, avgHr: 145, maxHr: 160, elevationGain: 20, zoneSecs: null, eventType: "training" });

const shoes = async (app: ReturnType<typeof createApp>) => (await (await app.request("/api/shoes")).json()) as ShoeRow[];
const add = async (app: ReturnType<typeof createApp>, body: Record<string, unknown>) => ((await (await app.request("/api/shoes", send(body))).json()) as { id: string }).id;

describe("the runner's own shoes", () => {
  it("adds, edits and deletes a pair, with at most one default", async () => {
    const { app } = await setup();
    expect((await app.request("/api/shoes", send({ model: "x" }))).status).toBe(400);
    const a = await add(app, { name: "Daily", km: 120, limitKm: 700, isDefault: true });
    const b = await add(app, { name: "Race", isDefault: true });
    let list = await shoes(app);
    expect(list.find((s) => s.id === a)).toMatchObject({ source: "manual", km: 120, limitKm: 700, isDefault: false });
    expect(list.find((s) => s.id === b)).toMatchObject({ isDefault: true, limitKm: null, km: 0 });
    expect((await app.request(`/api/shoes/${b}`, send({ name: "Race flats", isDefault: true, retired: true }, "PUT"))).status).toBe(200);
    list = await shoes(app);
    expect(list.find((s) => s.id === b)).toMatchObject({ name: "Race flats", retired: true, isDefault: false }); // a retired pair is never the default
    expect((await app.request("/api/shoes/manual:nope", send({ name: "x" }, "PUT"))).status).toBe(404);
    expect((await app.request(`/api/shoes/${a}`, { method: "DELETE", headers: { origin: ORIGIN } })).status).toBe(200);
    expect((await shoes(app)).map((s) => s.id)).toEqual([b]);
  });

  it("counts km as the starting km plus the runs picked, and gives a new run the default pair", async () => {
    const { db, app } = await setup();
    const daily = await add(app, { name: "Daily", km: 100, isDefault: true });
    const other = await add(app, { name: "Other" });
    db.update(schema.shoes).set({ firstUsed: "2026-01-01" }).run(); // these runs are from the past: count from before them
    await syncProvider(db, 1, syncing([run("garmin:1", "2026-11-02 07:00:00", 8000), run("garmin:2", "2026-11-03 07:00:00", 10000)]), { today: "2026-11-04", wellnessDays: 0 });
    let d = await (await app.request("/api/activities/garmin:1")).json() as { shoe: { id: string | null; options: { id: string }[] } };
    expect(d.shoe.id).toBe(daily);
    expect(d.shoe.options.map((o) => o.id).sort()).toEqual([daily, other].sort());
    expect((await shoes(app)).find((s) => s.id === daily)).toMatchObject({ km: 118, runs: 2, lastUsed: "2026-11-03" });

    expect((await app.request("/api/activities/garmin:2/shoe", send({ shoeId: other }, "PUT"))).status).toBe(200);
    const list = await shoes(app);
    expect(list.find((s) => s.id === daily)).toMatchObject({ km: 108, runs: 1 });
    expect(list.find((s) => s.id === other)).toMatchObject({ km: 10, runs: 1 });
    expect((await app.request("/api/activities/garmin:2/shoe", send({ shoeId: null }, "PUT"))).status).toBe(200);
    expect((await shoes(app)).find((s) => s.id === other)).toMatchObject({ km: 0, runs: 0 });
    expect((await app.request("/api/activities/garmin:2/shoe", send({ shoeId: "garmin:someone-elses" }, "PUT"))).status).toBe(400);

    // A retired pair is no longer offered, except on a run that was done in it, so that run still shows its pair.
    await app.request("/api/activities/garmin:2/shoe", send({ shoeId: other }, "PUT"));
    await app.request(`/api/shoes/${other}`, send({ name: "Other", retired: true }, "PUT"));
    const opts = async (id: string) => ((await (await app.request(`/api/activities/${id}`)).json()) as typeof d).shoe.options.map((o) => o.id);
    expect(await opts("garmin:1")).toEqual([daily]);
    expect((await opts("garmin:2")).sort()).toEqual([daily, other].sort());

    // Deleting the pair leaves the run, without a pair.
    await app.request(`/api/shoes/${daily}`, { method: "DELETE", headers: { origin: ORIGIN } });
    d = await (await app.request("/api/activities/garmin:1")).json() as typeof d;
    expect(d.shoe.id).toBeNull();
  });

  it("counts the runs from the day the km were given, and again from the day they are changed", async () => {
    const { db, app } = await setup();
    const id = await add(app, { name: "Daily", km: 300, isDefault: true });
    const since = (await shoes(app))[0].since!;
    expect(since).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    // Before the day the km were given: the number already holds it. From that day on: added.
    await syncProvider(db, 1, syncing([run("garmin:old", `${addDays(since, -3)} 07:00:00`, 10000), run("garmin:new", `${since} 07:00:00`, 6000)]), { today: since, wellnessDays: 0 });
    db.insert(schema.activityShoes).values({ userId: 1, activityId: "garmin:old", shoeId: id }).onConflictDoNothing().run();
    expect((await shoes(app))[0]).toMatchObject({ km: 306, runs: 1 });
    // Saving the form with the total shown changes nothing; another total adjusts the starting km to match.
    await app.request(`/api/shoes/${id}`, send({ name: "Daily", km: 306, isDefault: true }, "PUT"));
    expect((await shoes(app))[0]).toMatchObject({ km: 306, runs: 1 });
    await app.request(`/api/shoes/${id}`, send({ name: "Daily", km: 400, isDefault: true }, "PUT"));
    expect((await shoes(app))[0]).toMatchObject({ km: 400 });
  });

  it("suggests a pair's km from the day it was first used, leaving out today", async () => {
    const { db, app } = await setup();
    const id = await add(app, { name: "Probe" });
    const today = (await shoes(app))[0].since!;
    await syncProvider(db, 1, syncing([
      run("garmin:a", "2026-03-01 07:00:00", 10000), run("garmin:b", "2026-06-01 07:00:00", 5500),
      run("garmin:today", `${today} 07:00:00`, 8000), run("garmin:before", "2026-01-10 07:00:00", 20000),
    ]), { today, wellnessDays: 0 });
    const est = async (from: string) => (await app.request(`/api/shoes/estimate?from=${from}`)).json();
    expect(await est("2026-03-01")).toEqual({ km: 15.5, runs: 2, firstRun: "2026-01-10" }); // today's 8 km come on top of the pair, not into the estimate
    expect(await est("2025-12-01")).toMatchObject({ km: 35.5, runs: 3, firstRun: "2026-01-10" }); // earlier than Fartlek's first run: a floor
    expect(await est(today)).toMatchObject({ km: 0, runs: 0 });
    expect((await app.request("/api/shoes/estimate?from=2099-01-01")).status).toBe(400);
    expect((await app.request("/api/shoes/estimate")).status).toBe(400);
    void id;
  });

  it("is left alone when a sync replaces the pairs a connection gives", async () => {
    const { db, app } = await setup();
    const mine = await add(app, { name: "Mine", km: 50 });
    const gear = [{ id: "icu:g1", name: "From intervals", model: null, distanceM: 200_000, limitM: null, firstUsed: null, retired: false }];
    await syncShoes(db, 1, syncing([], async () => gear));
    expect((await shoes(app)).map((s) => s.id).sort()).toEqual([mine, "icu:g1"].sort());
    await syncShoes(db, 1, syncing([], async () => []));
    expect((await shoes(app)).map((s) => s.id)).toEqual([mine]); // the pair deleted at the source goes, mine stays
  });

  it("carries the pair over when an uploaded run becomes the synced one", async () => {
    const { db, app } = await setup();
    const daily = await add(app, { name: "Daily", isDefault: true });
    db.update(schema.shoes).set({ firstUsed: "2026-01-01" }).run();
    const res = await app.request("/api/activities/manual", send({ date: "2026-11-03", time: "07:00", sport: "run", durationMin: 45, distanceKm: 8 }));
    const { id } = await res.json() as { id: string };
    expect(((await (await app.request(`/api/activities/${id}`)).json()) as { shoe: { id: string } }).shoe.id).toBe(daily);
    await syncProvider(db, 1, syncing([run("garmin:9", "2026-11-03 07:00:00")]), { today: "2026-11-04", wellnessDays: 0 });
    expect(((await (await app.request("/api/activities/garmin:9")).json()) as { shoe: { id: string } }).shoe.id).toBe(daily);
    expect((await shoes(app)).find((s) => s.id === daily)?.runs).toBe(1);
  });
});
