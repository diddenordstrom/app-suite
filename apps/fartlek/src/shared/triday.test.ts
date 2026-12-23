import { describe, expect, it } from "vitest";
import { summarizeWeek } from "./compliance";
import { sportMonth } from "./plannerview";
import { sportWeek } from "./sportweek";
import { lowFormPlan, movePlan, moveTarget } from "./today";
import { brickHalf, dayHead, mixedDay, mixedMonth, mixedStatus, runParts, weekDays } from "./triday";
import type { Activity, Workout } from "./types";

const MON = "2026-11-16", day = (n: number) => `2026-11-${16 + n}`, REFS = { thresholdPace: 287, css: 114 };
let id = 0;
const wo = (n: number, o: Partial<Workout>): Workout => ({ id: ++id, date: day(n), type: "easy", distanceKm: null, durationMin: null, zone2: false, sport: null, notes: null, status: "planned", skipReason: null, manualActivityId: null, manualUnlinked: false, steps: null, blueprint: null, ...o });
const act = (n: number, typeKey: string, min: number, m: number, at = "07:00", o: Partial<Activity> = {}): Activity => ({ id: `a${++id}`, name: typeKey, typeKey, startTimeLocal: `${day(n)} ${at}:00`, date: day(n), distanceM: m, durationS: min * 60, avgHr: null, maxHr: null, elevationGain: null, zoneSecs: null, isRun: typeKey === "running", thresholdFlag: false, hasDetail: false, ...o });
const swim = (n: number, o: Partial<Workout> = {}) => wo(n, { type: "cross", sport: "swim", effort: "easy", ...o }), bike = (n: number, o: Partial<Workout> = {}) => wo(n, { type: "cross", sport: "bike", effort: "easy", ...o });
const sum = (ws: Workout[], as: Activity[], today: string) => summarizeWeek(MON, ws, as, null, today);
const LOADS = { done: () => 40, planned: () => 60 };
const today = (ws: Workout[], as: Activity[], n = 3) => mixedDay(sum(ws, as, day(n)), ["bike", "swim"], REFS, day(n), LOADS);

describe("the week's bars", () => {
  it("have one part per session, the day's first first: done, missed or planned", () => {
    const ws = [wo(0, { type: "strength", durationMin: 45, slot: "am" }), swim(0, { distanceKm: 1.8, slot: "pm" }), swim(2, { distanceKm: 2.4, slot: "am" }), wo(2, { distanceKm: 9, slot: "pm" }), bike(3, { durationMin: 60, slot: "am" }), wo(3, { type: "threshold", distanceKm: 10, slot: "pm" })];
    const as = [act(0, "lap_swimming", 45, 1800, "17:00"), act(0, "strength_training", 45, 0), act(2, "lap_swimming", 50, 2400), act(3, "road_biking", 61, 29000)];
    const d = weekDays(sum(ws, as, day(3)), REFS, day(3)), of = (n: number) => d[n].parts.map((p) => `${p.sport} ${p.state} ${Math.round(p.secs / 60)}`);
    expect([of(0), of(1), of(2), of(3)]).toEqual([["gym done 45", "swim done 45"], [], ["swim done 50", "run missed 60"], ["bike done 61", "run planned 53"]]);
    expect(d[2].parts.map((p) => p.estimated)).toEqual([false, true]);
  });

  it("put extras in by the clock, leave walks out, and stand a session on the day it was done", () => {
    const d = weekDays(sum([bike(1, { durationMin: 60 }), wo(3, { distanceKm: 8, slot: "pm" })], [act(2, "road_biking", 60, 28000), act(3, "lap_swimming", 30, 1000, "06:30"), act(3, "walking", 40, 3000, "12:00")], day(3)), REFS, day(3));
    expect([1, 2, 3].map((n) => d[n].parts.map((p) => `${p.sport} ${p.state}`))).toEqual([[], ["bike done"], ["swim done", "run planned"]]);
  });

  it("ask nothing of what is struck, rest or paused, but a session skipped for another reason stays missed", () => {
    const ws = [wo(0, { type: "rest" }), bike(0, { durationMin: 60, status: "dropped" }), bike(1, { durationMin: 60, status: "skipped", skipReason: "sick" }), bike(2, { durationMin: 60, status: "skipped", skipReason: "time" })];
    expect(weekDays(sum(ws, [], day(4)), REFS, day(4)).map((d) => d.parts.map((p) => p.state))).toEqual([[], [], ["missed"], [], [], [], []]);
  });
});

