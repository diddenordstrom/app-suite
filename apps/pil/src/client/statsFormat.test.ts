import { describe, expect, it } from "vitest";
import { chartScale, daysAgo, fmtDelta, fmtNum, headline, nearestIndex, ownScore, pointX, pointY, recentFinished, scoreLine, shortDate } from "./statsFormat";

describe("number formatting", () => {
  it("uses the locale's decimal separator", () => {
    expect(fmtNum(47.26, 1, "sv-SE")).toBe("47,3");
    expect(fmtNum(2.5, 2, "en-GB")).toBe("2.50");
  });
  it("signs deltas with a real minus and ±0 for nothing", () => {
    expect(fmtDelta(3.24, 1, "sv-SE")).toBe("+3,2");
    expect(fmtDelta(-0.4, 1, "sv-SE")).toBe("−0,4");
    expect(fmtDelta(0.01, 1, "sv-SE")).toBe("±0,0");
  });
});

describe("chartScale", () => {
  it("covers the values on step multiples", () => {
    const s = chartScale([43.2, 58.9, 51], 10);
    expect(s.lo).toBe(40);
    expect(s.hi).toBe(60);
    expect(s.ticks).toEqual([40, 50, 60]);
  });
  it("widens the step for tall ranges and respects the floor", () => {
    const s = chartScale([5, 95], 10, 20);
    expect(s.lo).toBe(20);
    expect(s.ticks.length).toBeLessThanOrEqual(6);
    expect(s.hi).toBeGreaterThanOrEqual(95);
  });
  it("gives a flat series some height", () => {
    const s = chartScale([50, 50], 10);
    expect(s.hi).toBeGreaterThan(s.lo);
  });
  it("copes with no values", () => {
    expect(chartScale([], 10).ticks.length).toBeGreaterThan(1);
  });
});

describe("point mapping", () => {
  it("spreads points evenly and centres a lone one", () => {
    expect([0, 1, 2].map((i) => pointX(i, 3, 10, 30))).toEqual([10, 20, 30]);
    expect(pointX(0, 1, 10, 30)).toBe(20);
  });
  it("puts higher values higher up and clamps", () => {
    expect(pointY(60, 40, 60, 10, 110)).toBe(10);
    expect(pointY(40, 40, 60, 10, 110)).toBe(110);
    expect(pointY(100, 40, 60, 10, 110)).toBe(10);
  });
  it("finds the nearest x", () => {
    expect(nearestIndex([10, 20, 30], 26)).toBe(2);
    expect(nearestIndex([], 5)).toBe(-1);
  });
});

describe("dates", () => {
  const now = new Date(2026, 11, 7, 20).getTime();
  it("counts calendar days", () => {
    expect(daysAgo(new Date(2026, 11, 7, 1).getTime(), now)).toBe(0);
    expect(daysAgo(new Date(2026, 11, 6, 23).getTime(), now)).toBe(1);
  });
  it("shortens dates without dots and adds the year for other years", () => {
    expect(shortDate(new Date(2026, 11, 2).getTime(), now, "sv-SE")).toBe("2 dec");
    expect(shortDate(new Date(2025, 10, 30).getTime(), now, "sv-SE")).toBe("30 nov 2025");
  });
});

describe("match summary", () => {
  it("scores the winner first", () => {
    expect(scoreLine([1, 3], 1)).toBe("3–1");
    expect(scoreLine([2, 1, 0], 0)).toBe("2–1");
    expect(scoreLine([1, 0, 0], 0)).toBe("1–0");
    expect(scoreLine([1, 1], null)).toBe("1–1");
  });
  it("names the winner", () => {
    expect(headline(["Alex", "Sam"], 1)).toEqual({ key: "stats.beat", params: { winner: "Sam", loser: "Alex" } });
    expect(headline(["Alex", "Sam", "Kim"], 2)).toEqual({ key: "stats.won", params: { winner: "Kim" } });
    expect(headline(["Alex", "Sam"], null)).toEqual({ key: "stats.noWinner", params: { names: "Alex · Sam" } });
  });
  it("lists the latest finished matches", () => {
    const ms = [
      { finishedAt: 5, startedAt: 1 },
      { finishedAt: null, startedAt: 9 },
      { finishedAt: 8, startedAt: 2 },
      { finishedAt: 7, startedAt: 3 },
    ];
    expect(recentFinished(ms, 2).map((m) => m.startedAt)).toEqual([3, 2]);
  });
});

describe("ownScore", () => {
  it("reads from the player's side", () => {
    expect(ownScore([1, 2], 0)).toBe("1–2");
    expect(ownScore([1, 2], 1)).toBe("2–1");
    expect(ownScore([0, 1, 0], 2)).toBe("0–1");
  });
});
