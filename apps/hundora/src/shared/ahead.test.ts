import { describe, expect, it } from "vitest";
import { daysAhead } from "./ahead";

const EVERY = [0, 1, 2, 3, 4, 5, 6];
describe("days ahead", () => {
  // 600 pages, 60 of them read in half an hour.
  const book = { pages: 540, perHour: 120 };
  it("counts evenings of the goal, and fewer with a longer one", () => {
    expect(daysAhead(book, { minutes: 30, days: EVERY }, 30, 1)).toBe(9);
    expect(daysAhead(book, { minutes: 45, days: EVERY }, 45, 1)).toBe(6);
  });
  it("uses what is left of today, and knows days off", () => {
    expect(daysAhead({ pages: 60, perHour: 120 }, { minutes: 30, days: EVERY }, 0, 1)).toBe(0);
    expect(daysAhead({ pages: 60, perHour: 120 }, { minutes: 30, days: EVERY }, 10, 1)).toBe(1);
    // A Friday, for somebody who reads on weekdays.
    expect(daysAhead({ pages: 60, perHour: 120 }, { minutes: 30, days: [0, 1, 2, 3, 4] }, 30, 4)).toBe(3);
  });
  it("says nothing about next year", () => { expect(daysAhead({ pages: 9000, perHour: 5 }, { minutes: 5, days: EVERY }, 0, 0)).toBeNull(); });
});
