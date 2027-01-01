import { describe, expect, it } from "vitest";
import { at, local } from "./night";
import { placeOf } from "./places";
import { isTle, measured, passes, returns, type Tle } from "./station";

const TLE: Tle = ["1 25544U 98067A   26365.50506069  .00007745  00000+0  14311-3 0  9998", "2 25544  51.6328  43.4281 0006375 187.5296 172.5598 15.50080265602342"];
const jkpg = placeOf("jonkoping")!, far = { good: Infinity };

// Times, heights and bearings are from PyEphem with the same orbit, looked through every 20 seconds.
describe("the space station", () => {
  it("knows its orbit when it sees one", () => {
    expect(isTle(TLE)).toBe(true);
    for (const v of [null, [], ["x", "y"], [TLE[1], TLE[0]]]) expect(isTle(v)).toBe(false);
    expect(new Date(measured(TLE)).toISOString()).toMatch(/^2026-12-31T12:07/);
  });
  it("goes over an evening in January where an almanac has it", () => {
    const [first] = passes(TLE, jkpg, at("2027-01-22", "17:00"), at("2027-01-22", "18:00"), far);
    expect(local(first!.from.t).time).toBe("17:40");
    expect(first!.top.alt).toBeCloseTo(28, 0);
    expect(first!.from.az).toBeGreaterThan(200); expect(first!.to.az).toBeLessThan(150);
  });
  it("goes out when it comes into the shadow of the earth", () => {
    const [p] = passes(TLE, jkpg, at("2027-01-20", "19:00"), at("2027-01-20", "19:40"), far);
    expect(p!.fades).toBe(true);
    expect(p!.to.alt).toBeGreaterThan(15);
  });
  it("is not promised when it is up but dark, nor by an orbit that is too old", () => {
    expect(passes(TLE, jkpg, at("2027-01-01", "16:00"), at("2027-01-08", "08:00"))).toEqual([]);
    expect(passes(TLE, jkpg, at("2027-01-22", "16:00"), at("2027-01-23", "08:00"))).toEqual([]);
  });
  it("says about when it is back", () => {
    expect(local(returns(TLE, jkpg, at("2027-01-01", "12:00"))!).date).toMatch(/^2027-01-1[5-7]$/);
  });
});
