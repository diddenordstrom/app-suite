import { describe, expect, it } from "vitest";
import { addDays } from "./dates";
import { assumedPoint, longestStep, spikeOf } from "./blocks";
import { habitDays } from "./habits";
import { matchWeek } from "./matching";
import { ownHrvLow, readiness } from "./recovery";
import { summarizeWeek } from "./compliance";
import { keyFixes } from "./today";
import type { Activity, Wellness, Workout } from "./types";

/** What a new runner meets in the first week (docs/decisions/fartlek-onboarding.md, "The first week"). */
const W = (id: number, date: string, type: Workout["type"], km: number, x: Partial<Workout> = {}): Workout => ({
  id, date, type, distanceKm: km, durationMin: null, zone2: false, sport: null, notes: null, status: "planned", skipReason: null,
  manualActivityId: null, manualUnlinked: false, steps: null, blueprint: null, ...x });
const A = (id: string, date: string, km: number, name = "Löpning"): Activity => ({
  id, name, typeKey: "running", startTimeLocal: `${date} 07:00:00`, date, distanceM: km * 1000, durationS: km * 345, avgHr: null, maxHr: null,
  elevationGain: null, zoneSecs: null, isRun: true, thresholdFlag: false, hasDetail: false, gapRatio: null, avgPower: null, normPower: null } as Activity);

describe("the long run of a first plan", () => {
  const today = "2026-12-23";
  const plan = [W(1, "2026-12-24", "easy", 3.5), W(2, "2026-12-27", "long", 7.5)];
  const fixes = (acts: Activity[], history: Parameters<typeof keyFixes>[1], ws = plan) =>
    keyFixes(summarizeWeek("2026-12-21", ws, acts, null, today).sessions, history, today, { easyPace: null, thresholdPace: null, units: "metric" });

  it("isn't cut back against the short runs planned before it", () => {
    const planned = [{ date: "2026-12-24", km: 3.5 }];
    expect(fixes([], planned)).toHaveLength(1); // what it did
    expect(fixes([], [...planned, assumedPoint(8, null, today)])).toEqual([]);
    expect(spikeOf("2026-12-27", 7.5, [...planned, assumedPoint(8, null, today)])).toBeNull();
  });
  it("is still checked against the profile, and says so", () => {
    const h = [assumedPoint(8, null, today)];
    expect(fixes([], h, [W(2, "2026-12-27", "long", 14)])[0]).toMatchObject({ kind: "long", longestKm: 8, assumed: true });
    expect(spikeOf("2026-12-27", 14, h)).toMatchObject({ refKm: 8, assumed: true });
  });
  it("the profile gives way to longer runs and ages out 30 days after the first", () => {
    const p = assumedPoint(8, "2026-12-01", today);
    expect(longestStep("2026-12-27", 12, [p, { date: "2026-12-10", km: 11 }])).toEqual({ refKm: 11, pct: 12 / 11 - 1 });
    expect(longestStep("2027-01-03", 12, [p])).toBeNull();
  });
});

describe("a plan made in the middle of a week", () => {
  const made = { plannedOn: "2026-12-23" };
  it("isn't filled by what was run before it", () => {
    const ws = [W(1, "2026-12-24", "threshold", 8.3, made), W(2, "2026-12-26", "easy", 6, made)];
    expect(matchWeek(ws, [A("a", "2026-12-22", 9, "Tröskel"), A("b", "2026-12-21", 6)])).toEqual([]);
    expect(matchWeek(ws, [A("a", "2026-12-24", 9, "Tröskel")])).toMatchObject([{ workoutId: 1, activityId: "a" }]);
    // The day it was made counts, and a run linked by hand always does.
    expect(matchWeek(ws, [A("b", "2026-12-23", 6)])).toMatchObject([{ workoutId: 2 }]);
    expect(matchWeek([{ ...ws[1], manualActivityId: "b" }], [A("b", "2026-12-21", 6)])).toMatchObject([{ matchedBy: "manual" }]);
  });
  it("gym too; a session moved before the day, or added by hand, matches as before", () => {
    const gym = { ...A("g", "2026-12-21", 0, "Gym"), isRun: false, typeKey: "strength_training" };
    expect(matchWeek([W(1, "2026-12-25", "strength", 0, made)], [gym])).toEqual([]);
    expect(matchWeek([W(1, "2026-12-22", "easy", 6, made)], [A("b", "2026-12-21", 6)])).toHaveLength(1);
    expect(matchWeek([W(1, "2026-12-24", "easy", 6)], [A("b", "2026-12-21", 6)])).toHaveLength(1);
  });
});

describe("HRV without Garmin's baseline", () => {
  const today = "2026-12-23";
  const night = (i: number, hrv: number | null): Wellness => ({ date: addDays(today, -i), hrvWeeklyAvg: null, hrvLastNight: hrv, hrvBaselineLow: null, restingHr: null, bodyBatteryMax: null, sleepScore: null });
  const before = (n: number) => Array.from({ length: n }, (_, i) => night(i + 2, i % 2 ? 55 : 65));
  const hrv = (wellness: Wellness[]) => readiness({ today, dailyKm: new Map(), firstActivity: null, tsb: null, painTrends: [], pain: [], wellness, checkins: [] }).signals.find((s) => s.key === "hrv")!;

  it("uses the runner's own normal: one standard deviation under their mean", () => {
    expect(ownHrvLow(before(20), today)).toBe(55);
    expect(hrv([...before(20), night(1, 60), night(0, 60)])).toMatchObject({ points: 0, value: 60 });
    expect(hrv([...before(20), night(1, 40), night(0, 40)]).points).toBe(3);
  });
  it("the nights being judged don't move it, and too few nights say what is missing", () => {
    expect(ownHrvLow([...before(20), night(1, 20), night(0, 20)], today)).toBe(55);
    expect(hrv([...before(13), night(0, 40)])).toMatchObject({ points: 0, value: null, detail: { key: "detail.hrvFew" } });
  });
  it("Garmin's wins when there is one", () => {
    expect(hrv([...before(20), { ...night(0, 50), hrvBaselineLow: 48 }]).points).toBe(0);
  });
});

describe("the days a runner usually runs", () => {
  const today = "2026-12-23"; // a Wednesday
  const weeks = (n: number, days: [number, number][]) => Array.from({ length: n }, (_, w) => days.map(([back, km]) => ({ date: addDays(today, -7 * w - back), km }))).flat();
  // Back from Wednesday: 1 = Tue, 3 = Sun, 4 = Sat, 6 = Thu.
  it("reads four days and the long run's", () => {
    expect(habitDays(weeks(8, [[1, 9], [3, 14], [4, 5], [6, 6]]), today)).toEqual({ runDays: [0, 2, 4, 6], longRunDay: 0 });
  });
  it("a day run now and then isn't a habit, a week off doesn't lower it, and few weeks say nothing", () => {
    expect(habitDays([...weeks(6, [[1, 9], [3, 14], [6, 6]]), { date: addDays(today, -5), km: 4 }], today)!.runDays).toEqual([0, 2, 4]);
    expect(habitDays(weeks(3, [[1, 9], [3, 14]]), today)).toBeNull();
    expect(habitDays([], today)).toBeNull();
  });
});
