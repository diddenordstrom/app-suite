import { describe, expect, it } from "vitest";
import { baseWeek, repeatItems, scaleWeek, type RepeatRefs } from "./repeatweek";
import { parseSteps, plannedFromSteps, stepsSummary, stepsText, type StepRefs } from "./steps";
import type { Discipline, Workout } from "./types";

const steps = (d: Discipline): StepRefs => ({ thresholdPace: d === "run" ? 270 : null, thresholdHr: null, zones: null, easyPace: d === "run" ? 340 : null, ...(d === "run" ? {} : { sport: d, ftp: 240, css: 110 }) });
const refs = (o: Partial<RepeatRefs> = {}): RepeatRefs => ({ units: "metric", steps, longCapKm: null, ...o });
let id = 0;
const w = (date: string, o: Partial<Workout>): Workout => ({
  id: ++id, date, type: "easy", distanceKm: null, durationMin: null, zone2: false, sport: null, notes: null, status: "planned", skipReason: null, manualActivityId: null, manualUnlinked: false, steps: null, blueprint: null, ...o,
});
const withSteps = (text: string, d: Discipline = "run") => { const s = parseSteps(text, "metric", "en", d).steps!; return { steps: s, ...plannedFromSteps(s, steps(d), d) }; };
const km = (ws: Workout[]) => ws.map((x) => x.distanceKm);
const min = (ws: Workout[]) => ws.map((x) => x.durationMin);

const run = () => [
  w("2026-12-21", { type: "strength", durationMin: 45 }), w("2026-12-22", { distanceKm: 11 }),
  w("2026-12-24", { type: "threshold", ...withSteps("2 km easy, 3x2 km @threshold / 0.4 km jog, 2 km easy") }),
  w("2026-12-26", { distanceKm: 9 }), w("2026-12-27", { type: "long", distanceKm: 17 }),
];

describe("a build week", () => {
  it("adds about 5 % on the easy and long runs, and leaves the threshold session and the gym", () => {
    const was = run(), now = scaleWeek(was, "build", refs({ longCapKm: 18.5 }));
    expect(km(now)).toEqual([null, 12, 10.8, 9.5, 18]);
    expect(now[2]).toBe(was[2]);
    expect(now[0]).toBe(was[0]);
  });

  it("keeps the long run under the cap, and never shortens one already over it", () => {
    expect(km(scaleWeek(run(), "build", refs({ longCapKm: 17.5 })))[4]).toBe(17.5);
    expect(km(scaleWeek(run(), "build", refs({ longCapKm: 15 })))[4]).toBe(17);
  });

  it("grows ride, swim and run each by itself, in its own unit", () => {
    const ride = (o: Partial<Workout>) => w("2026-12-12", { type: "cross", sport: "bike", ...o }), swim = (m: number, min_: number) => w("2026-12-08", { type: "cross", sport: "swim", effort: "easy", distanceKm: m / 1000, durationMin: min_ });
    const now = scaleWeek([ride({ effort: "threshold", durationMin: 60 }), ride({ effort: "easy", durationMin: 60 }), ride({ effort: "long", durationMin: 165 }), swim(1800, 45), swim(2200, 55), swim(1500, 35),
      w("2026-12-09", { distanceKm: 8 }), w("2026-12-12", { distanceKm: 4 }), w("2026-12-10", { type: "threshold", distanceKm: 9 }), w("2026-12-13", { type: "long", distanceKm: 15 })], "build", refs());
    expect(min(now).slice(0, 3)).toEqual([60, 65, 175]);
    expect(km(now).slice(3)).toEqual([1.9, 2.3, 1.6, 8.5, 4.5, 9, 16]);
    expect(now[3].durationMin).toBe(48); // the swim's time follows its metres
  });

  it("makes the run longer and keeps its strides", () => {
    const [x] = scaleWeek([w("2026-12-22", withSteps("8 km easy, 4x20 s strides / 1 min jog"))], "build", refs());
    expect(stepsText(x.steps, "en", "metric")).toBe("8.5 km easy, 4x20 s strides / 60 s jog".replace("60 s", "1 min"));
    expect(x.distanceKm).toBe(plannedFromSteps(x.steps!, steps("run")).distanceKm);
  });

  it("leaves other sports without an effort, and a week of only hard sessions, as they were", () => {
    const week = [w("2026-12-22", { type: "cross", sport: "row", durationMin: 40 }), w("2026-12-23", { type: "intervals", distanceKm: 8 }), w("2026-12-24", { type: "rest" })];
    expect(scaleWeek(week, "build", refs())).toEqual(week);
  });

  it("moves in half miles for a runner in miles", () => {
    const [x] = scaleWeek([w("2026-12-22", { distanceKm: 6 * 1.609344 })], "build", refs({ units: "imperial" }));
    expect(x.distanceKm! / 1.609344).toBeCloseTo(6.5, 2);
  });
});

describe("a lighter week", () => {
  it("lands near 70 % with one rep less at the same effort, every session still there", () => {
    const now = scaleWeek(run(), "light", refs());
    expect(stepsSummary(now[2].steps, "en", "metric")).toBe("2×2 km threshold");
    const sum = km(now).reduce<number>((a, x) => a + (x ?? 0), 0);
    expect(sum / 47.8).toBeGreaterThan(0.68);
    expect(sum / 47.8).toBeLessThan(0.72);
    expect(now).toHaveLength(5);
    expect(now[0].durationMin).toBe(30);
  });

  it("never makes a session longer or empty", () => {
    for (const d of [0.4, 1, 2, 3.3, 5, 21.1]) {
      const [x] = scaleWeek([w("2026-12-22", { distanceKm: d })], "light", refs());
      expect(x.distanceKm!).toBeGreaterThan(0);
      expect(x.distanceKm!).toBeLessThanOrEqual(d);
    }
  });
});

describe("the copy", () => {
  it("moves every session by whole weeks and plans it again", () => {
    const [x] = repeatItems([w("2026-12-08", { distanceKm: 8, status: "skipped", skipReason: "sick", manualActivityId: "a" })], "2026-12-07", "2026-12-21", "same", refs());
    expect(x).toMatchObject({ date: "2026-12-22", distanceKm: 8, status: "planned", skipReason: null, manualActivityId: null, from: { distanceKm: 8 } });
  });

  it("builds on the latest week that was neither lighter nor a race week", () => {
    const wk = (weekStart: string, o = {}) => ({ weekStart, sessions: 5, light: false, race: false, ...o });
    expect(baseWeek([wk("d"), wk("c")])).toEqual({ source: "d", passed: null });
    expect(baseWeek([wk("d", { light: true }), wk("c")])).toEqual({ source: "c", passed: "light" });
    expect(baseWeek([wk("d", { race: true }), wk("c", { light: true }), wk("b", { sessions: 0 }), wk("a")])).toEqual({ source: "a", passed: "race" });
    expect(baseWeek([wk("d", { light: true }), wk("c", { light: true })])).toEqual({ source: "d", passed: null });
  });
});