describe("today's card", () => {
  it("is a runner's unless a sport that is on is part of the day", () => {
    const week = sum([wo(3, { distanceKm: 8 }), bike(4, { durationMin: 60 })], [], day(3));
    expect(mixedDay(week, ["bike"], REFS, day(3), LOADS)).toBeUndefined();
    expect(mixedDay(sum([swim(3)], [], day(3)), ["bike"], REFS, day(3), LOADS)).toBeUndefined();
    expect(mixedDay(sum([], [act(3, "road_biking", 60, 28000)], day(3)), ["bike"], REFS, day(3), LOADS)?.rows).toHaveLength(1);
  });

  it("adds up what is done and what is left, and leaves a skipped session out", () => {
    const d = today([bike(3, { durationMin: 60, slot: "am" }), wo(3, { type: "threshold", durationMin: 50, slot: "pm" }), swim(3, { durationMin: 30, status: "skipped", skipReason: "time" })], [act(3, "road_biking", 61, 29000)])!;
    expect(d.rows.map((r) => [r.sport, r.state])).toEqual([["bike", "done"], ["run", "planned"], ["swim", "skipped"]]);
    expect(d).toMatchObject({ secs: 111 * 60, load: 100, estimated: false });
  });

  it("says the legs are tired only when they are: 45 minutes on the bike before a run, or a run before a ride", () => {
    const head = (first: Workout, a: Activity, next: Workout) => dayHead(today([first, next], [a])!, day(3));
    const run = () => wo(3, { distanceKm: 8, slot: "pm" });
    expect(head(bike(3, { slot: "am" }), act(3, "road_biking", 61, 29000), run())).toMatchObject({ next: { sport: "run" }, carry: { sport: "bike", secs: 3660 } });
    expect(head(bike(3, { slot: "am" }), act(3, "road_biking", 40, 15000), run()).carry).toBeNull();
    expect(head(swim(3, { slot: "am" }), act(3, "lap_swimming", 60, 2400), run()).carry).toBeNull();
    expect(head(wo(3, { distanceKm: 10, slot: "am" }), act(3, "running", 55, 10000), bike(3, { slot: "pm" })).carry).toMatchObject({ sport: "run" });
    expect(head(wo(3, { distanceKm: 10, slot: "am" }), act(3, "running", 55, 10000), swim(3, { slot: "pm" })).carry).toBeNull();
    // Nothing is said ahead of the ride.
    expect(dayHead(today([bike(3, { durationMin: 90, slot: "am" }), run()], [])!, day(3))).toMatchObject({ next: { sport: "bike" }, carry: null });
  });

  it("names a brick while both halves are left, and has nothing next once all is done", () => {
    const a = bike(3, { durationMin: 120 }), b = wo(3, { distanceKm: 5, brickOf: a.id });
    expect(dayHead(today([a, b], [])!, day(3))).toMatchObject({ next: { workout: { id: a.id } }, brick: { workout: { id: b.id } } });
    const half = dayHead(today([a, b], [act(3, "road_biking", 120, 60000)])!, day(3));
    expect(half).toMatchObject({ next: { workout: { id: b.id } }, brick: null, carry: { sport: "bike" } });
    expect(dayHead(today([a], [act(3, "road_biking", 120, 60000)])!, day(3)).next).toBeNull();
    const week = sum([a, b, swim(4)], [], day(3)).sessions;
    expect([brickHalf(week, a.id)?.id, brickHalf(week, b.id)?.id, brickHalf(week, week[2].workout.id)]).toEqual([b.id, a.id, null]);
  });
});

describe("a run week's bar", () => {
  it("is one part per run, and one run moved between days stays one part", () => {
    expect(runParts([{ planned: 9, ran: 0 }, { planned: 5, ran: 5.1 }], [])).toEqual([{ planned: 9, ran: 0 }, { planned: 5, ran: 5.1 }]);
    expect(runParts([{ planned: 10, ran: 0 }], [8])).toEqual([{ planned: 10, ran: 8 }]);
    expect(runParts([{ planned: 10, ran: 10 }], [3])).toEqual([{ planned: 10, ran: 10 }, { planned: 0, ran: 3 }]);
    expect(runParts([], [0, 4])).toEqual([{ planned: 0, ran: 4 }]);
    expect(runParts([{ planned: 0, ran: 0 }], [])).toEqual([]);
  });
});

