import { describe, expect, it } from "vitest";
import { activityLoad, loadSportOf, SPORT_FACTORS, sportOf } from "./load";
import { plannedKmOf, summarizeWeek } from "./compliance";
import { fmtHours, fmtHoursDec, fmtMetres, fmtPace100, fmtPlanMin, fmtWatts } from "./format";
import { disciplineOf, isBlockKey, isKeySession, isRunRace, mixedWeek, sportThresholdOn, sumCrossByDay, workoutDiscipline } from "./sports";
import { EFFORTS, type Activity, type SportThreshold, type Workout } from "./types";

const wo = (o: Partial<Workout>): Workout => ({ id: 1, date: "2026-11-16", type: "easy", distanceKm: null, durationMin: null, zone2: false, sport: null, notes: null, status: "planned", skipReason: null, manualActivityId: null, manualUnlinked: false, steps: null, blueprint: null, ...o });
const act = (typeKey: string, o: Partial<Activity> = {}): Activity => ({ id: typeKey, name: typeKey, typeKey, startTimeLocal: "2026-11-16 07:00:00", date: "2026-11-16", distanceM: 2000, durationS: 3000, avgHr: 140, maxHr: null, elevationGain: null, zoneSecs: null, isRun: typeKey === "running", thresholdFlag: false, hasDetail: false, ...o });

describe("which sport something is", () => {
  it("knows the three from a watch's type, and nothing else", () => {
    expect(["running", "trail_running", "virtual_run", "road_biking", "indoor_cycling", "virtual_ride", "e_biking", "lap_swimming", "open_water_swimming", "swimming", "rowing", "walking", "strength_training", "hiking", "yoga", "multi_sport"].map(disciplineOf))
      .toEqual(["run", "run", "run", "bike", "bike", "bike", "bike", "swim", "swim", "swim", null, null, null, null, null, null]);
    expect([wo({ type: "long" }), wo({ type: "race" }), wo({ type: "cross", sport: "bike" }), wo({ type: "cross", sport: "row" }), wo({ type: "cross" }), wo({ type: "strength" }), wo({ type: "rest" })].map(workoutDiscipline))
      .toEqual(["run", "run", "bike", null, null, null, null]);
  });

  it("calls a ride or swim key by its effort, and only then", () => {
    const of = (sport: "bike" | "swim") => EFFORTS.map((effort) => isKeySession(wo({ type: "cross", sport, effort })));
    expect([of("bike"), of("swim")]).toEqual([[false, true, true, true], [false, true, true, true]]);
    expect([wo({ type: "cross", sport: "bike", distanceKm: 120 }), wo({ type: "cross", sport: "row", effort: "long" }), wo({}), wo({ type: "strength" })].map(isKeySession)).toEqual([false, false, false, false]);
    expect([isKeySession(wo({ type: "race" })), isBlockKey(wo({ type: "race" })), isBlockKey(wo({ type: "long" })), isBlockKey(wo({ type: "cross", sport: "swim", effort: "threshold" }))]).toEqual([true, false, true, true]);
    expect([isRunRace({}), isRunRace({ kind: "run" }), isRunRace({ kind: "tri" })]).toEqual([true, true, false]);
  });

  it("calls a week mixed only for a sport that is on, planned or done", () => {
    const week = (workouts: Workout[], extras: Activity[] = []) => ({ sessions: workouts.map((workout) => ({ workout, activity: null })), extras });
    const ride = wo({ type: "cross", sport: "bike" });
    expect(mixedWeek([], week([ride], [act("lap_swimming")]))).toBe(false);
    expect(mixedWeek(["bike"], week([ride]))).toBe(true);
    expect(mixedWeek(["swim"], week([ride]))).toBe(false);
    expect(mixedWeek(["swim"], week([], [act("lap_swimming")]))).toBe(true);
    expect(mixedWeek(["bike", "swim"], week([wo({}), wo({ type: "strength" }), wo({ type: "cross", sport: "row" })], [act("running"), act("walking")]))).toBe(false);
    expect(mixedWeek(["bike"], week([{ ...ride, status: "dropped" }]))).toBe(false);
    // A ride that filled a session without a sport still makes the week one in time.
    expect(mixedWeek(["bike"], { sessions: [{ workout: wo({ type: "cross" }), activity: act("cycling") }], extras: [] })).toBe(true);
  });

  it("adds a day's other sports together, and leaves one a day as it was", () => {
    expect(sumCrossByDay([{ day: 4, min: 30 }, { day: 6, min: 60 }])).toEqual([{ day: 4, min: 30 }, { day: 6, min: 60 }]);
    expect(sumCrossByDay([{ day: 2, min: 75, sport: "bike" }, { day: 2, min: 30, sport: "swim" }])).toEqual([{ day: 2, min: 105 }]);
  });

  it("picks the threshold that held on the day", () => {
    const at = (effectiveDate: string, ftp: number): SportThreshold => ({ id: ftp, sport: "bike", effectiveDate, ftp, css: null, hr: null, test: null });
    const list = [at("2026-10-01", 245), at("2026-03-01", 238)];
    expect(["2026-01-01", "2026-09-30", "2026-10-01"].map((d) => sportThresholdOn(list, d)!.ftp)).toEqual([238, 238, 245]);
    expect(sportThresholdOn([], "2026-01-01")).toBeNull();
  });
});

