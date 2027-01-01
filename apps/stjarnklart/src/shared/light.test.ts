import { describe, expect, it } from "vitest";
import { ITEMS, itemOf } from "./items";
import { brightness, ease, faintest, lightIndex } from "./light";
import { createNight, suggest } from "./night";
import { placeOf } from "./places";

const NATURE = 0, VILLAGE = 1.5, CITY = 60;
const from = (id: string, ratio: number | null) => ease(itemOf(id)!, ratio === null ? null : faintest(ratio));

describe("the light of a place", () => {
  it("is nothing where nature rules and ten in the middle of a large city", () => {
    expect([NATURE, VILLAGE, CITY, 500].map(lightIndex)).toEqual([0, 2, 9, 10]);
    expect(brightness(NATURE)).toBe(22);
    expect(faintest(NATURE)).toBeCloseTo(6.6, 1);
    expect(faintest(CITY)).toBeLessThan(4.2);
  });
  it("makes the same thing possible in one place and impossible in another", () => {
    expect([NATURE, CITY].map((r) => from("M31", r))).toEqual(["fair", "dark"]);
    // Fine in nature, there in the countryside, only just outside a town and gone in one.
    expect([NATURE, 1, 4.3, 14, CITY].map((r) => from("MW", r))).toEqual(["easy", "fair", "hard", "dark", "dark"]);
    expect([NATURE, CITY].map((r) => from("Jupiter", r))).toEqual(["easy", "easy"]);
    expect([NATURE, CITY].map((r) => from("Merkurius", r))).toEqual(["luck", "luck"]);
  });
  it("goes by what is generally so when it is unknown", () => {
    expect([from("Ori", null), from("M31", null)]).toEqual(["easy", "hard"]);
  });
  it("is known for everything that has a place in the sky", () => {
    for (const x of ITEMS) expect(x.mag !== undefined, x.id).toBe(x.kind !== "moment");
  });
  it("keeps what can't be seen from there out of the suggestions while there is something else", () => {
    const night = createNight("2027-01-05", placeOf("stockholm")!), limit = faintest(CITY);
    for (const s of suggest(night, new Set(), { limit, n: 8 })) expect(ease(s.item, limit), s.item.id).not.toBe("dark");
  });
});
