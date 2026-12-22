import { describe, expect, it } from "vitest";
import { eq } from "drizzle-orm";
import { createApp } from "./app";
import { ctxFor, pinToday } from "./analysis";
import { loadConfig } from "./config";
import { createDb, type Db } from "./db";
import * as t from "./db/schema";
import * as repo from "./repo";
import { extraOf, runDaysOf, seedFor } from "./routes/nextweek";
import { crossLoadPerDay } from "../shared/coach";
import { evaluate, type SuggestItem, type WeekSeed } from "../shared/nextweek";
import { plannedDayLoad } from "../shared/load";
import { addDays } from "../shared/dates";
import type { Block, Settings, Workout } from "../shared/types";

/** Rides, swims and bricks in the planner (docs/decisions/fartlek-triathlon.md): planned by hand, and never lost on the way. */
const TODAY = "2026-11-19", NEXT = "2026-11-23", SAT = "2026-11-28", SUN = "2026-11-29";
const json = (body: unknown, method = "POST") => ({ method, body: JSON.stringify(body), headers: { "content-type": "application/json", origin: "http://localhost:5173" } });
async function setup(o: Partial<Settings> = { sports: ["bike", "swim"] }) {
  const db = createDb(":memory:");
  pinToday(db, () => TODAY);
  const app = createApp(db, loadConfig({ AUTH_MODE: "dev" } as NodeJS.ProcessEnv));
  const call = async <T,>(p: string, init?: RequestInit, status = 200) => { const r = await app.request(`/api${p}`, init); expect(r.status, `${p} ${await r.clone().text()}`).toBe(status); return r.json() as Promise<T>; };
  await call("/settings", json({ ...(await call<Settings>("/settings")), ...o }, "PUT"));
  const add = (b: Record<string, unknown>, status = 200) => call<Workout>("/workouts", json({ date: SAT, ...b }), status);
  const patch = (id: number, b: Record<string, unknown>, status = 200) => call<Workout>(`/workouts/${id}`, json(b, "PATCH"), status);
  const list = (from = NEXT, to = addDays(from, 6)) => repo.listWorkouts(db, 1, from, to);
  const brick = async (date = SAT) => {
    const ride = await add({ date, type: "cross", sport: "bike", effort: "long", durationMin: 180, slot: "am" });
    return { ride, run: await add({ date, type: "easy", distanceKm: 5, brickOf: ride.id, slot: "pm" }) };
  };
  return { db, call, add, patch, list, brick };
}
const stored = (db: Db, id: number) => db.select().from(t.workouts).all().find((w) => w.id === id)!;
/** Six weeks of three runs a week, so a week can be suggested. */
const history = (db: Db) => { for (let i = 1; i <= 42; i++) if (i % 2) db.insert(t.activities).values({ userId: 1, id: `r${i}`, name: "Run", typeKey: "running", isRun: true, date: addDays(TODAY, -i), startTimeLocal: `${addDays(TODAY, -i)} 07:00:00`, distanceM: 9000, durationS: 3000, avgHr: 145, detailStatus: "na" }).run(); };

