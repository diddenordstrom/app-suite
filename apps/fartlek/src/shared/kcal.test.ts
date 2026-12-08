import { describe, expect, it } from "vitest";
import { runKcal, weightOn } from "./kcal";

const ws = [{ date: "2026-01-01", kg: 82 }, { date: "2026-06-01", kg: 77 }, { date: "2026-10-01", kg: 73 }];

describe("runKcal", () => {
  it("is about one kcal per kg per km", () => {
    expect(runKcal(10000, 75)).toBe(750);
    expect(runKcal(21097, 73)).toBe(1540);
    expect(runKcal(0, 75)).toBe(0);
  });
});

describe("weightOn", () => {
  it("takes the newest weigh-in on or before the date", () => {
    expect(weightOn(ws, "2026-06-01")).toBe(77);
    expect(weightOn(ws, "2026-09-30")).toBe(77);
    expect(weightOn(ws, "2026-12-07")).toBe(73);
  });
  it("falls back to the first weigh-in for earlier dates", () => {
    expect(weightOn(ws, "2025-05-05")).toBe(82);
  });
  it("is null without any weigh-in", () => {
    expect(weightOn([], "2026-01-01")).toBeNull();
  });
});
