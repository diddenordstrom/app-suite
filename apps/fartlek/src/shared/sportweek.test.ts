import { describe, expect, it } from "vitest";
import { summarizeWeek } from "./compliance";
import { plannedSecs, sportWeek, type SportKey } from "./sportweek";
import type { Activity, Workout } from "./types";

const MON = "2026-11-16", day = (n: number) => `2026-11-${16 + n}`;
let id = 0;
const wo = (n: number, o: Partial<Workout>): Workout => ({ id: ++id, date: day(n), type: "easy", distanceKm: null, durationMin: null, zone2: false, sport: null, notes: null, status: "planned", skipReason: null, manualActivityId: null, manualUnlinked: false, steps: null, blueprint: null, ...o });
const act = (n: number, typeKey: string, min: number, m: number, o: Partial<Activity> = {}): Activity => ({ id: `a${++id}`, name: typeKey, typeKey, startTimeLocal: `${day(n)} 07:00:00`, date: day(n), distanceM: m, durationS: min * 60, avgHr: null, maxHr: null, elevationGain: null, zoneSecs: null, isRun: typeKey === "running", thresholdFlag: false, hasDetail: false, ...o });
const REFS = { thresholdPace: 287, css: 114 };
const swim = (n: number, o: Partial<Workout> = {}) => wo(n, { type: "cross", sport: "swim", effort: "easy", ...o }), bike = (n: number, o: Partial<Workout> = {}) => wo(n, { type: "cross", sport: "bike", effort: "easy", ...o });
const week = (ws: Workout[], as: Activity[], today: string) => sportWeek(summarizeWeek(MON, ws, as, null, today), REFS, today);

describe("a planned session's time", () => {
  it("is its minutes, else worked out from its distance and said to be", () => {
    expect(plannedSecs(bike(0, { durationMin: 75, distanceKm: 40 }), REFS)).toEqual({ s: 4500, estimated: false });
    expect(plannedSecs(wo(0, { distanceKm: 9 }), REFS)).toEqual({ s: Math.round((9 * 287) / 0.72), estimated: true });
    expect(plannedSecs(wo(0, { type: "threshold", distanceKm: 10 }), REFS)).toEqual({ s: Math.round(2870 / 0.9), estimated: true });
    expect(plannedSecs(wo(0, { distanceKm: 9 }), { thresholdPace: null, css: null }).s).toBe(3750);
    expect(plannedSecs(swim(0, { distanceKm: 1.8 }), REFS)).toEqual({ s: Math.round((18 * 114) / 0.88), estimated: true });
    expect(plannedSecs(swim(0, { distanceKm: 2.4, effort: "threshold" }), REFS).s).toBe(Math.round((24 * 114) / 0.94));
    expect(plannedSecs(swim(0, { distanceKm: 1.8 }), { ...REFS, css: null })).toEqual({ s: 2700, estimated: true });
    expect(plannedSecs(bike(0, { distanceKm: 54 }), REFS)).toEqual({ s: 7200, estimated: true });
    expect(plannedSecs(bike(0), REFS)).toEqual({ s: 0, estimated: false });
    expect(plannedSecs(wo(0, { type: "rest" }), REFS)).toEqual({ s: 0, estimated: false });
    expect(plannedSecs(wo(0, { type: "strength", durationMin: 45 }), REFS)).toEqual({ s: 2700, estimated: false });
  });
});

describe("a week in time", () => {
  const plan = () => [wo(0, { type: "strength", durationMin: 45 }), swim(0, { distanceKm: 1.8, durationMin: 45 }), bike(1, { durationMin: 75 }), wo(2, { distanceKm: 9 }), bike(3, { durationMin: 60 }), wo(3, { type: "threshold", durationMin: 50, distanceKm: 10 }), bike(5, { durationMin: 180 })];
  const done = () => [act(0, "strength_training", 45, 0), act(0, "lap_swimming", 46, 1800, { swimS: 2400 }), act(1, "road_biking", 78, 41000), act(3, "road_biking", 61, 29000)];

  it("sets done against what was due: the days before today, and today's once done", () => {
    const w = week(plan(), done(), day(3)), row = (k: SportKey) => w.rows.find((r) => r.sport === k)!;
    expect(w.rows.map((r) => r.sport)).toEqual(["swim", "bike", "run", "gym"]);
    // A swim is as long as it took, the wall included; the time swum is for its pace.
    expect(row("swim")).toEqual({ sport: "swim", doneS: 2760, soFarS: 2700, weekS: 2700, doneM: 1800, soFarM: 1800, weekM: 1800, estimated: false });
    expect(row("bike")).toMatchObject({ doneS: 139 * 60, soFarS: 135 * 60, weekS: 315 * 60 });
    expect(row("run")).toMatchObject({ doneS: 0, doneM: 0, soFarM: 9000, weekM: 19000, estimated: true });
    expect(row("gym")).toMatchObject({ doneS: 2700, weekS: 2700, doneM: 0 });
    expect([w.sessionsDone, w.sessionsSoFar, w.sessionsWeek]).toEqual([4, 5, 7]);
    expect(w.doneS).toBe(w.rows.reduce((a, r) => a + r.doneS, 0));
    expect(w.estimated).toBe(true);
  });

  it("asks all of a past week and nothing of one ahead", () => {
    const past = week(plan(), done(), "2026-11-30"), ahead = week(plan(), [], "2026-11-10");
    expect([past.soFarS, past.sessionsSoFar]).toEqual([past.weekS, 7]);
    expect([ahead.soFarS, ahead.sessionsSoFar, ahead.doneS]).toEqual([0, 0, 0]);
    expect(ahead.weekS).toBe(past.weekS);
  });

  it("counts a walk or yoga only when it fills a session, and other extras always", () => {
    const loose = week([bike(0, { durationMin: 60 })], [act(0, "walking", 40, 3000), act(1, "yoga", 30, 0), act(1, "rowing", 20, 4000), act(1, "lap_swimming", 30, 1000)], day(4));
    expect(loose.rows.map((r) => [r.sport, r.doneS / 60, r.doneM])).toEqual([["swim", 30, 1000], ["bike", 0, 0], ["other", 20, 0]]);
    const filled = week([wo(1, { type: "cross", sport: "yoga", durationMin: 30 })], [act(1, "yoga", 31, 0)], day(4));
    expect(filled.rows).toMatchObject([{ sport: "other", doneS: 31 * 60, weekS: 1800 }]);
  });

  it("puts a session that names no sport where it was done, and leaves out what was dropped", () => {
    const w = week([wo(0, { type: "cross", durationMin: 60 }), bike(1, { durationMin: 60, status: "dropped" }), wo(2, { type: "rest" })], [act(0, "cycling", 62, 25000)], day(4));
    expect(w.rows).toMatchObject([{ sport: "bike", doneS: 3720, weekS: 3600 }]);
    expect([w.sessionsDone, w.sessionsWeek]).toEqual([1, 1]);
  });
});

it("a swim planned in minutes has metres in its row, worked out from CSS, and its time is still its own", () => {
  const w = week([swim(1, { durationMin: 55 })], [], day(0)), r = w.rows[0];
  // 55 min less the rests is 46:45 at 1:54 / 0.88 = 2:10 per 100 m.
  expect([r.sport, r.weekM, r.weekS, r.metresGuessed, w.estimated]).toEqual(["swim", 2150, 3300, true, false]);
  expect(week([swim(1, { durationMin: 55, distanceKm: 2 })], [], day(0)).rows[0]).toMatchObject({ weekM: 2000, weekS: 3300 });
});