describe("effort", () => {
  it("is kept on rides and swims, easy until said once the sport is on, and refused on anything else", async () => {
    const { add, patch } = await setup({ sports: ["bike"] });
    expect((await add({ type: "cross", sport: "bike", effort: "threshold", durationMin: 75 })).effort).toBe("threshold");
    const plain = await add({ type: "cross", sport: "bike", durationMin: 60 });
    expect(plain.effort).toBe("easy");
    expect((await patch(plain.id, { effort: "intervals" })).effort).toBe("intervals");
    expect((await patch(plain.id, { durationMin: 50 })).effort).toBe("intervals");
    // The pool is off: a swim is planned as it always was.
    expect(await add({ type: "cross", sport: "swim", durationMin: 30 })).not.toHaveProperty("effort");
    await add({ type: "easy", distanceKm: 8, effort: "easy" }, 400);
    await add({ type: "cross", sport: "row", effort: "easy" }, 400);
    await add({ type: "cross", sport: "bike", effort: "hard" }, 400);
    const run = await patch(plain.id, { type: "easy", distanceKm: 8 });
    expect([run.sport, "effort" in run]).toEqual([null, false]);
  });

  it("isn't there for a runner without other sports", async () => {
    const { add } = await setup({});
    expect(await add({ type: "cross", sport: "bike", durationMin: 60 })).not.toHaveProperty("effort");
  });

  it("gives a ride steps, and drops them when it becomes another sport", async () => {
    const { add, patch } = await setup();
    const ride = await add({ type: "cross", sport: "bike", stepsText: "20 min, 40 min" });
    expect(ride.steps?.items).toHaveLength(2);
    expect(ride.durationMin).toBe(60);
    expect((await patch(ride.id, { notes: "flat" })).steps).not.toBeNull();
    expect((await patch(ride.id, { sport: "swim" })).steps).toBeNull();
    await add({ type: "cross", sport: "row", stepsText: "20 min" }, 400);
  });
});

describe("a brick", () => {
  it("links the second session to the first, without a time of day, right after it in the week", async () => {
    const { call, add, brick } = await setup();
    const lunch = await add({ type: "strength", durationMin: 45, slot: "noon" });
    const { ride, run } = await brick();
    expect([run.brickOf, run.slot]).toEqual([ride.id, null]);
    const plan = await call<{ weeks: { sessions: { workout: Workout }[] }[] }>(`/plan?from=${NEXT}&to=${SUN}`);
    expect(plan.weeks[0].sessions.map((s) => s.workout.id)).toEqual([ride.id, run.id, lunch.id]);
  });

  it("is two sessions of two sports on one day", async () => {
    const { add, brick, call } = await setup();
    const { ride, run } = await brick();
    await add({ type: "cross", sport: "bike", brickOf: run.id }, 400); // a chain
    await add({ type: "easy", distanceKm: 3, brickOf: ride.id }, 400); // a third
    const swim = await add({ type: "cross", sport: "swim", durationMin: 40 });
    await call(`/workouts/${ride.id}`, json({ brickOf: swim.id }, "PATCH"), 400); // the first as a second
    await call(`/workouts/${swim.id}`, json({ brickOf: swim.id }, "PATCH"), 400);
    await add({ type: "cross", sport: "swim", brickOf: swim.id }, 400);
    await add({ date: SUN, type: "easy", brickOf: swim.id }, 400);
    await add({ type: "strength", brickOf: swim.id }, 400);
    await add({ type: "easy", brickOf: 999 }, 400);
    await add({ type: "easy", brickOf: "1" }, 400);
  });

  it("comes apart when either half moves, goes or becomes the other's sport", async () => {
    const { db, call, patch, brick } = await setup();
    const loose = async (id: number) => { expect(stored(db, id).brickOf).toBeNull(); await call("/plan/clear", json({ from: NEXT, to: SUN })); };
    let b = await brick();
    expect(await patch(b.ride.id, { date: SAT, durationMin: 170 })).toBeTruthy();
    expect(stored(db, b.run.id).brickOf).toBe(b.ride.id);
    await patch(b.ride.id, { date: SUN });
    // Moved back it is still two sessions: only the runner makes a brick.
    await patch(b.ride.id, { date: SAT });
    await loose(b.run.id);
    b = await brick();
    expect(await patch(b.run.id, { date: SUN })).not.toHaveProperty("brickOf");
    await loose(b.run.id);
    b = await brick();
    await patch(b.ride.id, { type: "easy" });
    await loose(b.run.id);
    b = await brick();
    await patch(b.run.id, { type: "cross", sport: "bike" });
    await loose(b.run.id);
    b = await brick();
    await call(`/workouts/${b.ride.id}`, json(undefined, "DELETE"));
    await loose(b.run.id);
  });

  it("is hidden while the first won't be done, and back when it will", async () => {
    const { patch, list, brick } = await setup();
    const { ride, run } = await brick();
    const link = () => list().find((w) => w.id === run.id)!.brickOf;
    for (const status of ["dropped", "skipped"]) {
      await patch(ride.id, { status });
      expect(link()).toBeUndefined();
      await patch(ride.id, { status: "planned" });
      expect(link()).toBe(ride.id);
    }
  });

  it("copies as one with its week, and as an ordinary session on its own", async () => {
    const { call, list, brick } = await setup();
    const { ride, run } = await brick();
    expect(await call<Workout>(`/workouts/${ride.id}/copy`, json({ date: SUN }))).toMatchObject({ sport: "bike", effort: "long", durationMin: 180 });
    expect(await call(`/workouts/${run.id}/copy`, json({ date: SUN }))).not.toHaveProperty("brickOf");
    await call("/weeks/copy", json({ from: NEXT, to: addDays(NEXT, 7), count: 1 }));
    const [ride2, run2] = list(addDays(NEXT, 7)).filter((w) => w.date === addDays(SAT, 7));
    expect(ride2).toMatchObject({ sport: "bike", effort: "long" });
    expect(run2.brickOf).toBe(ride2.id);
    expect(new Set([ride.id, run.id, ride2.id, run2.id]).size).toBe(4);
  });

  it("never reaches the client with a link to nothing", async () => {
    const { db, call, list, brick } = await setup();
    const { ride, run } = await brick();
    db.update(t.workouts).set({ brickOf: 4711 }).run();
    expect(list().filter((w) => "brickOf" in w)).toEqual([]);
    expect(JSON.stringify(await call(`/plan?from=${NEXT}&to=${SUN}`))).not.toContain("brickOf");
    expect(ride.id).not.toBe(run.id);
  });
});