describe("swimming as a sport of its own", () => {
  it("counts exactly what it did as one of the others", () => {
    expect(SPORT_FACTORS.swim).toEqual(SPORT_FACTORS.other);
    const t = { id: 1, effectiveDate: "2026-01-01", paceSecPerKm: 287, hr: 169 };
    for (const a of [act("lap_swimming"), act("open_water_swimming", { avgHr: null }), act("swimming", { durationS: 5400, avgHr: 155 })]) {
      const { sport, ...load } = activityLoad(a, t, 50), { sport: was, ...before } = activityLoad({ ...a, typeKey: "rowing" }, t, 50);
      expect([sport, was]).toEqual(["swim", "other"]);
      expect(load).toEqual(before);
    }
    // 50 min at 140 bpm: (90 / 119)² an hour, and 70 % of it towards running.
    expect(activityLoad(act("lap_swimming"), t, 50)).toMatchObject({ load: 48, fitness: 34, fatigue: 34 });
    expect(["rowing", "walking", "yoga", "road_biking"].map((k) => loadSportOf(k) === sportOf(k))).toEqual([true, true, true, true]);
  });
});

describe("the run week beside other sports", () => {
  it("counts no km of a ride or swim with an effort, and one without as always", () => {
    expect(plannedKmOf(wo({ type: "cross", sport: "bike", effort: "long", distanceKm: 90 }))).toBe(0);
    expect(plannedKmOf(wo({ type: "cross", sport: "swim", effort: "easy", distanceKm: 1.8 }))).toBe(0);
    expect(plannedKmOf(wo({ type: "cross", sport: "bike", distanceKm: 90 }))).toBe(90);
    expect(plannedKmOf(wo({ distanceKm: 9 }))).toBe(9);
    const week = summarizeWeek("2026-11-16", [wo({ id: 1, distanceKm: 9 }), wo({ id: 2, type: "cross", sport: "bike", effort: "long", distanceKm: 90 }), wo({ id: 3, type: "cross", sport: "swim", effort: "threshold", distanceKm: 2.4 })], [act("road_biking")], null, "2026-11-23");
    expect(week).toMatchObject({ plannedKm: 9, targetKm: 9, keyPlanned: 2, keyDone: 1, keySoFar: 2 });
  });
});

describe("how amounts are written", () => {
  const plain = (s: string) => s.replace(/\u00a0/g, " ");
  it("in both languages", () => {
    expect([fmtHours(16860), fmtHours(43020), fmtHours(3599), fmtHours(0), fmtHours(null)].map(plain)).toEqual(["4:41 h", "11:57 h", "1:00 h", "0:00 h", "–"]);
    expect([fmtHoursDec(124560, "sv-SE"), fmtHoursDec(324000, "sv-SE"), fmtHoursDec(124560, "en-GB")].map(plain)).toEqual(["34,6 h", "90,0 h", "34.6 h"]);
    expect([fmtMetres(4200, "sv-SE"), fmtMetres(4200, "en-GB"), fmtMetres(800, "sv-SE"), fmtMetres(12400, "sv-SE")].map(plain)).toEqual(["4 200 m", "4,200 m", "800 m", "12 400 m"]);
    expect([fmtPlanMin(75), fmtPlanMin(180), fmtPlanMin(150), fmtPlanMin(119.6)].map(plain)).toEqual(["75 min", "3 h", "2:30 h", "2 h"]);
    expect([fmtPace100(114), fmtPace100(null), fmtWatts(245.4), fmtWatts(null)].map(plain)).toEqual(["1:54/100 m", "–", "245 W", "–"]);
  });
});

describe("a swimrun", () => {
  it("is no swim: it is loaded on heart rate as any other sport, not on a pace that has the running in it", () => {
    for (const typeKey of ["swimrun", "swim_run"]) {
      expect(disciplineOf(typeKey)).toBeNull();
      const a = { typeKey, isRun: false, distanceM: 20_000, durationS: 3 * 3600, avgHr: 145 };
      const css = { id: 1, sport: "swim" as const, effectiveDate: "2027-01-01", ftp: null, css: 114, hr: null, test: null };
      expect(activityLoad(a, { id: 1, effectiveDate: "2027-01-01", paceSecPerKm: 287, hr: 169 }, 50, { threshold: css })).toMatchObject({ method: "hrTSS", sport: "other" });
    }
  });
});
