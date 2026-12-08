import { describe, expect, it } from "vitest";
import {
  BANDS, DOUBLE_RING, INNER_BULL, INNER_SINGLE, OUTER_BULL, OUTER_SINGLE, polar, SEGMENT_ORDER, TREBLE_RING, hitTest,
} from "./board";
import { dartLabel } from "./dart";

const at = (radius: number, deg: number) => { const p = polar(radius, deg); return hitTest(p.x, p.y); };

describe("board geometry", () => {
  it("has increasing radii and 20 distinct segments", () => {
    expect([INNER_BULL, OUTER_BULL, INNER_SINGLE, TREBLE_RING, OUTER_SINGLE, DOUBLE_RING]).toEqual([...[INNER_BULL, OUTER_BULL, INNER_SINGLE, TREBLE_RING, OUTER_SINGLE, DOUBLE_RING]].sort((a, b) => a - b));
    expect(new Set(SEGMENT_ORDER).size).toBe(20);
    expect(BANDS.map((b) => b[2])).toEqual([1, 3, 1, 2]);
  });

  it("hits the inner bull at the centre", () => {
    expect(hitTest(0, 0)).toEqual({ segment: 25, multiplier: 2, x: 0, y: 0 });
  });

  it("hits the outer bull between the bull rings", () => {
    expect(at((INNER_BULL + OUTER_BULL) / 2, 90)).toMatchObject({ segment: 25, multiplier: 1 });
  });

  it("finds every segment at single, treble and double radii", () => {
    SEGMENT_ORDER.forEach((n, i) => {
      const deg = i * 18;
      expect(at((OUTER_BULL + INNER_SINGLE) / 2, deg)).toMatchObject({ segment: n, multiplier: 1 });
      expect(at((INNER_SINGLE + TREBLE_RING) / 2, deg)).toMatchObject({ segment: n, multiplier: 3 });
      expect(at((TREBLE_RING + OUTER_SINGLE) / 2, deg)).toMatchObject({ segment: n, multiplier: 1 });
      expect(at((OUTER_SINGLE + DOUBLE_RING) / 2, deg)).toMatchObject({ segment: n, multiplier: 2 });
    });
  });

  it("puts 20 at the top and 3 at the bottom, 6 right and 11 left", () => {
    expect(dartLabel(hitTest(0, -0.58))).toBe("T20");
    expect(dartLabel(hitTest(0, 0.92))).toBe("D3");
    expect(dartLabel(hitTest(0.92, 0))).toBe("D6");
    expect(dartLabel(hitTest(-0.92, 0))).toBe("D11");
  });

  it("switches segment at the 9 degree boundaries", () => {
    expect(at(0.7, 8.9).segment).toBe(20);
    expect(at(0.7, 9.1).segment).toBe(1);
    expect(at(0.7, -8.9).segment).toBe(20);
    expect(at(0.7, -9.1).segment).toBe(5);
    expect(at(0.7, 351.1).segment).toBe(20);
  });

  it("switches ring at the radii", () => {
    expect(hitTest(0, -(INNER_BULL - 0.001))).toMatchObject({ segment: 25, multiplier: 2 });
    expect(hitTest(0, -(INNER_BULL + 0.001))).toMatchObject({ segment: 25, multiplier: 1 });
    expect(hitTest(0, -(OUTER_BULL + 0.001))).toMatchObject({ segment: 20, multiplier: 1 });
    expect(hitTest(0, -(INNER_SINGLE + 0.001))).toMatchObject({ segment: 20, multiplier: 3 });
    expect(hitTest(0, -(TREBLE_RING + 0.001))).toMatchObject({ segment: 20, multiplier: 1 });
    expect(hitTest(0, -(OUTER_SINGLE + 0.001))).toMatchObject({ segment: 20, multiplier: 2 });
    expect(hitTest(0, -(DOUBLE_RING - 0.001))).toMatchObject({ segment: 20, multiplier: 2 });
  });

  it("is a miss outside the double ring", () => {
    expect(hitTest(0, -1.001)).toEqual({ segment: 0, multiplier: 0, x: 0, y: -1.001 });
    expect(hitTest(1.5, 1.5)).toMatchObject({ segment: 0, multiplier: 0 });
  });

  it("rounds the position to 3 decimals", () => {
    expect(hitTest(0.123456, -0.654321)).toMatchObject({ x: 0.123, y: -0.654 });
  });
});