describe("Föreslå veckan and Skapa block around rides and swims", () => {
  type Week = { seed: WeekSeed; suggestion: { items: SuggestItem[]; eval: { atl: number } }; replaces: Workout[]; kept: Workout[] };
  const postable = (items: SuggestItem[]) => items.map(({ date, type, km, durationMin, steps }) => ({ date, type, km, durationMin, steps }));

  it("leaves them where they are, counts their load, and undo puts the brick back as it was", async () => {
    const { db, call, add, brick, list } = await setup();
    history(db);
    const empty = await call<Week>(`/plan/next-week?weekStart=${NEXT}`);
    const { ride, run } = await brick();
    const hills = await add({ date: NEXT, type: "intervals", distanceKm: 8 });
    db.update(t.workouts).set({ focus: "hills", treadmill: true, manualActivityId: "r1", notes: "n" }).where(eq(t.workouts.id, hills.id)).run();
    const before = list();
    const g = await call<Week>(`/plan/next-week?weekStart=${NEXT}`);
    expect(g.kept.map((w) => w.id)).toEqual([ride.id]);
    expect(g.replaces.map((w) => w.id).sort()).toEqual([run.id, hills.id].sort());
    expect(evaluate(g.seed, []).atl).toBeGreaterThan(evaluate(empty.seed, []).atl + 5);
    const done = await call<{ ids: number[]; removed: Workout[] }>("/plan/next-week", json({ weekStart: NEXT, items: postable(g.suggestion.items), replace: g.replaces.map((w) => w.id) }));
    expect(list().filter((w) => w.type === "cross")).toEqual([ride]);
    await call("/plan/next-week/undo", json({ weekStart: NEXT, ids: done.ids, restore: done.removed }));
    expect(list()).toEqual(before);
    expect(list().find((w) => w.id === hills.id)).toMatchObject({ focus: "hills", treadmill: true, manualActivityId: "r1" });
  });

  it("gives a brick's halves each other back under new ids, also when the run came first", async () => {
    const { call, add, list, brick } = await setup({ sports: ["bike"] });
    const { ride, run } = await brick();
    // The ids are taken: undo of a week cleared and undone twice.
    await call("/plan/next-week/undo", json({ weekStart: NEXT, ids: [], restore: [run, ride] }));
    const again = list().filter((w) => w.id !== ride.id && w.id !== run.id);
    expect(again.map((w) => w.type)).toEqual(["easy", "cross"]);
    expect(again[0].brickOf).toBe(again[1].id);
    expect(again[1]).toMatchObject({ sport: "bike", effort: "long" });
    await call("/plan/clear", json({ from: NEXT, to: SUN }));
    const first = await add({ type: "easy", distanceKm: 6 });
    const second = await add({ type: "cross", sport: "bike", durationMin: 60, brickOf: first.id });
    const done = await call<{ ids: number[]; removed: Workout[] }>("/plan/next-week", json({ weekStart: NEXT, items: [{ date: NEXT, type: "easy", km: 5 }], replace: [first.id] }));
    expect(list().find((w) => w.id === second.id)).not.toHaveProperty("brickOf");
    await call("/plan/next-week/undo", json({ weekStart: NEXT, ids: done.ids, restore: done.removed }));
    expect(list().find((w) => w.id === second.id)!.brickOf).toBe(first.id);
  });

  it("keeps a cross session's sport and effort when a week is written, and refuses what has neither", async () => {
    const { call, list } = await setup({ sports: ["bike"] });
    const write = (items: unknown[], status = 200) => call("/plan/next-week", json({ weekStart: NEXT, items, replace: [] }), status);
    await write([{ date: NEXT, type: "cross", durationMin: 60, sport: "tri" }], 400);
    await write([{ date: NEXT, type: "cross", durationMin: 60, sport: "bike", effort: "max" }], 400);
    await write([{ date: NEXT, type: "cross", durationMin: 60, sport: "bike", effort: "long" }, { date: SAT, type: "cross", durationMin: 30, sport: "row" }]);
    expect(list().map((w) => [w.sport, w.effort])).toEqual([["bike", "long"], ["row", undefined]]);
  });

  it("writes, undoes and re-plans a block around them", async () => {
    const { db, call, add, brick, list } = await setup();
    history(db);
    const { ride, run } = await brick();
    const swim = await add({ date: addDays(NEXT, 9), type: "cross", sport: "swim", effort: "threshold", distanceKm: 2.5 });
    type Sug = { seed: WeekSeed; suggestion: { weeks: { items: SuggestItem[]; role: string }[] }; replaces: Workout[]; kept: Workout[]; weeks: number };
    const g = await call<Sug>(`/plan/block-suggest?startWeek=${NEXT}&weeks=3`);
    expect(g.kept.map((w) => w.id)).toEqual([ride.id, swim.id]);
    expect(g.replaces.map((w) => w.id)).toEqual([run.id]);
    expect(Object.keys(g.seed.extra!.beside!)).toEqual(expect.arrayContaining([SAT, addDays(NEXT, 9)]));
    const all = () => list(NEXT, addDays(NEXT, 20)), before = all();
    const kept = () => all().filter((w) => w.type === "cross");
    const weeks = g.suggestion.weeks.map((w) => postable(w.items));
    const done = await call<{ id: number; ids: number[]; removed: Workout[]; targetsBefore: unknown[] }>("/plan/block-suggest", json({ startWeek: NEXT, weeks, replace: [run.id] }));
    expect(kept()).toEqual([ride, swim]);
    // Re-planning toward the goal leaves them too, and a goal in time stays one.
    await call(`/blocks/${done.id}`, json({ goalSports: { bike: 600, run: 400 } }, "PATCH"));
    const r = await call<Sug>(`/blocks/${done.id}/replan`);
    expect(r.kept.map((w) => w.id)).toEqual([ride.id, swim.id]);
    expect(r.replaces.some((w) => w.type === "cross")).toBe(false);
    const re = await call<{ ids: number[] }>(`/blocks/${done.id}/replan`, json({ weeks: r.suggestion.weeks.map((w) => postable(w.items)), replace: r.replaces.map((w) => w.id) }));
    expect(kept()).toEqual([ride, swim]);
    expect(repo.listBlocks(db, 1)[0]).toMatchObject({ goalKm: null, goalSports: { bike: 600, run: 400 } });
    await call("/plan/block-suggest/undo", json({ id: done.id, ids: re.ids, restore: done.removed, targetsBefore: done.targetsBefore }));
    expect(all()).toEqual(before);
  });

  it("starts a block in the running week when only rides are planned in it", async () => {
    const { call, add } = await setup();
    const running = "2026-11-16";
    const by = async () => (await call<{ defaultStart: string }>("/plan/block-suggest?weeks=3")).defaultStart;
    const first = await by();
    await add({ date: addDays(running, 5), type: "cross", sport: "bike", durationMin: 90 });
    expect(await by()).toBe(first);
  });
});

