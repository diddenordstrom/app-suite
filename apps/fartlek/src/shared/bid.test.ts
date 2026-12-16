import { describe, expect, it } from "vitest";
import { bidRaceKey, bidSince } from "./bid";

const h = [{ date: "2026-11-01", seconds: 12000 }, { date: "2026-11-08", seconds: null }, { date: "2026-11-15", seconds: 11900 }, { date: "2026-12-13", seconds: 11700 }];

describe("bidSince", () => {
  it("starts at the first bid inside the window, skipping weeks with none", () => {
    expect(bidSince(h, "2026-11-05")).toEqual({ from: 11900, since: "2026-11-15" });
  });
  it("uses the earliest bid when the window reaches further back than the history", () => {
    expect(bidSince(h, "2025-01-01")).toEqual({ from: 12000, since: "2026-11-01" });
  });
  it("is null when the window holds only the latest point or no history", () => {
    expect(bidSince(h, "2026-12-01")).toBeNull();
    expect(bidSince([], "2026-12-01")).toBeNull();
  });
});

describe("bidRaceKey", () => {
  it("is null without a race", () => {
    expect(bidRaceKey(null)).toBeNull();
  });
  it("names the standard distance the race is, within half a kilometre", () => {
    expect(bidRaceKey(42.195)).toBe("marathon");
    expect(bidRaceKey(21.1)).toBe("half");
    expect(bidRaceKey(10)).toBe("10k");
  });
  it("makes any other distance an item of its own", () => {
    expect(bidRaceKey(30)).toBe("race");
    expect(bidRaceKey(15)).toBe("race");
  });
});
