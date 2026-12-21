import { describe, expect, it } from "vitest";
import { clock } from "./pacecalc";
import { RACE_DISTANCES, fromRace, hourKm, parseRaceTime, raceDistOf, timeAt } from "./fromrace";

describe("fromRace", () => {
  it("gives a threshold of about 4:34 /km and 13.1 km in an hour for 10 km in 45:00", () => {
    const r = fromRace(45 * 60, 10);
    expect(r.hourKm).toBeCloseTo(13.12, 1);
    expect(clock(r.thresholdPace)).toBe("4:34");
    expect(r.zones.map(clock)).toEqual(["5:52", "5:12", "4:49", "4:29"]);
  });
  it("is the race pace itself for a 60 minute race", () => {
    expect(hourKm(3600, 15)).toBeCloseTo(15, 9);
  });
  it("keeps the pace zones in order, slowest first", () => {
    for (const d of RACE_DISTANCES) {
      const z = fromRace(d.def, d.km).zones;
      expect([...z].sort((a, b) => b - a)).toEqual([...z]);
    }
  });
});

describe("timeAt", () => {
  it("is Riegel: 10 km in 45:00 gives a marathon in 3:27:01", () => {
    expect(clock(timeAt(45 * 60, 10, 42.195))).toBe("3:27:01");
  });
  it("is the same time over the same distance", () => {
    expect(timeAt(2700, 10, 10)).toBeCloseTo(2700, 9);
  });
});

describe("ranges and typed times", () => {
  it("has defaults inside each range and steps that divide it", () => {
    for (const d of RACE_DISTANCES) {
      expect(d.def).toBeGreaterThanOrEqual(d.min);
      expect(d.def).toBeLessThanOrEqual(d.max);
      expect((d.def - d.min) % d.step).toBe(0);
    }
  });
  it("finds the standard distance of a race", () => {
    expect(raceDistOf(21.1)).toBe("half");
    expect(raceDistOf(15)).toBeNull();
  });
  it("parses typed times", () => {
    expect(parseRaceTime("44:37")).toBe(44 * 60 + 37);
    expect(parseRaceTime("1:39:20")).toBe(5960);
    expect(parseRaceTime("45")).toBe(2700);
    expect(parseRaceTime("44:75")).toBeNull();
    expect(parseRaceTime("abc")).toBeNull();
  });
});
