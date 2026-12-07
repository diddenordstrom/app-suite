import { describe, expect, it } from "vitest";
import { dartLabel, dartScore, isDouble, isTreble, isValidDart, MISS, parseDart } from "./dart";

describe("dart", () => {
  it("scores segments", () => {
    expect(dartScore(parseDart("T20"))).toBe(60);
    expect(dartScore(parseDart("D16"))).toBe(32);
    expect(dartScore(parseDart("7"))).toBe(7);
    expect(dartScore(parseDart("25"))).toBe(25);
    expect(dartScore(parseDart("Bull"))).toBe(50);
    expect(dartScore(MISS)).toBe(0);
  });

  it("labels darts", () => {
    expect(dartLabel({ segment: 20, multiplier: 3 })).toBe("T20");
    expect(dartLabel({ segment: 16, multiplier: 2 })).toBe("D16");
    expect(dartLabel({ segment: 20, multiplier: 1 })).toBe("20");
    expect(dartLabel({ segment: 25, multiplier: 1 })).toBe("25");
    expect(dartLabel({ segment: 25, multiplier: 2 })).toBe("Bull");
    expect(dartLabel(MISS)).toBe("Miss");
  });

  it("parseDart is the inverse of dartLabel", () => {
    for (const l of ["T20", "T1", "D16", "D1", "20", "1", "25", "Bull", "Miss"]) {
      expect(dartLabel(parseDart(l))).toBe(l);
    }
    expect(() => parseDart("T25")).toThrow();
    expect(() => parseDart("21")).toThrow();
    expect(() => parseDart("foo")).toThrow();
  });

  it("detects doubles and trebles incl. bull", () => {
    expect(isDouble(parseDart("D20"))).toBe(true);
    expect(isDouble(parseDart("Bull"))).toBe(true);
    expect(isDouble(parseDart("25"))).toBe(false);
    expect(isDouble(parseDart("T20"))).toBe(false);
    expect(isDouble(MISS)).toBe(false);
    expect(isTreble(parseDart("T19"))).toBe(true);
    expect(isTreble(parseDart("19"))).toBe(false);
    expect(isTreble(parseDart("Bull"))).toBe(false);
  });

  it("validates darts", () => {
    expect(isValidDart(MISS)).toBe(true);
    expect(isValidDart({ segment: 25, multiplier: 3 })).toBe(false);
    expect(isValidDart({ segment: 25, multiplier: 0 })).toBe(false);
    expect(isValidDart({ segment: 0, multiplier: 1 })).toBe(false);
    expect(isValidDart({ segment: 21, multiplier: 1 })).toBe(false);
    expect(isValidDart({ segment: 20, multiplier: 0 })).toBe(false);
    expect(isValidDart({ segment: 20, multiplier: 3, x: 0.1, y: 0.2 })).toBe(true);
  });
});
