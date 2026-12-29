import { describe, expect, it } from "vitest";
import { moved, placeAt } from "./rank";

describe("moving a book in a ranked list", () => {
  it("lands on the row it is over, and never outside the list", () => {
    expect(placeAt(2, 40, 100, 6)).toBe(2);
    expect(placeAt(2, 60, 100, 6)).toBe(3);
    expect(placeAt(2, -170, 100, 6)).toBe(0);
    expect(placeAt(2, 5000, 100, 6)).toBe(5);
  });
  it("keeps the others in their order", () => {
    expect(moved([1, 2, 3, 4], 4, 0)).toEqual([4, 1, 2, 3]);
    expect(moved([1, 2, 3, 4], 1, 2)).toEqual([2, 3, 1, 4]);
    expect(moved([1, 2, 3, 4], 1, -1)).toEqual([1, 2, 3, 4]);
    expect(moved([1, 2, 3, 4], 2, 9)).toEqual([1, 3, 4, 2]);
  });
});
