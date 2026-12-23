import { describe, expect, it } from "vitest";
import { createApp } from "./app";
import { pinToday } from "./analysis";
import { loadConfig } from "./config";
import { createDb } from "./db";
import * as t from "./db/schema";
import * as repo from "./repo";
import type { Block, Settings, Workout } from "../shared/types";
import type { BlockSummary } from "../shared/blocks";

/** Blocks shown in time (docs/decisions/fartlek-triathlon.md): when they are, their weeks' targets, and that the runner's own are left alone. */
const TODAY = "2026-11-19", THIS = "2026-11-16", NEXT = "2026-11-23";
const json = (body: unknown, method = "POST") => ({ method, body: JSON.stringify(body), headers: { "content-type": "application/json", origin: "http://localhost:5173" } });
type Data = { blocks: (Block & { summary: BlockSummary })[]; recentMin?: number };
async function setup(sports: Settings["sports"] = ["bike", "swim"]) {
  const db = createDb(":memory:");
  pinToday(db, () => TODAY);
  const app = createApp(db, loadConfig({ AUTH_MODE: "dev" } as NodeJS.ProcessEnv));
  const call = async <T,>(p: string, init?: RequestInit, status = 200) => { const r = await app.request(`/api${p}`, init); expect(r.status, `${p} ${await r.clone().text()}`).toBe(status); return r.json() as Promise<T>; };
  await call("/settings", json({ ...(await call<Settings>("/settings")), sports }, "PUT"));
  const make = (b: object = {}) => call<{ id: number }>("/blocks", json({ kind: "build", startWeek: THIS, weeks: 4, ...b }), 201);
  const ride = (b: object = {}) => call<Workout>("/workouts", json({ date: "2026-11-17", type: "cross", sport: "bike", effort: "threshold", durationMin: 60, ...b }));
  return { db, call, make, ride, block: async () => (await call<Data>("/blocks")).blocks[0] };
}

describe("a block in time", () => {
  it("is one with a goal in time, or with rides and no goal; a goal in run km keeps it a run block", async () => {
    const { call, make, ride, block } = await setup();
    const { id } = await make();
    expect((await block()).summary).not.toHaveProperty("time");
    await ride();
    const none = (await block()).summary;
    expect(none.time).toMatchObject({ goalMin: null, soFarS: null });
    expect(none.key).toMatchObject({ total: 1, soFar: 1, doneSoFar: 0 });
    await call(`/blocks/${id}`, json({ goalKm: 120 }, "PATCH"));
    expect((await block()).summary).not.toHaveProperty("time");
    await call(`/blocks/${id}`, json({ goalSports: { bike: 1200, run: 600 } }, "PATCH"));
    const time = (await block()).summary.time!;
    expect(time.goalMin).toBe(1800);
    expect(time.weeks.reduce((s, w) => s + w.targetMin!, 0)).toBe(1800);
    expect(time.weeks.map((w) => w.lighter)).toEqual([false, false, false, true]);
    expect(time.rows).toEqual([{ sport: "bike", doneS: 0, goalMin: 1200, load: 0 }, { sport: "run", doneS: 0, goalMin: 600, load: 0 }]);
    // The week's only session is due, so the whole of this week's target is.
    expect(time.soFarS).toBe(time.weeks[0].targetMin! * 60);
  });

  it("answers a runner as before, also with a goal in time left from before", async () => {
    const { call, make, ride, block } = await setup([]);
    await make({ goalMin: 1200 });
    await ride();
    expect((await block()).summary).not.toHaveProperty("time");
    expect(await call<Data>("/blocks")).not.toHaveProperty("recentMin");
  });

  it("counts what was done per sport, and leaves a walk of its own out of both time and load", async () => {
    const { db, call, make, block } = await setup();
    await make({ goalMin: 1200 });
    const act = (id: number, typeKey: string, date: string, durationS: number) => db.insert(t.activities).values({
      id: String(id), userId: 1, name: typeKey, typeKey, isRun: typeKey === "running", date, startTimeLocal: `${date} 08:00:00`, durationS, movingS: durationS, distanceM: 10_000, avgHr: 140,
    } as typeof t.activities.$inferInsert).run();
    act(1, "cycling", "2026-11-17", 7200); act(2, "running", "2026-11-18", 3600); act(3, "walking", "2026-11-18", 5000); act(4, "cycling", "2026-11-10", 4 * 3600); act(5, "walking", "2026-11-10", 5000);
    const time = (await block()).summary.time!;
    expect(time.doneS).toBe(10_800);
    expect(time.rows.map((r) => [r.sport, r.doneS])).toEqual([["bike", 7200], ["run", 3600]]);
    expect(time.rows.every((r) => r.load > 0)).toBe(true);
    // Four hours in one of the last four whole weeks; this week is not in it.
    expect((await call<Data>("/blocks")).recentMin).toBe(60);
  });

  it("saves the runner's minutes for a week beside its km and note, and nothing else ever writes them", async () => {
    const { db, call, make, block } = await setup();
    const { id } = await make({ goalMin: 1800 });
    const targets = () => Object.fromEntries(repo.getTargets(db, 1, THIS, "2026-12-13"));
    await block();
    expect(targets()).toEqual({});
    await call(`/targets/${NEXT}`, json({ km: 40, note: "backoff" }, "PUT"));
    await call(`/blocks/${id}`, json({ weekMinutes: { [NEXT]: 300, "2026-11-30": 600 } }, "PATCH"));
    expect(targets()).toEqual({ [NEXT]: { km: 40, minutes: 300, note: "backoff" }, "2026-11-30": { km: null, minutes: 600, note: null } });
    expect((await block()).summary.time!.weeks.slice(1, 3)).toMatchObject([{ targetMin: 300, set: true, lighter: true }, { targetMin: 600, set: true, lighter: false }]);
    // A new km target from the week view keeps the minutes.
    await call(`/targets/${NEXT}`, json({ km: 45, note: null }, "PUT"));
    expect(targets()[NEXT]).toEqual({ km: 45, minutes: 300, note: null });
    await call(`/blocks/${id}`, json({ weekMinutes: { [NEXT]: null, "2026-11-30": null } }, "PATCH"));
    expect(targets()).toEqual({ [NEXT]: { km: 45, minutes: null, note: null } });
    for (const weekMinutes of [{ "2026-11-24": 60 }, { "2027-01-04": 60 }, { [NEXT]: -1 }, [60]]) await call(`/blocks/${id}`, json({ weekMinutes }, "PATCH"), 400);
  });
});
