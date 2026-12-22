import { describe, expect, it } from "vitest";
import { believableCp, groupSets, lengthRows, rideRpm, swimBandOf, swimSets, swolfOf } from "./sportpage";
import type { Lap, SwimDetail, SwimLength } from "./types";

const lap = (index: number, distanceM: number, durationS: number, o: Partial<Lap> = {}): Lap => ({ index, distanceM, durationS, avgHr: null, ...o });
/** Lengths from [seconds, stroke | null for a rest], each on the lap given. */
function pool(list: [number, SwimLength["stroke"] | null, number?][]): SwimDetail {
  let t = 0;
  const lengths = list.map(([d, stroke, l = 0]) => { const x: SwimLength = { startS: t, durationS: d, active: stroke != null, lap: l, stroke, strokes: stroke && stroke !== "drill" ? 10 : null }; t += d; return x; });
  return { poolM: 25, unit: "m", swimS: null, lengths };
}

describe("a swim's sets", () => {
  it("split at rests without a lap press, and leave the rest out of the pace", () => {
    const sets = swimSets([lap(0, 150, 240)], pool([[25, "freestyle"], [25, "freestyle"], [30, null], [26, "freestyle"], [26, "freestyle"], [20, null], [40, "drill"], [40, "drill"]]));
    expect(sets.map((s) => [s.metres, s.pace100, s.restS, s.drill])).toEqual([[50, 100, 30, false], [50, 104, 20, false], [50, 160, null, true]]);
    expect(groupSets(sets).map((g) => [g.sets.length, g.metres, g.pace100, g.restS])).toEqual([[2, 50, 102, 30], [1, 50, 160, null]]);
  });

  it("start anew when drills or a lap start without a rest, and name mixed strokes", () => {
    const sets = swimSets([lap(0, 50, 50), lap(1, 75, 100)], pool([[25, "freestyle", 0], [25, "backstroke", 0], [25, "freestyle", 1], [40, "drill", 1], [40, "drill", 1]]));
    expect(sets.map((s) => [s.metres, s.stroke])).toEqual([[50, "mixed"], [25, "freestyle"], [50, "drill"]]);
  });

  it("take a drill lap the watch saw no lengths in, and laps alone when there are no lengths", () => {
    const seen = swimSets([lap(0, 50, 50, { startS: 0 }), lap(1, 50, 80, { startS: 50, swimS: 80 })], pool([[25, "freestyle"], [25, "freestyle"]]));
    expect(seen.map((s) => [s.metres, s.drill, s.pace100])).toEqual([[50, false, 100], [50, true, 160]]);
    expect(swimSets([lap(0, 100, 120, { startS: 0 }), lap(1, 0, 30, { startS: 120 }), lap(2, 100, 110, { startS: 150 })], null).map((s) => [s.metres, s.restS, s.drill])).toEqual([[100, 30, false], [100, null, false]]);
  });

  it("are easy, at threshold or fast against CSS, and nothing without one", () => {
    const b = { easyFrom: 122, fastUnder: 112 };
    expect([122, 121, 112, 111].map((p) => swimBandOf(p, b))).toEqual(["easy", "threshold", "threshold", "fast"]);
    expect([swimBandOf(120, null), swimBandOf(null, b)]).toEqual([null, null]);
  });

  it("number the lengths, and count strokes only where the watch did", () => {
    const swim = pool([[25, "freestyle"], [20, null], [30, "freestyle"], [40, "drill"]]);
    expect(lengthRows(swim).map((l) => [l.n, l.pace100, l.rested, l.drill, l.strokes])).toEqual([[1, 100, false, false, 10], [2, 120, true, false, 10], [3, 160, false, true, null]]);
    expect(swolfOf(swim)).toEqual({ strokes: 10, swolf: 38 });
    expect([swolfOf(pool([[40, "drill"]])), swolfOf(null), lengthRows({ ...swim, poolM: null })]).toEqual([null, null, []]);
  });
});

it("a ride's rpm leaves coasting out", () => {
  expect(rideRpm({ cad: [0, 90, null, 80] })).toBe(85);
  expect(rideRpm({ cad: [0, 0] })).toBeNull();
});

describe("critical power on the bike", () => {
  const cp = (wPrimeJ: number, ds = [180, 300, 720], r2: number | null = 0.99) => ({ wPrimeJ, r2, efforts: ds.map((durationS) => ({ durationS })) });
  it("shows only when the efforts can carry it", () => {
    expect([believableCp(cp(5000)), believableCp(cp(40000))]).toEqual([{ ok: true }, { ok: true }]);
    expect([null, cp(20000, [180, 300]), cp(20000, [480, 600, 720])].map(believableCp)).toEqual(Array(3).fill({ ok: false, reason: "few" }));
    expect(believableCp(cp(800))).toEqual({ ok: false, reason: "flat" });
    expect([cp(41000), cp(20000, [180, 300, 720], 0.9)].map(believableCp)).toEqual(Array(2).fill({ ok: false, reason: "steep" }));
  });
});
