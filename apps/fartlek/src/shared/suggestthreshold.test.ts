import { describe, expect, it } from "vitest";
import { suggestThreshold } from "./matching";

describe("suggestThreshold", () => {
  it("offers a run named like a threshold session", () => {
    expect(suggestThreshold({ name: "Tröskel 3x8", thresholdFlag: false }, 0.3)).toBe(true);
    expect(suggestThreshold({ name: "Tröskel 3x8", thresholdFlag: false }, null)).toBe(true);
  });
  it("does not offer a calm run, a flagged run or one with another name", () => {
    expect(suggestThreshold({ name: "Tempo", thresholdFlag: false }, 0.85)).toBe(false);
    expect(suggestThreshold({ name: "Tröskel", thresholdFlag: true }, 0.2)).toBe(false);
    expect(suggestThreshold({ name: "Morgonlöpning", thresholdFlag: false }, 0.2)).toBe(false);
  });
});
