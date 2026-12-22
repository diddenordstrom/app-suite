import { describe, expect, it } from "vitest";
import { reserveThrough, runReserve } from "./reserve";
import { bestHrCurve, extractHrEfforts, hrCheck } from "./hrcurve";
import type { Stream } from "./types";

/** One sample a second: [seconds, value] pieces. */
const flat = (...parts: [number, number][]) => parts.flatMap(([s, v]) => Array<number>(s).fill(v));
const stream = (speed: number[], hr: (number | null)[] = speed.map(() => 150), over: Partial<Stream> = {}): Stream => ({ t: speed.map((_, i) => i), hr, speed, alt: speed.map(() => null), ...over });
const CS = { critical: 4, full: 200 };

describe("the reserve above critical speed", () => {
  it("is spent one for one above, and lasts exactly as the model says", () => {
    // 5 m/s is 1 m/s over: 200 m of D′ last 200 s.
    const v = flat([101, 5]);
    expect(reserveThrough(v.map((_, i) => i), v, CS)).toMatchObject({ low: { pct: 50, t: 100 }, overdrawn: false });
    const all = flat([201, 5]);
    expect(reserveThrough(all.map((_, i) => i), all, CS)!.low.pct).toBe(0);
    const more = flat([251, 5]);
    expect(reserveThrough(more.map((_, i) => i), more, CS)).toMatchObject({ low: { pct: 0 }, overdrawn: true });
  });

  it("comes back below it, faster the slower one goes, and never past full", () => {
    const after = (rest: number, secs = 60) => { const v = flat([101, 5], [secs, rest]); return reserveThrough(v.map((_, i) => i), v, CS)!.pct.at(-1)!; };
    expect(after(3)).toBeGreaterThan(50);
    expect(after(1)).toBeGreaterThan(after(3));
    expect(after(1, 5000)).toBeLessThanOrEqual(100);
  });

  it("a pause in the recording counts as standing still, and missing samples are skipped", () => {
    expect(reserveThrough([0, 5, 10, 130], [6, 6, 6, 6], { critical: 4, full: 40 })!.pct).toEqual([100, 75, 50, 100]);
    expect(reserveThrough([0, 5, 10], [6, null, 6], { critical: 4, full: 40 })!.pct).toEqual([100, 75, 75]);
  });

  it("shorter rests take each rep further down", () => {
    const low = (rest: number) => runReserve(stream(flat(...Array.from({ length: 5 }, (): [number, number][] => [[60, 5.5], [rest, 2]]).flat())), { kind: "speed", ...CS })!.low.pct;
    expect(low(60)).toBeLessThan(low(150));
  });

  it("shows nothing for an easy run, and reads hills as harder than their pace", () => {
    const limit = { kind: "speed" as const, ...CS };
    expect(runReserve(stream(flat([1800, 3])), limit)).toBeNull();
    // 3.6 m/s is under critical speed on the flat, but not up a 10 % hill.
    const v = flat([120, 3.6]);
    expect(runReserve(stream(v), limit)).toBeNull();
    expect(runReserve(stream(v, undefined, { alt: v.map((_, i) => i * 0.36) }), limit)!.low.pct).toBeLessThan(80);
  });

  it("reads power when asked to, and only from a run that has it", () => {
    const limit = { kind: "power" as const, critical: 300, full: 12000 };
    const v = flat([61, 4]);
    expect(runReserve(stream(v), limit)).toBeNull();
    expect(runReserve(stream(v, undefined, { power: v.map(() => 400) }), limit)!.low.pct).toBe(50);
  });
});

describe("the heart-rate curve", () => {
  const hr = [...Array<number>(600).fill(140), ...Array<number>(120).fill(180), ...Array<number>(600).fill(150)];
  it("finds the highest average per duration and where it starts", () => {
    const e = extractHrEfforts(stream(hr.map(() => 3), hr), [60, 120, 300, 3600]);
    expect(e.map((x) => [x.durationS, x.bpm])).toEqual([[60, 180], [120, 180], [300, 162]]);
    expect(e[1].startS).toBe(600);
  });
  it("leaves out sensor faults and time without a heart rate", () => {
    const bad = hr.map((v, i) => (i < 60 ? 240 : i < 120 ? null : v));
    expect(extractHrEfforts(stream(hr.map(() => 3), bad), [60])[0].bpm).toBe(180);
    expect(extractHrEfforts(stream(hr.map(() => 3), hr.map(() => null)))).toEqual([]);
  });
  it("keeps the best per duration in the window, and speaks up only when a setting is lower than what was held", () => {
    const e = (date: string, durationS: number, bpm: number) => ({ activityId: date, date, durationS, bpm, startS: 0 });
    const all = [e("2026-01-01", 60, 190), e("2026-12-01", 60, 182), e("2026-12-02", 60, 185), e("2026-12-02", 3600, 176)];
    const recent = bestHrCurve(all, "2026-11-01", "2026-12-22");
    expect(recent.map((x) => x.bpm)).toEqual([185, 176]);
    expect(hrCheck(recent, 176, 190)).toBeNull();
    expect(hrCheck(recent, 170, 190)).toEqual({ kind: "threshold", durationS: 3600, bpm: 176, setting: 170 });
    expect(hrCheck(recent, 170, 180)).toMatchObject({ kind: "max", bpm: 185 });
    expect(hrCheck(recent, null, null)).toBeNull();
    // Over threshold for 20 min is what a hard 5 km looks like, not a wrong setting.
    expect(hrCheck([e("2026-12-02", 1200, 182)], 170, null)).toBeNull();
  });
});
