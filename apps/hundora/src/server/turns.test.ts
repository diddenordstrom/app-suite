import { describe, expect, it } from "vitest";
import { addMonths, firstMonth, monthOf, settle } from "./turns";

describe("turns", () => {
  it("counts months over a new year", () => {
    expect(addMonths("2026-12", 1)).toBe("2027-01");
    expect(addMonths("2026-12", 13)).toBe("2028-01");
  });
  it("starts next month when the month is nearly over", () => {
    expect(firstMonth("2026-12-28")).toBe("2027-01");
    expect(firstMonth("2027-01-04")).toBe("2027-01");
  });
  it("sends whoever had the month to the back", () => {
    expect(settle([1, 2, 3], "2027-01", "2027-01")).toEqual({ queue: [1, 2, 3], turnMonth: "2027-01" });
    expect(settle([1, 2, 3], "2027-01", "2027-03")).toEqual({ queue: [3, 1, 2], turnMonth: "2027-03" });
    expect(settle([1], "2027-01", "2027-09")).toEqual({ queue: [1], turnMonth: "2027-09" });
    expect(settle([], "2027-01", "2027-02")).toEqual({ queue: [], turnMonth: "2027-02" });
  });
  it("gives a newcomer the month after everyone else", () => {
    expect(monthOf([1, 2, 3], "2027-01", 3)).toBe("2027-03");
  });
});
