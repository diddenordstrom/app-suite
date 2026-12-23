import { describe, expect, it } from "vitest";
import { createApp } from "./app";
import { pinToday } from "./analysis";
import { loadConfig } from "./config";
import { createDb } from "./db";
import * as repo from "./repo";
import { addDays } from "../shared/dates";
import type { RepeatWeek, RepeatWeekRes } from "../shared/repeatweek";
import type { Settings, Workout } from "../shared/types";

/** "Kopiera veckan" (docs/decisions/fartlek-repeat-week.md): what is shown is what is written, and undo puts everything back. */
const TODAY = "2026-11-19", W1 = "2026-11-09", W2 = "2026-11-16", W3 = "2026-11-23";
const json = (body: unknown, method = "POST") => ({ method, body: JSON.stringify(body), headers: { "content-type": "application/json", origin: "http://localhost:5173" } });
async function setup(o: Partial<Settings> = {}) {
  const db = createDb(":memory:");
  pinToday(db, () => TODAY);
  const app = createApp(db, loadConfig({ AUTH_MODE: "dev" } as NodeJS.ProcessEnv));
  const call = async <T,>(p: string, init?: RequestInit, status = 200) => { const r = await app.request(`/api${p}`, init); expect(r.status, `${p} ${await r.clone().text()}`).toBe(status); return r.json() as Promise<T>; };
  await call("/settings", json({ ...(await call<Settings>("/settings")), ...o }, "PUT"));
  const add = (b: Record<string, unknown>) => call<Workout>("/workouts", json(b));
  const list = (ws = W3) => repo.listWorkouts(db, 1, ws, addDays(ws, 6));
  const view = (ws = W3) => call<RepeatWeek>(`/plan/repeat-week?weekStart=${ws}`);
  const post = (v: RepeatWeek, pick: "same" | "build" | "light", status = 200) =>
    call<{ ids: number[]; removed: Workout[]; targetBefore: unknown }>("/plan/repeat-week", json({ weekStart: v.weekStart, pick, stamp: v.options[pick].stamp, replace: v.replaces.map((w) => w.id) }), status);
  const target = (ws: string) => repo.getTargets(db, 1, ws, ws).get(ws) ?? null;
  const runs = async (ws: string, kms: number[]) => { for (const [i, km] of kms.entries()) await add({ date: addDays(ws, i * 2), type: i === kms.length - 1 ? "long" : "easy", distanceKm: km }); };
  return { db, call, add, list, view, post, target, runs };
}

