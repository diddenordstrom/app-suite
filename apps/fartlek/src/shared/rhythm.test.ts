import { describe, expect, it } from "vitest";
import { addDays, type ISODate } from "./dates";
import { MIN_DAYS, meanRamp, monotonyOf, rampWeeks, weekRhythms, type RhythmPoint } from "./rhythm";

// 2026-12-14 is a Monday; today is the Thursday of that week.
const MON: ISODate = "2026-12-14", TODAY: ISODate = "2026-12-17";

/** A day-by-day series: fitness climbs by `step` a day, the load is the same each day unless `load` says otherwise. */
function series(from: ISODate, to: ISODate, ctl: (i: number) => number, load: (d: ISODate) => number = () => 0, projectedFrom?: ISODate): RhythmPoint[] {
  const out: RhythmPoint[] = [];
  for (let d = from, i = 0; d <= to; d = addDays(d, 1), i++) out.push({ date: d, ctl: ctl(i), load: load(d), ...(projectedFrom && d >= projectedFrom ? { projected: true } : {}) });
  return out;
}

describe("monotonyOf", () => {
  it("is the mean over the population SD, rest days counting as 0", () => {
    // 100, 0, 0, 0, 0, 0, 0: mean 14.29, SD 34.99.
    const m = monotonyOf([100, 0, 0, 0, 0, 0, 0]);
    expect(m.total).toBe(100);
    expect(m.mean).toBeCloseTo(14.2857, 3);
    expect(m.sd).toBeCloseTo(34.99, 1);
    expect(m.monotony).toBeCloseTo(0.408, 2);
    expect(m.strain).toBeCloseTo(100 * 0.408, 0);
  });
  it("is high when every day is alike, low when hard days stand out", () => {
    expect(monotonyOf([60, 55, 65, 60, 58, 62, 60]).monotony!).toBeGreaterThan(10);
    expect(monotonyOf([120, 0, 40, 0, 90, 30, 0]).monotony!).toBeLessThan(1.3);
  });
  it("guards a zero SD: no load, or exactly the same load every day", () => {
    expect(monotonyOf([0, 0, 0, 0, 0, 0, 0])).toMatchObject({ monotony: null, strain: null, total: 0 });
    expect(monotonyOf([50, 50, 50, 50, 50, 50, 50])).toMatchObject({ monotony: null, strain: null, total: 350 });
    expect(monotonyOf([]).monotony).toBeNull();
  });
  it("matches the worked example: mean 61 over SD 52", () => {
    const m = monotonyOf([150, 0, 60, 0, 120, 0, 97]);
    expect(Math.round(m.mean)).toBe(61);
    expect(m.monotony).toBeCloseTo(m.mean / m.sd, 10);
  });
});

describe("rampWeeks", () => {
  // Fitness 40 on the day before the first week, +1 a day: +7 a week.
  const first = addDays(MON, -11 * 7);
  const s = series(addDays(first, -1), addDays(MON, 6 + 14), (i) => 40 + i);

  it("is the fitness at the end of a week minus the end of the week before", () => {
    const w = rampWeeks(s.filter((p) => p.date <= TODAY), TODAY);
    expect(w).toHaveLength(12);
    expect(w[0]!.weekStart).toBe(first);
    expect(w[0]!.ramp).toBeCloseTo(7, 10);
    expect(w[0]!.complete).toBe(true);
  });
  it("ends the running week at today's fitness and keeps it out of the mean", () => {
    const w = rampWeeks(s.filter((p) => p.date <= TODAY), TODAY);
    const cur = w.at(-1)!;
    expect(cur.current).toBe(true);
    expect(cur.complete).toBe(false);
    expect(cur.ramp).toBeCloseTo(4, 10);
    expect(meanRamp(w, 100, 4)!.mean).toBeCloseTo(7, 10);
    expect(meanRamp(w, 100, 4)!.pct).toBeCloseTo(7, 10);
  });
  it("adds whole forecast weeks, as planned, and stops where the forecast stops", () => {
    const withPlan = rampWeeks(s, TODAY);
    expect(withPlan).toHaveLength(14);
    expect(withPlan.slice(-2).every((x) => x.planned)).toBe(true);
    expect(withPlan.at(-1)!.weekStart).toBe(addDays(MON, 14));
    const short = rampWeeks(s.filter((p) => p.date <= addDays(MON, 8)), TODAY);
    expect(short.filter((x) => x.planned)).toHaveLength(0);
  });
  it("skips weeks the series does not reach back to, and has no mean without a finished week", () => {
    const thin = series(addDays(MON, -1), TODAY, (i) => i);
    expect(rampWeeks(thin, TODAY).filter((x) => !x.planned)).toHaveLength(1);
    expect(meanRamp(rampWeeks(thin, TODAY), 10)).toBeNull();
  });
  it("lets a lighter week dip below zero", () => {
    const dip = series(addDays(first, -1), TODAY, (i) => (i < 30 ? 40 + i : 70 - (i - 30) * 0.5));
    expect(rampWeeks(dip, TODAY).some((x) => x.ramp < 0)).toBe(true);
  });
});

describe("weekRhythms", () => {
  const load = (d: ISODate) => ({ "2026-12-07": 100, "2026-12-09": 60, "2026-12-11": 80, "2026-12-14": 90, "2026-12-15": 0, "2026-12-16": 70, "2026-12-17": 30 })[d] ?? 0;
  const s = series(addDays(MON, -7 * 12), TODAY, () => 50, load);

  it("makes 12 weeks, Monday first, with seven daily loads", () => {
    const w = weekRhythms(s, TODAY);
    expect(w).toHaveLength(12);
    const prev = w.at(-2)!;
    expect(prev.weekStart).toBe("2026-12-07");
    expect(prev.loads).toEqual([100, 0, 60, 0, 80, 0, 0]);
    expect(prev.complete).toBe(true);
    expect(prev.total).toBe(240);
  });
  it("counts rest days as 0 in the mean", () => {
    const prev = weekRhythms(s, TODAY).at(-2)!;
    expect(prev.mean).toBeCloseTo(240 / 7, 10);
  });
  it("counts only the days so far in the running week, with days to come as null", () => {
    const cur = weekRhythms(s, TODAY).at(-1)!;
    expect(cur.current).toBe(true);
    expect(cur.loads).toEqual([90, 0, 70, 30, null, null, null]);
    expect(cur.days).toBe(4);
    expect(cur.monotony).not.toBeNull();
  });
  it(`gives no monotony before ${MIN_DAYS} days of the running week`, () => {
    const early = weekRhythms(s.filter((p) => p.date <= "2026-12-15"), "2026-12-15").at(-1)!;
    expect(early.days).toBe(2);
    expect(early.monotony).toBeNull();
    expect(early.strain).toBeNull();
  });
  it("leaves an empty week with no monotony instead of dividing by zero", () => {
    const empty = weekRhythms(s, TODAY)[0]!;
    expect(empty.total).toBe(0);
    expect(empty.monotony).toBeNull();
  });
  it("follows a Sunday week start", () => {
    const w = weekRhythms(s, TODAY, "sunday").at(-1)!;
    expect(w.weekStart).toBe("2026-12-13");
    expect(w.loads.slice(0, 5)).toEqual([0, 90, 0, 70, 30]);
  });
});
