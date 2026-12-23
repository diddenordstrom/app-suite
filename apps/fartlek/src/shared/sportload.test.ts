import { describe, expect, it } from "vitest";
import { activityLoad, plannedDayLoad, plannedLoad, stepIntensity, stepsLoad, type PlannedLoadInput, type SportRefs } from "./load";
import { loadExample, loadWhy } from "./loadwhy";
import { swimLoad } from "./sportload";
import { bikePowerZones, bikePowerZonesIn, bikeZoneSecs, sportHrZonesIn, swimBands, swimPaceZones, swimPaceZonesIn, swimZoneSecs, zoneShift } from "./sportzones";
import { cssFromTest, ftpFromTest } from "./sporttest";
import { paceZoneOf } from "./pacezones";
import { plannedSecs } from "./sportweek";
import type { StepDef, WorkoutSteps } from "./steps";
import type { Activity, Effort, SportThreshold } from "./types";

const RUN = { id: 1, effectiveDate: "2026-01-01", paceSecPerKm: 287, hr: 169 };
const thr = (o: Partial<SportThreshold>): SportThreshold => ({ id: 1, sport: "bike", effectiveDate: "2026-01-01", ftp: null, css: null, hr: null, test: null, ...o });
const FTP = thr({ ftp: 245, hr: 162 }), CSS = thr({ sport: "swim", css: 114 });
type Done = Parameters<typeof activityLoad>[0];
const ride = (min: number, o: Partial<Activity> = {}): Done => ({ typeKey: "road_biking", isRun: false, distanceM: 30_000, durationS: min * 60, avgHr: 135, ...o });
const swim = (m: number, durationS: number, o: Partial<Activity> = {}): Done => ({ typeKey: "lap_swimming", isRun: false, distanceM: m, durationS, avgHr: 135, ...o });

describe("a threshold from a test", () => {
  it("is 95 % of 20 minutes, and what each of the last 200 m took", () => {
    expect(ftpFromTest(258)).toEqual({ ftp: 245 });
    expect(cssFromTest(432, 204)).toEqual({ css: 114 });
    expect(cssFromTest(433, 204)).toEqual({ css: 114.5 });
  });
  it("says why it can't be, as a key", () => {
    const why = (t400: number, t200: number) => cssFromTest(t400, t200).error?.key;
    expect([why(204, 432), why(408, 204), why(400, 204), why(0, 204), why(NaN, 204), why(1500, 200)]).toEqual(["tri.threshold.swapped", "tri.threshold.easy200", "tri.threshold.easy200", "tri.threshold.badTimes", "tri.threshold.badTimes", "tri.threshold.badTimes"]);
    expect(why(409, 204)).toBeUndefined();
    expect([ftpFromTest(NaN), ftpFromTest(20), ftpFromTest(900)].map((x) => x.error?.key)).toEqual(Array(3).fill("tri.threshold.badWatts"));
  });
});

describe("zones per sport", () => {
  it("follow the sport's threshold", () => {
    expect(bikePowerZones(245)).toEqual([135, 184, 221, 257]);
    expect(zoneShift(bikePowerZones(238), bikePowerZones(245))).toEqual({ min: 4, max: 7 });
    expect(sportHrZonesIn(null, 162)).toEqual({ bounds: [130, 144, 154, 165], auto: true });
    expect(swimPaceZones(114)).toEqual([131, 122, 116, 112]);
    expect(swimPaceZones(150)).toEqual([173, 161, 153, 147]);
    expect(swimBands(swimPaceZones(114))).toEqual({ easyFrom: 122, fastUnder: 112 }); // 2:02 and 1:52
    // A pace on a bound is of the slower zone: 2:02 is easy, 1:52 threshold.
    expect([122, 121, 112, 111].map((p) => paceZoneOf(p, swimPaceZones(114)))).toEqual([1, 2, 3, 4]);
  });
  it("are the runner's own when there are any, and nothing without either", () => {
    expect(bikePowerZonesIn([100, 150, 200, 250], 245)).toEqual({ bounds: [100, 150, 200, 250], auto: false });
    expect(swimPaceZonesIn([140, 130, 120, 110], null)).toEqual({ bounds: [140, 130, 120, 110], auto: false });
    expect(sportHrZonesIn([120, 130, 140, 150], 162)?.auto).toBe(false);
    expect([bikePowerZonesIn(null, null), swimPaceZonesIn(null, undefined), sportHrZonesIn(null, null)]).toEqual([null, null, null]);
  });
  it("count coasting as zone 1, and only the lengths swum", () => {
    expect(bikeZoneSecs({ t: [0, 5, 10, 15, 20], hr: [], speed: [], alt: [], power: [0, 180, null, 240, 300] }, bikePowerZones(245))).toEqual([5, 5, 0, 5, 5]);
    const len = (durationS: number, active = true) => ({ startS: 0, durationS, active, lap: 0, stroke: null, strokes: null });
    expect(swimZoneSecs({ poolM: 25, lengths: [len(32), len(60, false), len(28.5), len(27)] }, swimPaceZones(114))).toEqual([0, 32, 0, 28.5, 27]);
    expect(swimZoneSecs({ poolM: null, lengths: [len(32)] }, swimPaceZones(114))).toBeNull();
  });
});

