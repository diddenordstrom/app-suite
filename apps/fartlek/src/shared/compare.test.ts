import { describe, expect, it } from "vitest";
import { applyChange, scenarioPrediction, summarizeScenario, type ScenarioInput, type ScenarioSim, type ScenarioWeek } from "./compare";
import { tandaMarathon, vickersMarathon } from "./racemodels";
import { addDays } from "./dates";

// The scenario comparison (docs/decisions/fartlek-scenarios.md).
const base: ScenarioInput = {
  history: [40, 42, 44, 46, 48, 50], runDays: [2, 4, 6, 0], longRunDay: 0, gymDays: [1], doubles: "off", start: "2027-01-04",
  race: { inWeeks: 16, peakKm: 70 },
  away: [{ id: 7, from: "2027-02-01", to: "2027-02-07", kind: "off" }, { id: 8, from: "2027-03-01", to: "2027-03-03", kind: "nolong" }],
};

describe("applyChange", () => {
  it("leaves the input alone with an empty change, and never changes the input it was given", () => {
    const copy = structuredClone(base);
    expect(applyChange(base, {})).toEqual(base);
    applyChange(base, { startLater: 2, peakKm: null, awayRemove: [7], runDays: [1, 3] });
    expect(base).toEqual(copy);
  });

  it("changes run days and moves a long-run day that is no longer one", () => {
    expect(applyChange(base, { runDays: [6, 2, 4, 0, 3] })).toMatchObject({ runDays: [0, 2, 3, 4, 6], longRunDay: 0 });
    expect(applyChange(base, { runDays: [2, 4, 6] }).longRunDay).toBe(6);
    expect(applyChange(base, { runDays: [2, 4, 6], longRunDay: 4 }).longRunDay).toBe(4);
    expect(applyChange(base, { longRunDay: 6 }).longRunDay).toBe(6);
  });

  it("starts later: the weeks in between run like the last four, the race comes closer", () => {
    const r = applyChange(base, { startLater: 3 });
    expect(r.start).toBe(addDays("2027-01-04", 21));
    expect(r.race!.inWeeks).toBe(13);
    expect(r.history).toEqual([40, 42, 44, 46, 48, 50, 47, 47, 47]);
    expect(applyChange({ ...base, history: Array(26).fill(30) }, { startLater: 2 }).history).toHaveLength(26);
  });

  it("sets and clears the peak-week cap, the rhythm, gym and doubles", () => {
    expect(applyChange(base, { peakKm: 60 }).race).toEqual({ inWeeks: 16, peakKm: 60 });
    expect(applyChange(base, { peakKm: null }).race).toEqual({ inWeeks: 16 });
    expect(applyChange(base, { rhythm: "2:1", gymDays: [3, 1, 3], doubles: "gym" })).toMatchObject({ rhythm: "2:1", gymDays: [1, 3], doubles: "gym" });
  });

  it("adds and removes absence periods", () => {
    const add = { from: "2027-03-15", to: "2027-03-28", kind: "easy" as const, runs: 3 };
    expect(applyChange(base, { awayRemove: [7], awayAdd: [add] }).away).toEqual([base.away![1], add]);
    expect(applyChange({ ...base, away: undefined }, { awayAdd: [add] }).away).toEqual([add]);
  });
});

const wk = (i: number, km: number, o: Partial<ScenarioWeek> = {}): ScenarioWeek =>
  ({ weekStart: addDays("2027-01-04", i * 7), role: "build", km, longKm: Math.round(km * 0.34), runSecs: km * 330, ...o });
const sim = (weeks: ScenarioWeek[], distanceKm = 42.195): ScenarioSim => ({
  weeks, race: { date: addDays(weeks.at(-1)!.weekStart, 6), distanceKm }, raceForm: 8.5, notes: ["asked for a run day"],
  road: { trackShort: [{ wip: 5, target: 32, reached: 29 }] },
});

describe("summarizeScenario", () => {
  const weeks = [
    ...[50, 55, 60, 45, 62, 66, 70, 50, 72, 75, 78, 55].map((km, i) => wk(i, km, { role: i % 4 === 3 ? "lighter" : "build", longKm: i === 10 ? 32 : i === 9 ? 30 : 20 })),
    wk(12, 55, { role: "taper" }), wk(13, 40, { role: "taper" }), wk(14, 20, { role: "race", longKm: null }),
  ];

  it("counts km, long runs, lighter weeks and passes the road's misses and the notes on", () => {
    const s = summarizeScenario(sim(weeks), [40, 40]);
    expect(s).toMatchObject({
      weeks: 15, totalKm: 853, peakWeekKm: 78, longestRunKm: 32, longRuns30: 2, lighterWeeks: 3, raceForm: 8.5,
      notes: ["asked for a run day"], trackShort: [{ wip: 5, target: 32, reached: 29 }],
    });
    expect(s.kmPerWeek).toEqual(weeks.map((w) => w.km));
  });

  it("counts the weeks with two threshold or undertröskel sessions (a long or easy run, gym or cross-training doesn't count)", () => {
    const sessions = ["G60 T8.6[3x8] X30 E6s L14", "G60 E5s T8.7[3x8] X30 T9.9 E6s L14", "G60 T9[mp-tempo#0] X30 T10[3x10] L26", "G60 E6s T6.6[4x3] X30", undefined];
    const s = summarizeScenario(sim(sessions.map((x, i) => wk(i, 50, x ? { sessions: x } : {}))), [40]);
    expect(s.twoQualityWeeks).toBe(2);
  });

  it("predicts a marathon from the 8 weeks before the race week: Tanda, and Vickers with a Riegel time", () => {
    const p = scenarioPrediction(sim(weeks), [], { goalSeconds: 3 * 3600 + 15 * 60, riegelMarathonS: 3 * 3600 + 10 * 60 })!;
    const km = [45, 62, 66, 70, 50, 72, 75, 78, 55, 55, 40].slice(3, 11);
    const mean = Math.round(km.reduce((a, x) => a + x, 0) / 8 * 10) / 10;
    expect(p.weeklyKm).toBe(mean);
    expect(p.meanPaceSecPerKm).toBe(330);
    expect(p.tanda!.seconds).toBe(Math.round(tandaMarathon(mean, 330)));
    expect(p.vickers).toBe(Math.round(vickersMarathon(3 * 3600 + 10 * 60, mean)));
    expect(p.low).toBe(Math.min(p.tanda!.seconds, p.vickers!));
    expect(p.high).toBe(Math.max(p.tanda!.seconds, p.vickers!));
    expect(p.goalSeconds).toBe(11700);
    expect(scenarioPrediction(sim(weeks), [])!.vickers).toBeNull();
  });

  it("fills a short road's window with the history's km", () => {
    const p = scenarioPrediction(sim([wk(0, 60), wk(1, 60), wk(2, 30, { role: "race" })]), [30, 30, 30, 30, 30, 30, 30])!;
    expect(p.weeklyKm).toBe(37.5);
  });

  it("has no prediction for a half, without a race, or with no week before the race", () => {
    expect(scenarioPrediction(sim(weeks, 21.0975), [])).toBeNull();
    expect(scenarioPrediction({ ...sim(weeks), race: null }, [])).toBeNull();
    expect(scenarioPrediction(sim([wk(0, 30, { role: "race" })]), [40])).toBeNull();
  });
});
