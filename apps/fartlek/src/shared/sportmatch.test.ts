import { describe, expect, it } from "vitest";
import { matchSteps, stepSummary, verdictOf, type StepMatch } from "./stepmatch";
import { parseSteps, type StepRefs } from "./steps";
import { suggestFromStream } from "./streamsteps";
import type { Lap, LapTrigger, Stream, SwimDetail, SwimLength } from "./types";

const BIKE: StepRefs = { sport: "bike", thresholdPace: null, thresholdHr: 162, zones: [130, 144, 154, 165], easyPace: null, ftp: 245 };
const SWIM: StepRefs = { sport: "swim", thresholdPace: null, thresholdHr: null, zones: null, easyPace: null, css: 114 };
const ride = parseSteps("15 min lugnt, 3x12 min @95-100% / 5 min lugnt, 14 min lugnt", "metric", "bike").steps!;
const pool = parseSteps("400 m lugnt, 4x100 m @css / 20 s vila, 200 m lugnt", "metric", "swim").steps!;
const status = (m: StepMatch) => m.steps.map((s) => `${s.flat.role}${s.flat.rep ?? ""}:${s.status}${s.delta ? `${s.delta > 0 ? "+" : ""}${s.delta}` : ""}`);

/** [minutes, watts, heart rate, trigger, metres] */
function rideLaps(rows: [number, number | null, number | null, LapTrigger?, number?][]): Lap[] {
  let t = 0;
  return rows.map(([min, avgPower, avgHr, trigger = "manual", distanceM = 0], index) => {
    const l: Lap = { index, distanceM, durationS: min * 60, avgHr, startS: t, trigger, cadence: 88, ...(avgPower != null ? { avgPower } : {}) };
    t += min * 60;
    return l;
  });
}
const DONE: Parameters<typeof rideLaps>[0] = [[15, 150, 125], [12, 238, 158], [5, 120, 140], [12, 228, 160], [5, 118, 142], [12, 270, 168], [14, 190, 145]];

describe("a ride against its steps", () => {
  it("is judged on the laps' watts, also on a trainer without distance", () => {
    const m = matchSteps(ride, rideLaps(DONE), null, BIKE) as StepMatch;
    expect(status(m)).toEqual(["warmup:in", "work1:in", "recovery1:unjudged", "work2:near-5", "recovery2:unjudged", "work3:off+25", "cooldown:near+6"]);
    expect(m.steps[1]).toMatchObject({ watts: 238, pace: null, hr: 158, cadence: 88, judge: "power" });
    expect(stepSummary(m)).toEqual({ workIn: 1, workTotal: 3, workJudged: 3 });
    expect(verdictOf(m)).toBe("hard");
    expect(verdictOf(matchSteps(ride, rideLaps(DONE.map((l, i) => (i === 5 ? [12, 180, 150] : l))), null, BIKE) as StepMatch)).toBe("easy");
  });

  it("takes the stream's watts when the laps have none, and heart rate without an FTP", () => {
    const laps = rideLaps(DONE.map(([min, , hr]) => [min, null, hr]));
    const t = Array.from({ length: 900 }, (_, i) => i * 5), at = (s: number) => laps.findLast((l) => l.startS! <= s)!.index;
    const stream: Stream = { t, hr: t.map(() => null), speed: t.map(() => null), alt: t.map(() => null), power: t.map((s) => DONE[at(s)][1]) };
    expect((matchSteps(ride, laps, stream, BIKE) as StepMatch).steps.map((s) => s.watts)).toEqual(DONE.map((d) => d[1]));
    const hr = matchSteps(ride, laps, null, { ...BIKE, ftp: null }) as StepMatch;
    expect(status(hr).slice(1, 6)).toEqual(["work1:in", "recovery1:unjudged", "work2:in", "recovery2:unjudged", "work3:near+3"]);
    const none = matchSteps(ride, rideLaps(DONE.map(([min]) => [min, null, null])), null, { ...BIKE, ftp: null, zones: null }) as StepMatch;
    expect(none.steps.every((s) => s.status === "unjudged" && s.watts === null)).toBe(true);
    expect(none.workTotal).toBe(0);
  });

  it("merges auto-laps whatever the hills do to the speed, and never reads steps out of the pace", () => {
    const hilly = rideLaps([[8, 150, 125, "distance", 5000], [7, 150, 128, "manual", 2500], ...DONE.slice(1)]);
    const m = matchSteps(ride, hilly, null, BIKE) as StepMatch;
    expect(m.steps[0]).toMatchObject({ laps: [1, 2], durationS: 900, watts: 150 });
    expect(m.autoMerged).toBe(1);
    const one = rideLaps([[75, 180, 140, "end"]]);
    expect(matchSteps(ride, one, null, BIKE)).toEqual({ ok: false, reason: "noManualLaps" });
    expect(suggestFromStream(ride, one, null, null, BIKE)).toBeNull();
    expect(matchSteps(ride, [], null, BIKE)).toEqual({ ok: false, reason: "noLaps" });
  });
});