describe("bike and swim days in Din vecka", () => {
  const base = { sports: ["bike", "swim"] as Settings["sports"], runDays: [2, 4, 6, 0], longRunDay: 0 };
  const days = [{ day: 2, min: 75, sport: "bike" as const }, { day: 3, min: 45, sport: "swim" as const }];
  const load = (min: number) => plannedDayLoad({ type: "cross", status: "planned", distanceKm: null, durationMin: min, steps: null }, null);
  const TUE = addDays(NEXT, 1), WED = addDays(NEXT, 2);

  it("take no run day and get no session; with the sport off they are any other-sport day", async () => {
    const { db, call } = await setup({ ...base, crossDays: days });
    history(db);
    const s = repo.getSettings(db, 1);
    expect(runDaysOf(s)).toEqual([0, 2, 4, 6]);
    expect(extraOf(s)).toBeNull();
    const g = await call<{ suggestion: { items: SuggestItem[] } }>(`/plan/next-week?weekStart=${NEXT}`);
    expect(g.suggestion.items.some((it) => it.type === "cross")).toBe(false);
    expect(g.suggestion.items.some((it) => it.date === TUE)).toBe(true);
    const off = { ...s, sports: [] };
    expect(extraOf(off)!.cross).toEqual([{ day: 2, min: 75 }, { day: 3, min: 45 }]);
    expect(runDaysOf(off)).not.toContain(2);
  });

  it("count as the habit they are, once: a planned ride stands for its day, a moved one for the day it left", async () => {
    const { db, add, patch } = await setup({ ...base, crossDays: [...days, { day: 5, min: 20 }] });
    const beside = () => seedFor(ctxFor(db, 1), NEXT).extra!.beside!;
    expect(seedFor(ctxFor(db, 1), NEXT)).toMatchObject({ crossMin: 0, extra: { cross: [{ day: 5, min: 20 }] } });
    expect(beside()).toEqual({ [TUE]: load(75), [WED]: load(45) });
    const ride = await add({ date: TUE, type: "cross", sport: "bike", durationMin: 120 });
    const rideLoad = () => plannedDayLoad(repo.listWorkouts(db, 1, NEXT, SUN).find((w) => w.id === ride.id)!, null);
    expect(beside()).toEqual({ [TUE]: rideLoad(), [WED]: load(45) });
    await patch(ride.id, { date: SAT });
    expect(beside()).toEqual({ [SAT]: rideLoad(), [WED]: load(45) });
    // Dropped: the runner said no, so the day's habit doesn't come back in its place.
    await patch(ride.id, { status: "dropped" });
    expect(beside()).toEqual({ [WED]: load(45) });
  });

  it("without days given, planned rides take their share of the mean habit", async () => {
    const { db, add } = await setup();
    history(db);
    for (let i = 0; i < 6; i++) db.insert(t.activities).values({ userId: 1, id: `b${i}`, name: "Ride", typeKey: "cycling", isRun: false, date: addDays(TODAY, -7 * i - 1), startTimeLocal: `${addDays(TODAY, -7 * i - 1)} 07:00:00`, distanceM: 50_000, durationS: 7200, detailStatus: "na" }).run();
    const plain = seedFor(ctxFor(db, 1), NEXT);
    expect([plain.crossMin, plain.extra]).toEqual([120, null]);
    await add({ type: "cross", sport: "bike", durationMin: 60 });
    const s = seedFor(ctxFor(db, 1), NEXT), sum = Object.values(s.extra!.beside!).reduce((a, l) => a + l.fatigue, 0);
    expect(s.crossMin).toBe(0);
    expect(sum).toBeCloseTo(crossLoadPerDay(120).fatigue * 7, 5);
    expect(Object.keys(s.extra!.beside!)).toHaveLength(7);
  });
});

