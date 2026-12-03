import { describe, expect, it } from "vitest";
import { intervalLaps, judgedPace, lapPace, proposeThreshold, rangeCheck, sessionPoint, withGap } from "./threshold";
import type { Lap, Stream } from "./types";

/*
 * Threshold laps on grade-adjusted pace: a rep up a hill counts as work and is judged on what it was
 * worth on the flat; flat runs and streams without altitude keep their raw pace.
 */

// 4 × 4 min at about 5:10/km with 2 min jogs; the third rep (lap 5) runs up a 4 % hill at 5:55/km raw.
const spec: [number, number][] = [[1000, 420], [757, 240], [208, 120], [774, 240], [203, 120], [676, 240], [213, 120], [790, 240], [900, 330]];
const laps: Lap[] = [];
let at = 0;
spec.forEach(([distanceM, durationS], index) => { laps.push({ index, distanceM, durationS, avgHr: 165, startS: at }); at += durationS; });
const uphill = 5;

/** One sample per 5 s at each lap's own speed; altitude climbs `grade` during the uphill lap, else flat (null without altitude). */
function stream(grade: number, withAlt = true): Stream {
  const t: number[] = [], speed: number[] = [], alt: (number | null)[] = [];
  let h = 20;
  for (let s = 0; s <= at; s += 5) {
    const lap = laps.find((l) => s > l.startS! && s <= l.startS! + l.durationS) ?? laps[0];
    const v = lap.distanceM / lap.durationS;
    if (lap.index === uphill && s > lap.startS!) h += grade * v * 5;
    t.push(s); speed.push(v); alt.push(withAlt ? h : null);
  }
  return { t, hr: t.map(() => 165), speed, alt };
}

const ESTIMATE = 321; // 5:21/km: work is up to 10 % slower (5:53), in range up to +20 s (5:41)

describe("threshold laps on grade-adjusted pace", () => {
  it("counts an uphill rep as work and judges it in range, though its raw pace is too slow", () => {
    expect(lapPace(laps[uphill])).toBeGreaterThan(ESTIMATE * 1.1);
    expect(intervalLaps(laps, ESTIMATE).map((l) => l.index)).toEqual([1, 3, 7]);

    const hilly = withGap(laps, stream(0.04));
    expect(judgedPace(hilly[uphill])).toBeLessThan(lapPace(laps[uphill]) - 30);
    expect(intervalLaps(hilly, ESTIMATE).map((l) => l.index)).toEqual([1, 3, 5, 7]);
    expect(rangeCheck(judgedPace(hilly[uphill]), ESTIMATE)).toBe("in");

    const p = sessionPoint({ date: "2026-11-20", laps: hilly }, ESTIMATE)!;
    expect(p.intervals).toBe(4);
    expect(p.pace).toBeLessThan(p.rawPace);
    // The proposal is made on the grade-adjusted pace.
    expect(proposeThreshold([p, { ...p, date: "2026-11-24" }], null, "2026-11-25")?.paceSecPerKm).toBe(Math.round(p.pace));
  });

  it("leaves flat runs and runs without altitude on raw pace", () => {
    const flat = withGap(laps, stream(0));
    flat.forEach((l, i) => expect(l.gapM).toBeCloseTo(laps[i].distanceM, 6));
    expect(intervalLaps(flat, ESTIMATE).map((l) => l.index)).toEqual([1, 3, 7]);
    const p = sessionPoint({ date: "2026-11-20", laps: flat }, ESTIMATE)!;
    expect(p.pace).toBeCloseTo(p.rawPace, 6);

    const noAlt = withGap(laps, stream(0.04, false));
    expect(noAlt.every((l) => l.gapM == null)).toBe(true);
    expect(intervalLaps(noAlt, ESTIMATE).map((l) => l.index)).toEqual([1, 3, 7]);
    expect(withGap(laps, null).every((l) => l.gapM == null)).toBe(true);
  });
});