it("a ride whose speed looks like steps gets none suggested, where a run would", () => {
  const secs = [600, 300, 120, 300, 120, 300, 300], ends = secs.map((_, i) => secs.slice(0, i + 1).reduce((a, b) => a + b, 0));
  const t = Array.from({ length: 2040 }, (_, i) => i), speed = t.map((s) => (ends.findIndex((e) => s < e) % 2 ? 4.2 : 2.8));
  const stream: Stream = { t, hr: t.map(() => 140), speed, alt: t.map(() => 10) };
  const laps: Lap[] = [{ index: 0, distanceM: speed.reduce((a, b) => a + b, 0), durationS: 2040, avgHr: 140, startS: 0, trigger: "end" }];
  const run = parseSteps("10 min lugnt, 3x5 min @tröskel / 2 min jogg, 5 min lugnt", "metric").steps!;
  expect(suggestFromStream(run, laps, stream, null, { thresholdPace: 238, thresholdHr: null, zones: null, easyPace: 357 })?.splits).toHaveLength(6);
  const same = parseSteps("10 min lugnt, 3x5 min @ftp / 2 min lugnt, 5 min lugnt", "metric", "bike").steps!;
  expect(suggestFromStream(same, laps, stream, null, { ...BIKE, easyPace: 357 })).toBeNull();
});

/** Laps and lengths of a pool swim from [metres (0 = rest), seconds], a lap each unless `oneLap`. */
function swum(rows: [number, number][], o: { oneLap?: boolean } = {}): { laps: Lap[]; swim: SwimDetail } {
  const lengths: SwimLength[] = [], laps: Lap[] = [];
  let t = 0;
  rows.forEach(([m, s], i) => {
    const n = Math.max(1, m / 25);
    laps.push({ index: i, distanceM: m, durationS: s, avgHr: 135, startS: t, trigger: "manual", swimS: m ? s : 0, activeLengths: m / 25 });
    for (let k = 0; k < n; k++) lengths.push({ startS: t + (k * s) / n, durationS: s / n, active: m > 0, lap: o.oneLap ? 0 : i, stroke: null, strokes: null });
    t += s;
  });
  const swimS = rows.reduce((a, [m, s]) => a + (m ? s : 0), 0), metres = rows.reduce((a, [m]) => a + m, 0);
  return { laps: o.oneLap ? [{ index: 0, distanceM: metres, durationS: t, avgHr: 135, startS: 0, trigger: "end", swimS, activeLengths: metres / 25 }] : laps, swim: { poolM: 25, unit: "m", swimS, lengths } };
}
const SWUM: [number, number][] = [[400, 508], [0, 40], [100, 113], [0, 20], [100, 115], [0, 21], [100, 119], [0, 22], [100, 105], [0, 60], [200, 230]];
const AS_SWUM = ["warmup:in", "work1:in", "recovery1:unjudged", "work2:in", "recovery2:unjudged", "work3:near+3", "recovery3:unjudged", "work4:off-7", "cooldown:off-7"];

