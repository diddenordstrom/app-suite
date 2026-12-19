import { describe, expect, it } from "vitest";
import { weekday } from "./dates";
import { rung, type Shape, type WeekSeed } from "./nextweek";
import { suggestWeek } from "./blockplan";
import { build } from "./distribute";
import type { StepRefs } from "./steps";

// The quality day (docs/decisions/fartlek-block-planner.md): the week's threshold session goes on the day the runner picked.

const REFS: StepRefs = { thresholdPace: 255, thresholdHr: 169, zones: null, easyPace: 330 };
const seed = (over: Partial<WeekSeed> = {}): WeekSeed => ({
  weekStart: "2026-11-16", ctl: 40, atl: 44, kmBefore: [34, 36, 38], past: [],
  runDays: [2, 4, 6, 0], longRunDay: 0,
  threshold: { id: 1, effectiveDate: "2026-01-01", paceSecPerKm: 255, hr: 169 }, refs: REFS,
  crossMin: 0, targetKm: null, backoff: false, longestKm: 12, rung: 0, tempoPace: 275, ...over,
});
const shape = (over: Partial<Shape> = {}): Shape => ({ km: 40, longKm: 13, tempo: null, thr: [rung(0)], ...over });
const thrDays = (items: { type: string; date: string }[]) => items.filter((i) => i.type === "threshold").map((i) => weekday(i.date));

describe("the quality day", () => {
  it("puts the threshold session on it, where Fartlek would have picked another day", () => {
    // Tue, Thu, Sat, Sun with the long run on Sunday: Fartlek picks Thursday, the day furthest from the long run.
    expect(thrDays(build(seed(), shape()))).toEqual([4]);
    expect(thrDays(build(seed({ qualityDay: 2 }), shape()))).toEqual([2]);
    // The whole week suggestion follows it too, and keeps the long run on its own day.
    const s = suggestWeek(seed({ qualityDay: 2 }));
    expect(thrDays(s.items)).toEqual([2]);
    expect(weekday(s.items.find((i) => i.type === "long")!.date)).toBe(0);
  });

  it("places a second quality session around it, never next to it", () => {
    const items = build(seed({ runDays: [1, 2, 3, 4, 5, 6, 0], qualityDay: 2 }), shape({ km: 55, thr: [rung(0), rung(0)] }));
    const days = thrDays(items);
    expect(days).toContain(2);
    expect(days).toHaveLength(2);
    expect(days.every((d) => d === 2 || Math.abs(d - 2) > 1)).toBe(true);
  });

  it("is ignored when it isn't a run day or is the long run's day, and Fartlek picks as before", () => {
    expect(thrDays(build(seed({ qualityDay: 3 }), shape()))).toEqual(thrDays(build(seed(), shape())));
    expect(thrDays(build(seed({ qualityDay: 0 }), shape()))).toEqual(thrDays(build(seed(), shape())));
    expect(thrDays(build(seed({ qualityDay: null }), shape()))).toEqual([4]);
  });
});
