import { describe, expect, it } from "vitest";
import { paceZoneOf, paceZoneSecs, paceZonesFromThreshold, paceZonesIn } from "./pacezones";
import type { Stream } from "./types";

const stream = (speeds: (number | null)[], gap?: (number | null)[]): Stream => ({
  t: speeds.map((_, i) => i * 5), hr: speeds.map(() => null), speed: speeds, alt: speeds.map(() => null), ...(gap ? { gap } : {}),
});

describe("pace zones", () => {
  it("puts the threshold pace in zone 4: 78/88/95/102 % of threshold speed", () => {
    const b = paceZonesFromThreshold(240);
    expect(b).toEqual([308, 273, 253, 235]);
    expect(paceZoneOf(240, b)).toBe(3);
  });
  it("puts a pace on a bound in the slower zone", () => {
    const b = paceZonesFromThreshold(240);
    expect(paceZoneOf(308, b)).toBe(0);
    expect(paceZoneOf(307, b)).toBe(1);
    expect(paceZoneOf(200, b)).toBe(4);
  });
  it("uses own bounds before the threshold, and nothing without either", () => {
    expect(paceZonesIn([300, 270, 250, 230], 240)).toEqual({ bounds: [300, 270, 250, 230], auto: false });
    expect(paceZonesIn(null, 240)?.auto).toBe(true);
    expect(paceZonesIn(null, null)).toBeNull();
  });
  it("counts seconds per zone and skips standing still", () => {
    const b = paceZonesFromThreshold(240);
    // 5 m/s = 200 s/km (zone 5), 4.17 m/s = 240 s/km (zone 4), 3 m/s = 333 s/km (zone 1), 0.2 m/s and null count in none.
    const z = paceZoneSecs(stream([5, 5, 4.17, 3, 0.2, null]), b);
    expect(z).toEqual([5, 0, 0, 5, 10]);
  });
  it("judges on grade-adjusted speed when most samples have it, else raw", () => {
    const b = paceZonesFromThreshold(240);
    const raw = [3, 3, 3, 3]; // zone 1 on raw pace
    expect(paceZoneSecs(stream(raw, [5, 5, 5, 5]), b)[4]).toBe(20);
    expect(paceZoneSecs(stream(raw, [5, null, null, null]), b)[0]).toBe(20);
  });
});