describe("the load of a ride", () => {
  const load = (a: Done, t: SportThreshold | null = FTP) => activityLoad(a, RUN, 50, { threshold: t });
  it("goes by normalized power, else the average, against FTP", () => {
    expect(load(ride(60, { avgPower: 180 }))).toEqual({ load: 54, method: "pTSS", sport: "bike", fitness: 38, fatigue: 38 });
    expect(load(ride(61, { avgPower: 158 })).load).toBe(42);
    expect(load(ride(78, { avgPower: 212 })).load).toBe(97);
    expect(load(ride(60, { avgPower: 180, normPower: 200 })).load).toBe(67);
    expect(load(ride(60, { avgPower: 900 })).load).toBe(144);
  });
  it("goes by heart rate without power or FTP: the bike's own threshold when it has one, else running's as before", () => {
    // (135 − 50) / (162 − 50), squared, against (135 − 50) / (169 − 50).
    expect(load(ride(60))).toMatchObject({ load: 58, method: "hrTSS" });
    expect(load(ride(60), thr({ ftp: 245 }))).toMatchObject({ load: 51, method: "hrTSS" });
    expect(load(ride(60, { avgPower: 180 }), thr({ hr: 162 }))).toMatchObject({ load: 58, method: "hrTSS" });
    expect(load(ride(60, { avgHr: null }))).toMatchObject({ load: 40, method: "duration" });
    expect(activityLoad(ride(60), null, 50, { threshold: FTP })).toMatchObject({ load: 58, method: "hrTSS" });
  });
});

describe("the load of a swim", () => {
  const load = (a: Done, t: SportThreshold | null = CSS) => activityLoad(a, RUN, 50, { threshold: t });
  it("is the speed cubed over the time swum; the rest at the wall is not swimming", () => {
    expect(load(swim(1000, 1140, { swimS: 1140 }))).toEqual({ load: 32, method: "sTSS", sport: "swim", fitness: 22, fatigue: 22 });
    expect(load(swim(2400, 3120, { swimS: 2640 }))).toMatchObject({ load: 82, method: "sTSS" });
    // The same swim from a watch that says nothing about rests reads lower, and says why.
    expect(load(swim(2400, 3120))).toMatchObject({ load: 58, method: "sTSS", rough: "rests" });
    // Twice the pool length: held to the ceiling, not eight times.
    expect(load(swim(6316, 3600, { swimS: 3600 })).load).toBe(144);
    expect(swimLoad(3600, 6316, 114)).toBe(144);
  });
  it("goes by heart rate first in open water, by pace only without one", () => {
    const open = { typeKey: "open_water_swimming", swimS: 2100 };
    expect(load(swim(1500, 2100, open))).toEqual(activityLoad(swim(1500, 2100, open), RUN, 50));
    expect(load(swim(1500, 2100, { ...open, avgHr: null }))).toMatchObject({ method: "sTSS", rough: "openWater", load: 31 });
    expect(load(swim(1500, 2100, open), thr({ sport: "swim", css: 114, hr: 155 }))).toMatchObject({ method: "hrTSS", load: 38 });
  });
  it("counts 70 % towards running however it was judged", () => {
    for (const [a, t] of [[swim(2400, 3120, { swimS: 2640 }), CSS], [ride(180, { avgPower: 176 }), FTP]] as const) {
      const l = load(a, t);
      expect([l.fitness, l.fatigue]).toEqual([Math.round(l.load * 0.7), Math.round(l.load * 0.7)]);
    }
  });
});

