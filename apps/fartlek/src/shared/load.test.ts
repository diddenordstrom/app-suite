import { describe, expect, it } from "vitest";
import { activityLoad, plannedDayLoad, sportOf } from "./load";
import { GAP_RATIO, gapRatio } from "./gap";
import type { Stream } from "./types";

/*
 * rTSS on grade-adjusted pace: a hilly run's average pace is divided by its GAP ratio (shared/gap.ts), so it
 * scores what it was worth on the flat. Flat runs, runs without altitude and treadmill runs are unchanged.
 */

const thr = { id: 1, effectiveDate: "2026-01-01", paceSecPerKm: 300, hr: 170 };
const run = { typeKey: "running", isRun: true, distanceM: 10000, durationS: 3300, avgHr: 160 };

/** An hour-long loop at 3 m/s, a sample every 5 s; `grade` up for the first half and down for the second. */
function loop(grade: number, withAlt = true): Stream {
  const t: number[] = [], speed: number[] = [], alt: (number | null)[] = [];
  let h = 50;
  for (let s = 0; s <= 3600; s += 5) {
    if (s > 0) h += (s <= 1800 ? grade : -grade) * 3 * 5;
    t.push(s); speed.push(3); alt.push(withAlt ? h : null);
  }
  return { t, hr: t.map(() => 150), speed, alt };
}

describe("rTSS on grade-adjusted pace", () => {
  it("a hilly loop is worth more than its raw pace: up costs more than down gives back", () => {
    const r = gapRatio(loop(0.05))!;
    expect(r).toBeGreaterThan(1.03);
    const raw = activityLoad(run, thr);
    const hilly = activityLoad({ ...run, gapRatio: r }, thr);
    expect(raw).toMatchObject({ method: "rTSS" });
    expect(raw.gap).toBeUndefined();
    expect(hilly).toMatchObject({ method: "rTSS", gap: true });
    expect(hilly.load).toBeGreaterThan(raw.load);
    // Load goes with intensity squared: the same run, at the pace it was worth on the flat.
    expect(hilly.load).toBe(activityLoad({ ...run, distanceM: run.distanceM * r }, thr).load);
    expect(hilly.fitness).toBeGreaterThan(raw.fitness);
  });

  it("leaves flat runs, runs without altitude and treadmill runs as they were", () => {
    expect(gapRatio(loop(0))).toBeCloseTo(1, 9);
    expect(gapRatio(loop(0.05, false))).toBeNull();
    const raw = activityLoad(run, thr);
    expect(activityLoad({ ...run, gapRatio: gapRatio(loop(0)) }, thr).load).toBe(raw.load);
    expect(activityLoad({ ...run, gapRatio: null }, thr)).toEqual(raw);
    expect(activityLoad({ ...run, typeKey: "treadmill_running", gapRatio: 1.2 }, thr).method).toBe("hrTSS");
  });

  it("uses Garmin's own GAP where the stream has it, and ignores an implausible ratio", () => {
    const s = loop(0);
    expect(gapRatio({ ...s, gap: s.speed.map((v) => v! * 1.1) })).toBeCloseTo(1.1, 9);
    expect(activityLoad({ ...run, gapRatio: GAP_RATIO.max + 0.5 }, thr)).toEqual(activityLoad(run, thr));
  });
});

describe("yoga carries no load", () => {
  it("a yoga or pilates activity adds nothing to fitness or fatigue", () => {
    expect(sportOf("yoga")).toBe("mobility");
    expect(sportOf("pilates")).toBe("mobility");
    const l = activityLoad({ typeKey: "yoga", isRun: false, distanceM: 0, durationS: 3600, avgHr: 110 }, { paceSecPerKm: 270, hr: 170 } as never);
    expect([l.fitness, l.fatigue]).toEqual([0, 0]);
  });
  it("a planned yoga session has no load; a planned swim does", () => {
    const w = { type: "cross" as const, status: "planned" as const, distanceKm: null, durationMin: 45, steps: null };
    expect(plannedDayLoad({ ...w, sport: "yoga" }, null)).toEqual({ fitness: 0, fatigue: 0 });
    expect(plannedDayLoad({ ...w, sport: "swim" }, null).fatigue).toBeGreaterThan(0);
  });
});
