import { describe, expect, it } from "vitest";
import { isDue, overCap } from "./periodstats";
import { engineWeekCap } from "./blockplan";
import { addDays } from "./dates";

/** Weeks of run km before a week, oldest first. */
const before = (...km: number[]) => km.map((k, i) => ({ weekStart: addDays("2026-01-05", 7 * i), km: k }));

describe("growth warning on Statistik", () => {
  it("flags a planned week past the engine's cap, with half a km of slack", () => {
    expect(overCap(45, 40)).toBe(40);
    expect(overCap(40.5, 40)).toBeNull();
    expect(overCap(40, null)).toBeNull();
    expect(overCap(null, 30)).toBeNull();
  });

  it("uses the engine's own cap: the low-volume step, re-entry and the marathon's build weeks", () => {
    // Low volume: +2.5 km beats +10 % (the old 10 % rule flagged 12.5 after 10).
    expect(engineWeekCap(before(10, 10, 10), false)).toBe(12.5);
    // Back toward a load already handled: +30 % on the growth base, up to the tolerance.
    expect(engineWeekCap(before(50, 50, 30, 30, 30), false)).toBe(39);
    // An A marathon's build week: +17.5 %, not the careful +10 %.
    expect(engineWeekCap(before(50, 50, 50), false)).toBeCloseTo(55);
    expect(engineWeekCap(before(50, 50, 50), true)).toBeCloseTo(58.75);
    // Nothing run or planned in the three weeks before: nothing to grow from.
    expect(engineWeekCap(before(40, 0, 0, 0), false)).toBeNull();
  });
});

describe("plan so far on Framsteg", () => {
  it("counts a session once its day has passed, or today once it is done", () => {
    expect(isDue("2026-12-14", "2026-12-15", false)).toBe(true);
    expect(isDue("2026-12-15", "2026-12-15", false)).toBe(false);
    expect(isDue("2026-12-15", "2026-12-15", true)).toBe(true);
    expect(isDue("2026-12-16", "2026-12-15", false)).toBe(false);
  });
});