describe("without a sport turned on", () => {
  it("is what it was, power, lengths and all", () => {
    for (const a of [ride(60, { avgPower: 180, normPower: 200 }), ride(60, { avgHr: null, avgPower: 180 }), swim(2400, 3120, { swimS: 2640 }), swim(1500, 2100, { typeKey: "open_water_swimming", avgHr: null })]) {
      const was = activityLoad({ ...a, avgPower: null, normPower: null, swimS: null }, RUN, 50);
      expect(JSON.stringify(activityLoad(a, RUN, 50))).toBe(JSON.stringify(was));
      expect(JSON.stringify(activityLoad(a, RUN, 50, { threshold: null }))).toBe(JSON.stringify(was));
    }
  });
  it("never judges a run or a row by the bike's threshold", () => {
    for (const a of [{ ...ride(60), typeKey: "trail_running", isRun: true, avgPower: 300 }, { ...ride(60), typeKey: "rowing", avgPower: 180 }]) expect(activityLoad({ ...a, avgHr: null }, RUN, 50, { threshold: FTP })).toEqual(activityLoad({ ...a, avgHr: null }, RUN, 50));
    const trail = { ...ride(60), typeKey: "trail_running", isRun: true };
    expect(activityLoad(trail, RUN, 50, { threshold: FTP })).toEqual(activityLoad(trail, RUN, 50));
  });
});

const wo = (sport: "bike" | "swim", effort: Effort | null, o: Partial<PlannedLoadInput>): PlannedLoadInput => ({ type: "cross", status: "planned", sport, effort, distanceKm: null, durationMin: null, steps: null, ...o });
const REFS: SportRefs = { bike: FTP, swim: CSS };
const step = (o: Omit<StepDef, "target">, target: StepDef["target"]): WorkoutSteps["items"][number] => ({ kind: "step", step: { ...o, target } });

describe("the load of a planned ride or swim", () => {
  const load = (w: PlannedLoadInput, refs = REFS) => plannedLoad(w, RUN, refs);
  it("follows its effort", () => {
    expect((["easy", "long", "threshold", "intervals"] as const).map((e) => load(wo("bike", e, { durationMin: 60 })))).toEqual([42, 52, 67, 69]);
    expect(load(wo("bike", "long", { durationMin: 180 }))).toBe(156);
    expect(load(wo("bike", "threshold", { durationMin: 75 }))).toBe(84);
    expect(plannedDayLoad(wo("bike", "long", { durationMin: 180 }), RUN, REFS)).toEqual({ fitness: 156 * 0.7, fatigue: 156 * 0.7 });
  });
  it("takes a swim by its metres, else its minutes less the wall", () => {
    expect(load(wo("swim", "easy", { distanceKm: 1.8 }))).toBe(44);
    expect(load(wo("swim", "easy", { distanceKm: 1.8, durationMin: 60 }))).toBe(44);
    expect(load(wo("swim", "easy", { durationMin: 45 }))).toBe(43);
    expect([load(wo("swim", "easy", { distanceKm: 1.5 })), load(wo("swim", "long", { distanceKm: 3 })), load(wo("swim", "threshold", { distanceKm: 2.4 })), load(wo("swim", "intervals", { distanceKm: 2.4 }))]).toEqual([37, 77, 67, 69]);
  });
  it("has a load with only a distance, threshold or not, on the time the week shows as estimated", () => {
    expect(load(wo("bike", "easy", { distanceKm: 54 }))).toBe(85); // two hours at 27 km/h
    for (const w of [wo("bike", "easy", { distanceKm: 54 }), wo("swim", "easy", { distanceKm: 1.8 })]) {
      const time = plannedSecs({ ...w, sport: w.sport! }, { thresholdPace: null, css: null });
      expect(time.estimated).toBe(true);
      expect(load(w, {})).toBe(Math.round((time.s / 3600) * 36));
    }
    expect(load(wo("bike", "easy", {}))).toBe(0);
  });
  it("is any cross session's without a threshold, and without an effort", () => {
    for (const s of ["bike", "swim"] as const) {
      const plain = plannedLoad({ type: "cross", status: "planned", distanceKm: null, durationMin: 60, steps: null }, RUN);
      expect(plain).toBe(36);
      expect([load(wo(s, "threshold", { durationMin: 60 }), {}), load(wo(s, "threshold", { durationMin: 60 }), { bike: thr({ hr: 162 }), swim: null }), load(wo(s, null, { durationMin: 60 }))]).toEqual([plain, plain, plain]);
      expect(load(wo(s, null, { distanceKm: 20 }))).toBe(plannedLoad({ type: "cross", status: "planned", distanceKm: 20, durationMin: null, steps: null }, RUN));
    }
    expect(load({ ...wo("bike", "long", { durationMin: 180 }), status: "dropped" })).toBe(0);
  });
  it("goes step by step when it has steps", () => {
    const easy = { kind: "easy" } as const, reps = (target: StepDef["target"]): WorkoutSteps => ({ v: 1, items: [step({ min: 15 }, easy), { kind: "repeat", times: 3, work: { min: 12, target }, rest: { min: 5, target: easy } }, step({ min: 14 }, easy)] });
    // 36 min at 97.5 % are 57.0 and the other 39 at 65 % are 27.5.
    expect([84, 85]).toContain(load(wo("bike", "threshold", { durationMin: 75, steps: reps({ kind: "ftp", lo: 95, hi: 100 }) })));
    expect(stepsLoad(reps({ kind: "watts", lo: 233, hi: 245 }), RUN, "bike", FTP)).toBe(stepsLoad(reps({ kind: "ftp", lo: 95, hi: 100 }), RUN, "bike", FTP));
    expect(load(wo("bike", "threshold", { durationMin: 75, steps: reps({ kind: "ftp", lo: 95, hi: 100 }) }), {})).toBe(45);
    // 10 × 100 m at CSS with 20 s at the wall: 19 minutes at threshold, and the wall adds nothing.
    const set = (rest: StepDef | null): WorkoutSteps => ({ v: 1, items: [{ kind: "repeat", times: 10, work: { km: 0.1, target: { kind: "css", lo: 0, hi: 0 } }, rest }] });
    expect(stepsLoad(set({ min: 1 / 3, target: { kind: "rest" } }), RUN, "swim", CSS)).toBe(32);
    expect(stepsLoad(set(null), RUN, "swim", CSS)).toBe(32);
  });
  it("reads every target of the two sports, and a run's as before", () => {
    const at = (target: StepDef["target"], sport: "bike" | "swim", ref: SportThreshold | null = sport === "bike" ? FTP : CSS) => Math.round(stepIntensity(target, RUN, sport, ref) * 1000) / 1000;
    expect([at(null, "bike"), at({ kind: "jog" }, "bike"), at({ kind: "zone", zone: 4 }, "bike"), at({ kind: "watts", lo: 245, hi: 245 }, "bike"), at({ kind: "watts", lo: 245, hi: 245 }, "bike", null), at({ kind: "hr", bpm: 162 }, "bike"), at({ kind: "rest" }, "bike")]).toEqual([0.65, 0.5, 0.98, 1, 0.65, 1, 0]);
    expect([at(null, "swim"), at({ kind: "css", lo: 0, hi: 0 }, "swim"), at({ kind: "css", lo: 4, hi: 8 }, "swim"), at({ kind: "pace100", sec: 120 }, "swim"), at({ kind: "pace100", sec: 120 }, "swim", null), at({ kind: "hr", bpm: 150 }, "swim")]).toEqual([0.88, 1, 0.95, 0.95, 0.88, 0.88]);
    expect([stepIntensity(null, RUN), stepIntensity({ kind: "zone", zone: 1 }, RUN)]).toEqual([0.72, 0.65]);
  });
});