describe("a swim against its steps", () => {
  it("is judged on the pace of the time swum, whatever rests the wall adds", () => {
    const { laps, swim } = swum(SWUM);
    const m = matchSteps(pool, laps, null, SWIM, [], swim) as StepMatch;
    expect(status(m)).toEqual(AS_SWUM);
    expect(m.steps[1]).toMatchObject({ pace100: 113, durationS: 113, distanceM: 100, pace: null, laps: [3], hr: 135 });
    expect(m.steps[2]).toMatchObject({ durationS: 20, distanceM: 0 });
    expect(stepSummary(m)).toEqual({ workIn: 2, workTotal: 4, workJudged: 4 });
    expect(verdictOf(m)).toBe("hard");
  });

  it("reads the same from the laps alone, and from the lengths of a swim without a lap press", () => {
    const pressed = swum(SWUM), whole = swum(SWUM, { oneLap: true });
    expect(status(matchSteps(pool, pressed.laps, null, SWIM) as StepMatch)).toEqual(AS_SWUM);
    expect(status(matchSteps(pool, whole.laps, null, SWIM, [], whole.swim) as StepMatch)).toEqual(AS_SWUM);
  });

  it("puts a warm-up with a stop in it together, and cuts reps swum without one at the wall", () => {
    const stop = swum([[200, 254], [0, 15], [200, 254], [0, 40], ...SWUM.slice(2)]);
    expect((matchSteps(pool, stop.laps, null, SWIM, [], stop.swim) as StepMatch).steps[0]).toMatchObject({ distanceM: 400, durationS: 508, laps: [1, 3] });
    const straight = swum([[400, 508], [0, 40], [400, 456], [0, 60], [200, 250]]);
    const m = matchSteps(pool, straight.laps, null, SWIM, [], straight.swim) as StepMatch;
    expect(m.steps.filter((s) => s.flat.role === "work").map((s) => [s.distanceM, s.pace100])).toEqual([[100, 114], [100, 114], [100, 114], [100, 114]]);
  });

  it("keeps a short warm-up from taking the first rep", () => {
    const short = swum([[300, 381], ...SWUM.slice(1)]);
    expect((matchSteps(pool, short.laps, null, SWIM, [], short.swim) as StepMatch).steps.slice(0, 2).map((s) => s.distanceM)).toEqual([300, 100]);
  });

  it("counts reps that were never swum as missing", () => {
    const { laps, swim } = swum(SWUM.slice(0, 5));
    const m = matchSteps(pool, laps, null, SWIM, [], swim) as StepMatch;
    expect(m.steps.filter((s) => s.status === "missing")).toHaveLength(3);
    expect(verdictOf(m)).toBe("short");
  });

  it("says nothing when the watch gave too little", () => {
    expect(matchSteps(pool, [], null, SWIM)).toEqual({ ok: false, reason: "noLaps" });
    const { laps } = swum(SWUM, { oneLap: true });
    expect(matchSteps(pool, laps, null, SWIM, [], null)).toEqual({ ok: false, reason: "noManualLaps" });
    expect(matchSteps(pool, laps, null, SWIM, [], { poolM: null, unit: null, swimS: null, lengths: [] })).toEqual({ ok: false, reason: "noManualLaps" });
    // Without a CSS the paces stand there, unjudged.
    const { laps: l, swim } = swum(SWUM);
    const m = matchSteps(pool, l, null, { ...SWIM, css: null }, [], swim) as StepMatch;
    expect(m.steps[1]).toMatchObject({ pace100: 113, status: "unjudged", judge: null });
  });
});

it("a swim cut short leaves the last reps unswum, not the cool-down cut up into them", () => {
  const steps = parseSteps("400 m lugnt, 8x100 m @css / 20 s vila, 200 m lugnt", "metric", "swim").steps!;
  const reps = (n: number) => Array.from({ length: n }, (): [number, number][] => [[100, 114], [0, 20]]).flat();
  for (const n of [5, 6, 7]) {
    const { laps, swim } = swum([[400, 508], [0, 40], ...reps(n), [200, 254]]);
    const m = matchSteps(steps, laps, null, SWIM, [], swim) as StepMatch;
    expect(m.steps.filter((x) => x.flat.role === "work").map((x) => x.status)).toEqual([...Array(n).fill("in"), ...Array(8 - n).fill("missing")]);
    expect(m.steps.at(-1)).toMatchObject({ distanceM: 200 });
    expect(verdictOf(m)).not.toBe("easy");
  }
});
