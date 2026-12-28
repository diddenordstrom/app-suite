import { describe, expect, it } from "vitest";
import { coordinates, joined } from "./world";

describe("a place of one's own", () => {
  it("takes coordinates as map apps write them, and only those", () => {
    expect(coordinates("63.0203, 12.1980")).toEqual({ lat: 63.0203, lon: 12.198 });
    expect(coordinates("-3.07 37.35")).toEqual({ lat: -3.07, lon: 37.35 });
    for (const no of ["Helags", "95, 12", "K2", "12", ""]) expect(coordinates(no)).toBeNull();
  });
  it("joins the pieces of a trail whichever way they run", () => {
    expect(joined([[[0, 0], [10, 0]], [[30, 0], [20, 0]], [[20, 0], [10, 0]]])).toEqual([[[0, 0], [10, 0], [20, 0], [30, 0]]]);
    expect(joined([[[0, 0], [10, 0]], [[500, 0], [510, 0]]])).toHaveLength(2);
  });
});