describe("templates", () => {
  it("hold a ride or a swim with its effort", async () => {
    const { call } = await setup();
    const add = (b: object, status = 201) => call("/templates", json({ name: "x", stepsText: "20 min, 40 min", ...b }), status);
    await add({ type: "cross", sport: "bike", effort: "threshold" });
    await add({ type: "threshold", name: "y" });
    await add({ type: "cross" }, 400);
    await add({ type: "cross", sport: "row" }, 400);
    await add({ type: "cross", sport: "swim", effort: "max" }, 400);
    const [ride, run] = await call<Record<string, unknown>[]>("/templates");
    expect(ride).toMatchObject({ type: "cross", sport: "bike", effort: "threshold" });
    expect(run).not.toHaveProperty("sport");
  });
});

describe("blocks and races", () => {
  it("takes one kind of goal, on a block planned by hand and in an edit", async () => {
    const { db, call } = await setup();
    const make = (b: object, status = 201) => call<{ id: number }>("/blocks", json({ kind: "build", startWeek: NEXT, weeks: 4, ...b }), status);
    const block = (): Block => repo.listBlocks(db, 1)[0];
    for (const b of [{ goalKm: 100, goalMin: 600 }, { goalMin: 0 }, { goalSports: { row: 60 } }, { goalSports: [60] }, { goalSports: { bike: -1 } }, { startWeek: SAT }, { weeks: 0 }]) await make(b, 400);
    const { id } = await make({ goalSports: { swim: 1200, bike: 2520, run: 0 } });
    expect(block()).toMatchObject({ goalKm: null, goalSports: { swim: 1200, bike: 2520 } });
    await make({}, 409);
    const edit = (b: object, status = 200) => call(`/blocks/${id}`, json(b, "PATCH"), status);
    await edit({ name: "Bike" });
    expect(block().goalSports).toEqual({ swim: 1200, bike: 2520 });
    await edit({ goalMin: 5400, goalSports: null });
    expect(block()).toMatchObject({ goalMin: 5400, goalKm: null });
    expect(block()).not.toHaveProperty("goalSports");
    await edit({ goalKm: 160 });
    expect(block()).toMatchObject({ goalKm: 160 });
    expect(block()).not.toHaveProperty("goalMin");
    await edit({ goalKm: 1, goalMin: 1 }, 400);
    await edit({ goalKm: null });
    expect(block().goalKm).toBeNull();
  });

  it("gives a triathlon no running hints", async () => {
    const { db, call } = await setup();
    const race = (name: string, kind: string) => db.insert(t.races).values({ userId: 1, name, date: "2027-01-10", distanceKm: 42.195, priority: "A", kind }).returning().get().id;
    const run = race("m", "run"); race("t", "tri");
    // Nor a runner's recovery weeks after one: its distance is mostly not run.
    const past = (kind: string) => db.update(t.races).set({ date: addDays(TODAY, -4), kind }).where(eq(t.races.id, run)).run();
    past("tri");
    expect(seedFor(ctxFor(db, 1), NEXT).recovery).toBeUndefined();
    past("run");
    expect(seedFor(ctxFor(db, 1), NEXT).recovery).toMatchObject({ distanceKm: 42.195 });
    db.update(t.races).set({ date: "2027-01-10" }).where(eq(t.races.id, run)).run();
    expect(Object.keys((await call<{ hints: object }>("/races/hints")).hints)).toEqual([String(run)]);
  });
});