describe("a run week", () => {
  it("writes the week that was shown, in place of the planned one, and undo puts sessions and target back", async () => {
    const { call, add, list, view, post, target, runs } = await setup();
    await runs(W2, [8, 8, 14]);
    const old = await add({ date: "2026-11-24", type: "easy", distanceKm: 5, notes: "mine" });
    await call(`/targets/${W3}`, json({ km: 25, note: "taper" }, "PUT"));
    const before = { list: list(), target: target(W3) };
    const v = await view();
    expect(v).toMatchObject({ mixed: false, passed: null, replaces: [{ id: old.id }] });
    const shown = v.options.build.items.map((w) => [w.date, w.distanceKm]);
    expect(v.options.build.after.rows[0].weekM).toBeGreaterThan(v.options.build.before.rows[0].weekM);
    const r = await post(v, "build");
    expect(list().map((w) => [w.date, w.distanceKm])).toEqual(shown);
    expect(target(W3)).toEqual({ km: v.options.build.after.rows[0].weekM / 1000, minutes: null, note: null });
    await call("/plan/repeat-week/undo", json({ weekStart: W3, ids: r.ids, restore: r.removed, targetBefore: r.targetBefore }));
    expect({ list: list(), target: target(W3) }).toEqual(before);
  });

  it("leaves no target where neither week had one, and marks a lighter week", async () => {
    const { view, post, target, runs } = await setup();
    await runs(W2, [8, 8, 14]);
    await post(await view(), "same");
    expect(target(W3)).toBeNull();
    await post(await view(), "light");
    expect(target(W3)).toEqual({ km: null, minutes: null, note: "backoff" });
  });

  it("builds on the week before a lighter one, while a straight copy is always of the last", async () => {
    const { call, view, runs } = await setup();
    await runs(W1, [10, 10, 16]);
    await runs(W2, [7, 7, 11]);
    await call(`/targets/${W2}`, json({ note: "backoff" }, "PUT"));
    const v = await view();
    expect(v.passed).toBe("light");
    expect([v.options.same.source, v.options.build.source, v.options.light.source]).toEqual([W2, W1, W1]);
  });

  it("is refused when the week changed after it was shown", async () => {
    const { add, view, post, runs, list } = await setup();
    await runs(W2, [8, 14]);
    const v = await view();
    await add({ date: "2026-11-25", type: "easy", distanceKm: 5 });
    await post(v, "same", 409);
    const v2 = await view();
    await add({ date: "2026-11-22", type: "easy", distanceKm: 5 });
    await post(v2, "same", 409);
    expect(list()).toHaveLength(1);
  });

  it("has nothing to copy from an empty week, never copies to a race week or a week that has started, and leaves a race behind", async () => {
    const { call, add, view, runs } = await setup();
    expect(await view()).toMatchObject({ ok: false, reason: "empty" });
    await runs(W2, [8, 14]);
    await add({ date: "2026-11-22", type: "race", distanceKm: 10 });
    expect((await view()).options.same.items.map((w) => w.type)).toEqual(["easy", "long"]);
    await call(`/plan/repeat-week?weekStart=${W2}`, undefined, 400);
    await call(`/plan/repeat-week?weekStart=2026-11-24`, undefined, 400);
    await call("/races", json({ name: "Lopp", date: "2026-11-28", distanceKm: 10 }));
    expect(await call<RepeatWeekRes>(`/plan/repeat-week?weekStart=${W3}`)).toMatchObject({ ok: false, reason: "race" });
  });

  it("leaves out sessions the runner took away", async () => {
    const { call, view, runs, list } = await setup();
    await runs(W2, [8, 14]);
    await call(`/workouts/${list(W2)[0].id}`, json({ status: "dropped" }, "PATCH"));
    expect((await view()).options.same.items).toHaveLength(1);
  });
});

describe("a week with three sports", () => {
  it("copies rides, swims, bricks and swimruns whole, says it in time, and undo brings them all back", async () => {
    const { call, add, list, view, post } = await setup({ sports: ["bike", "swim", "swimrun"] });
    const ride = await add({ date: "2026-11-21", type: "cross", sport: "bike", effort: "long", durationMin: 165, slot: "am" });
    await add({ date: "2026-11-21", type: "easy", distanceKm: 4, brickOf: ride.id });
    await add({ date: "2026-11-17", type: "cross", sport: "swim", effort: "easy", distanceKm: 1.8, durationMin: 45 });
    await add({ date: "2026-11-22", type: "cross", sport: "swimrun", course: { v: 1, parts: [{ times: 2, legs: [{ sport: "run", m: 2000 }, { sport: "swim", m: 300 }] }] } });
    const v = await view();
    expect(v.mixed).toBe(true);
    expect(v.options.build.after.weekS).toBeGreaterThan(v.options.build.before.weekS);
    await post(v, "build");
    const first = list();
    const [ride2, run2] = first.filter((w) => w.date === "2026-11-28");
    expect(ride2).toMatchObject({ sport: "bike", effort: "long", durationMin: 175, slot: "am" });
    expect(run2.brickOf).toBe(ride2.id);
    expect(first.find((w) => w.sport === "swimrun")?.course?.parts[0].times).toBe(2);
    const r = await post(await view(), "light");
    expect(r.removed).toHaveLength(4);
    await call("/plan/repeat-week/undo", json({ weekStart: W3, ids: r.ids, restore: r.removed, targetBefore: r.targetBefore }));
    expect(list()).toEqual(first);
  });
});