describe("where a load comes from", () => {
  const why = (a: Done, t: SportThreshold | null) => loadWhy({ avgPower: null, normPower: null, ...a }, activityLoad(a, RUN, 50, { threshold: t }), t, RUN.hr).map((m) => ({ ...m, params: m.params && Object.fromEntries(Object.entries(m.params).map(([k, v]) => [k, typeof v === "string" ? v.replace(/\u00a0/g, " ") : v])) }));
  it("is said in the runner's own numbers", () => {
    expect(why(ride(78, { avgPower: 212 }), FTP)).toEqual([{ key: "tri.load.bikePower", params: { watts: "212 W", ftp: "245 W", time: "78\u00a0min", load: 97 } }]);
    expect(why(ride(78, { avgPower: 212, normPower: 217 }), FTP)[0]).toMatchObject({ key: "tri.load.bikeNp", params: { watts: "217 W", load: 102 } });
    expect(why(swim(2400, 3120, { swimS: 2640 }), CSS)).toEqual([{ key: "tri.load.swimPace", params: { metres: 2400, time: "44\u00a0min", pace: "1:50/100 m", css: "1:54/100 m", load: 82 } }]);
    expect(why(swim(2400, 3120), CSS)[1]).toMatchObject({ key: "tri.load.rests" });
    expect(why(ride(60), thr({ hr: 162 }))).toEqual([{ key: "tri.load.hr", params: { bpm: 135, hr: 162, time: "60\u00a0min", load: 58 } }]);
    expect(why(ride(60), null)[0].params).toMatchObject({ hr: 169, load: 51 });
    expect(why(ride(60, { avgHr: null }), null)).toEqual([]);
  });
  it("has an example hour for the settings page", () => {
    expect(loadExample("bike", FTP, 50)).toEqual({ key: "tri.load.example.bike", params: { watts: "180\u00a0W", load: 54 } });
    expect(loadExample("swim", CSS, 50)).toEqual({ key: "tri.load.example.swim", params: { pace: "2:05/100\u00a0m", load: 76 } });
    expect(loadExample("bike", thr({ hr: 162 }), 50)).toEqual({ key: "tri.load.example.hr", params: { bpm: 140, load: 65 } });
    expect(loadExample("swim", null, 50)).toBeNull();
  });
});