describe("a finished week with more than running", () => {
  const judged = (ws: Workout[], as: Activity[], now = "2026-11-30") => { const w = sum(ws, as, now); return { ...w, sportWeek: sportWeek(w, REFS, now) }; };
  const ws = () => [bike(1, { durationMin: 180 }), bike(3, { durationMin: 120 }), swim(4, { durationMin: 45 }), wo(5, { distanceKm: 9 })];
  const rides = () => [act(1, "road_biking", 180, 90000), act(3, "road_biking", 120, 60000), act(4, "lap_swimming", 45, 1800)];

  it("is judged on its time, so a missed run doesn't decide", () => {
    const w = judged(ws(), rides());
    expect(w.status).toBe("behind");
    expect(mixedStatus(w, "2026-11-30")).toBe("on_track");
  });

  it("is behind, over or paused by the same limits as a run week, and in progress until it is over", () => {
    expect(mixedStatus(judged(ws(), rides().slice(1)), "2026-11-30")).toBe("behind");
    expect(mixedStatus(judged(ws(), [...rides(), act(6, "road_biking", 240, 120000)]), "2026-11-30")).toBe("overreaching");
    const sick = ws().map((w, i) => (i === 0 || i === 3 ? { ...w, status: "skipped" as const, skipReason: "sick" } : w));
    expect(mixedStatus(judged(sick, rides().slice(1)), "2026-11-30")).toBe("paused");
    expect(mixedStatus(judged(ws(), rides().slice(1), day(6)), day(6))).toBe("in_progress");
  });

  it("counts a run week on its time too in a month of both, the same on Home and in the planner", () => {
    // The km fall short, the time doesn't.
    const run = sum([wo(1, { distanceKm: 10, durationMin: 50 }), wo(3, { distanceKm: 10, durationMin: 50 })], [act(1, "running", 50, 7000), act(3, "running", 45, 6500)], "2026-11-30");
    expect(run.status).toBe("behind");
    const weeks = [judged(ws(), rides()), run];
    const home = mixedMonth(weeks.map((w) => ({ ...w, sportWeek: w.sportWeek ?? sportWeek(w, REFS, "2026-11-30") })), true, "2026-11-30");
    const plan = sportMonth(weeks, REFS, "2026-11-30", true);
    expect([plan.status, plan.reasons]).toEqual(["on_track", []]);
    expect(home.status).toBe(plan.status);
  });

  it("leaves a run week's verdict alone", () => {
    const w = sum([wo(1, { distanceKm: 10 }), wo(3, { distanceKm: 10 })], [], "2026-11-30");
    expect(mixedStatus(w, "2026-11-30")).toBe(w.status);
  });

  it("adds up to a month", () => {
    const m = mixedMonth([judged(ws(), rides()), judged(ws(), rides())], true, "2026-11-30");
    expect(m).toMatchObject({ doneS: 2 * 345 * 60, status: "on_track", weeks: [{ doneS: 345 * 60 }, {}] });
    expect(mixedMonth([judged(ws(), [])], true, "2026-11-30").status).toBe("behind");
  });
});

describe("the running advice beside rides", () => {
  const RUN_DAYS = [1, 3, 4, 5, 6, 0], ride = (n: number, effort: "easy" | "long") => bike(n, { effort, durationMin: 180 });
  it("sends no hard run to a day with a long ride, and an easy run as before", () => {
    const key = wo(1, { type: "threshold", distanceKm: 10 }), easy = wo(1, { distanceKm: 8 });
    const to = (w: Workout, r: Workout) => moveTarget(w, sum([w, r], [], day(3)).sessions, day(3), day(6), RUN_DAYS);
    expect([to(key, ride(3, "long")), to(key, ride(3, "easy")), to(key, swim(3, { effort: "long" })), to(easy, ride(3, "long"))]).toEqual([day(4), day(3), day(3), day(3)]);
  });
  it("doesn't trade places with an easy run on a long ride's day", () => {
    const key = wo(3, { type: "threshold", distanceKm: 10 }), week = (r: Workout) => sum([key, wo(4, { distanceKm: 6 }), r], [], day(3)).sessions;
    expect(lowFormPlan("backOff", week(ride(4, "easy")), day(3), day(6), RUN_DAYS)?.kind).toBe("swap");
    expect(lowFormPlan("backOff", week(ride(4, "long")), day(3), day(6), RUN_DAYS)?.kind).toBe("move");
    const full = [wo(1, { type: "threshold", distanceKm: 10 }), ...[3, 4, 5, 6].map((n) => wo(n, { distanceKm: 6 })), ride(3, "long")];
    expect(movePlan(full[0], sum(full, [], day(3)).sessions, day(3), day(6), RUN_DAYS)).toMatchObject({ kind: "swap", date: day(4) });
  });
});
