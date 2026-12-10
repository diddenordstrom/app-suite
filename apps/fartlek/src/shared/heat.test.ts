import { describe, expect, it } from "vitest";
import { HEAT, heatCostAt, heatView, type HeatInput } from "./heat";

const run = (i: number, tempC: number, hr: number, pace = 360, km = 8): HeatInput =>
  ({ id: `r${i}`, date: `2026-0${1 + Math.floor(i / 10)}-${String(10 + (i % 10)).padStart(2, "0")}`, tempC, dewC: null, hr, paceSecPerKm: pace, km });

describe("heat on easy runs", () => {
  it("reads each run against the cool runs' beats per km", () => {
    const v = heatView([run(0, 5, 140), run(1, 8, 140), run(2, 12, 140), run(3, 25, 154)])!;
    expect(v.baselineFrom).toBe("cool");
    expect(v.baseline).toBe(840); // 140 bpm × 6 min/km
    expect(v.points.find((p) => p.id === "r3")!.costPct).toBe(10);
  });

  it("falls back to every run when there are too few cool ones", () => {
    const v = heatView([run(0, 20, 140), run(1, 22, 150)])!;
    expect(v.baselineFrom).toBe("all");
    expect(v.fit).toBeNull();
  });

  it("draws a line through the warmer runs once they spread over enough degrees", () => {
    // 1 % per degree from 10 °C: hr = 140 × (1 + (t − 10) / 100).
    const temps = [3, 5, 8, 10, 13, 16, 19, 22, 25];
    const v = heatView(temps.map((t, i) => run(i, t, t < 10 ? 140 : 140 * (1 + (t - 10) / 100))))!;
    expect(v.fit).not.toBeNull();
    expect(v.fit!.n).toBe(6);
    expect(v.fit!.b).toBeCloseTo(1, 1);
    expect(heatCostAt(v.fit!, 25)).toBeCloseTo(15, 0);
  });

  it("compares the first and last warm runs for acclimatisation", () => {
    const warm = [12, 11, 10, 6, 5, 4].map((c, i) => run(i, 24, 140 * (1 + c / 100)));
    const v = heatView([run(20, 5, 140), run(21, 6, 140), run(22, 7, 140), ...warm])!;
    expect(v.warm.points).toHaveLength(6);
    expect(v.warm.first).toBeCloseTo(11, 1);
    expect(v.warm.last).toBeCloseTo(5, 1);
  });

  it("leaves out short runs", () => {
    expect(heatView([run(0, 20, 140, 360, HEAT.minKm - 1)])).toBeNull();
  });
});
