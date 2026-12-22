import { describe, expect, it } from "vitest";
import { roleOf, toggleDay, weekOrder, withRole, type WeekDays } from "./weekdays";

const order = weekOrder("monday");
// Runs Tue, Thu, Sat and a Sunday long run.
const week: WeekDays = { runDays: [0, 2, 4, 6], longRunDay: 0, qualityDay: null, gymDays: [], crossDays: [], gymMin: 45, doubles: "off" };

describe("withRole", () => {
  it("makes a run day a gym or cross-training day, never both a run and gym", () => {
    const v = withRole(withRole(week, 1, "gym", order)!, 4, "cross", order)!;
    expect(v).toEqual({ doubles: "off", gymMin: 45, runDays: [0, 2, 6], longRunDay: 0, qualityDay: null, gymDays: [1], crossDays: [{ day: 4, min: 45 }] });
    expect(roleOf(v, 4)).toBe("cross");
    expect(roleOf(v, 3)).toBe("rest");
  });

  it("keeps one long-run day: picking another makes the old one a run day", () => {
    const v = withRole(week, 6, "long", order)!;
    expect(v.longRunDay).toBe(6);
    expect(v.runDays).toEqual([0, 2, 4, 6]);
    expect(roleOf(v, 0)).toBe("run");
  });

  it("moves the long run to the last run day when its day gets another role, and refuses without a run day", () => {
    const v = withRole(week, 0, "gym", order)!;
    expect(v).toMatchObject({ longRunDay: 6, gymDays: [0], runDays: [2, 4, 6] });
    expect(withRole({ ...week, runDays: [0] }, 0, "rest", order)).toBeNull();
  });

  it("keeps the minutes of a cross-training day when another day changes", () => {
    const v = withRole({ ...week, runDays: [0, 2], crossDays: [{ day: 4, min: 90 }] }, 2, "gym", order)!;
    expect(v.crossDays).toEqual([{ day: 4, min: 90 }]);
  });
});

describe("toggleDay", () => {
  it("adds and removes a run day", () => {
    expect(toggleDay(week, 3, "run", order)!.runDays).toEqual([0, 2, 3, 4, 6]);
    expect(toggleDay(week, 2, "run", order)!.runDays).toEqual([0, 4, 6]);
  });

  it("moves the long run to the last run day left when its day is dropped, and refuses without one", () => {
    expect(toggleDay(week, 0, "run", order)).toMatchObject({ longRunDay: 6, runDays: [2, 4, 6] });
    expect(toggleDay({ ...week, runDays: [0] }, 0, "run", order)).toBeNull();
  });

  it("asks for each day once: a run day can't be a gym day, nor a gym day a run or cross day", () => {
    expect(toggleDay(week, 2, "gym", order)).toBeNull();
    const v = toggleDay(week, 1, "gym", order)!;
    expect(v.gymDays).toEqual([1]);
    expect(toggleDay(v, 1, "run", order)).toBeNull();
    expect(toggleDay(v, 1, "cross", order)).toBeNull();
    expect(toggleDay(v, 1, "gym", order)!.gymDays).toEqual([]);
  });
});

describe("the quality day", () => {
  it("stays while it is a run day other than the long run's, and is let go otherwise", () => {
    const q = { ...week, qualityDay: 4 };
    // Moving the long run elsewhere keeps it.
    expect(withRole(q, 6, "long", order)!.qualityDay).toBe(4);
    // Making it the long run's day, or a rest or gym day, lets Fartlek pick again.
    expect(withRole(q, 4, "long", order)!.qualityDay).toBeNull();
    expect(withRole(q, 4, "rest", order)!.qualityDay).toBeNull();
    expect(withRole(q, 4, "gym", order)!.qualityDay).toBeNull();
  });
});
