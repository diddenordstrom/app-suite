import { describe, expect, it } from "vitest";
import { classifyDistribution, distributionOf, polarizationIndex, threeZones } from "./distribution";

describe("threeZones", () => {
  it("adds Z1+Z2 as easy, Z3 as mid and Z4+Z5 as hard, as shares", () => {
    const s = threeZones([30, 50, 10, 6, 4])!;
    expect(s.easy).toBeCloseTo(0.8, 10);
    expect(s.mid).toBeCloseTo(0.1, 10);
    expect(s.hard).toBeCloseTo(0.1, 10);
    expect(s.total).toBe(100);
  });
  it("takes any unit and has nothing without time", () => {
    expect(threeZones([0, 0, 0, 0, 0])).toBeNull();
    expect(threeZones([3, 5, 1, 0.6, 0.4])!.easy).toBeCloseTo(0.8, 10);
  });
});

describe("polarizationIndex", () => {
  it("is log10(easy ÷ mid × hard × 100)", () => {
    // 0.8 / 0.05 × 0.15 × 100 = 240
    expect(polarizationIndex({ easy: 0.8, mid: 0.05, hard: 0.15 })).toBeCloseTo(Math.log10(240), 10);
  });
  it("is undefined when mid or hard is 0", () => {
    expect(polarizationIndex({ easy: 0.9, mid: 0, hard: 0.1 })).toBeNull();
    expect(polarizationIndex({ easy: 0.9, mid: 0.1, hard: 0 })).toBeNull();
  });
});

describe("classifyDistribution", () => {
  it("easy > mid > hard is pyramidal", () => expect(classifyDistribution({ easy: 0.7, mid: 0.2, hard: 0.1 })).toBe("pyramidal"));
  it("easy > hard > mid with an index over 2,0 is polarized", () => {
    expect(classifyDistribution({ easy: 0.8, mid: 0.05, hard: 0.15 })).toBe("polarized");
  });
  it("hard > mid with an index of 2,0 or less is not polarized", () => {
    // 0.5 / 0.2 × 0.3 × 100 = 75, PI 1.88
    expect(classifyDistribution({ easy: 0.5, mid: 0.2, hard: 0.3 })).toBe("mixed");
  });
  it("mid biggest is mostly threshold", () => expect(classifyDistribution({ easy: 0.3, mid: 0.5, hard: 0.2 })).toBe("threshold"));
  it("anything else is mixed", () => {
    expect(classifyDistribution({ easy: 0.3, mid: 0.3, hard: 0.4 })).toBe("mixed");
    expect(classifyDistribution({ easy: 0.9, mid: 0, hard: 0.1 })).toBe("mixed");
  });
});

describe("distributionOf", () => {
  it("gives shares, index and kind from five durations", () => {
    const d = distributionOf([40, 40, 5, 10, 5])!;
    expect(d.kind).toBe("polarized");
    expect(d.pi).toBeGreaterThan(2);
    expect(d.easy + d.mid + d.hard).toBeCloseTo(1, 10);
  });
  it("names the kind without an index when mid or hard is 0", () => {
    const d = distributionOf([50, 50, 0, 0, 0])!;
    expect(d.pi).toBeNull();
    expect(d.kind).toBe("mixed");
  });
  it("is null without time", () => expect(distributionOf([0, 0, 0, 0, 0])).toBeNull());
});
