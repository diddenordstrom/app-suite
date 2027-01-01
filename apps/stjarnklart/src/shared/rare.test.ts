import { describe, expect, it } from "vitest";
import { itemOf } from "./items";
import { at, best, createNight, local, suggest } from "./night";
import { placeOf } from "./places";
import { type Kp, kpFor, rareTonight, seenThrough, sunEclipse, wantsDark } from "./rare";

const sthlm = placeOf("stockholm")!, kiruna = placeOf("kiruna")!, malmo = placeOf("malmo")!;
const rare = (date: string, place = sthlm, kp: Kp = []) => rareTonight(createNight(date, place), place, kp);

describe("what is rare", () => {
  it("is nothing on an ordinary night", () => {
    for (const d of ["2027-01-05", "2027-02-11", "2027-10-20", "2027-06-21"]) expect(rare(d), d).toEqual([]);
  });
  // From the almanac: total on 31 December 2028 (greatest 16:52 UTC) and a bite of 39 % on 6 July 2028 (18:20 UTC).
  it("is an eclipse of the moon, whole or a bite", () => {
    const [whole] = rare("2028-12-31");
    expect(whole).toMatchObject({ item: "ecl", total: true });
    expect(Math.abs(whole!.best - Date.UTC(2028, 11, 31, 16, 52))).toBeLessThan(20 * 60_000);
    expect(rare("2029-12-20")).toMatchObject([{ item: "ecl", total: true }]);
    expect(rare("2028-07-06", placeOf("malmo")!).every((r) => !r.total)).toBe(true);
  });
  it("is the nights when shooting stars fall thick", () => {
    expect([["2027-01-03", "quadrantids"], ["2027-08-12", "perseids"], ["2027-12-13", "geminids"]].map(([d]) => rare(d!)[0]?.shower)).toEqual(["quadrantids", "perseids", "geminids"]);
    expect(local(rare("2027-01-03")[0]!.best)).toEqual({ date: "2027-01-04", time: "05:00" });
  });
  it("is northern lights when there is storm enough for how far south one is", () => {
    const kp = (v: number): Kp => [[at("2027-01-05", "19:00"), v]];
    expect(kpFor(malmo)).toBeGreaterThan(kpFor(sthlm)); expect(kpFor(kiruna)).toBe(4);
    expect(rare("2027-01-05", malmo, kp(5))).toEqual([]);
    expect(rare("2027-01-05", malmo, kp(7))).toMatchObject([{ item: "aur", kp: 7, from: at("2027-01-05", "19:00"), to: at("2027-01-05", "22:00") }]);
    // In the middle of the day it does nobody any good.
    expect(rare("2027-01-05", malmo, [[at("2027-01-05", "10:00"), 8]])).toEqual([]);
  });
  it("needs a hole in the clouds, and for most of it a place without lamps", () => {
    const clouds = new Map(Array.from({ length: 48 }, (_, i) => [at("2027-01-03", "12:00") + i * 3600_000, i >= 9 && i <= 11 ? 0 : 95]));
    const night = createNight("2027-01-03", sthlm, clouds), [r] = rareTonight(night, sthlm);
    expect(local(seenThrough(r!, night)!.from).time).toBe("20:45");
    expect(seenThrough(r!, createNight("2027-01-03", sthlm, new Map([...clouds.keys()].map((t) => [t, 95]))))).toBeNull();
    expect([wantsDark(r!, 8), wantsDark(r!, 1), wantsDark({ ...r!, item: "ecl" }, 8)]).toEqual([true, false, false]);
  });
});

describe("an eclipse of the sun", () => {
  // From PyEphem for Jönköping: 08:30 to 10:02 UTC, most at 09:15, 29 % of the width.
  it("is found where and when the almanac has it", () => {
    const e = sunEclipse(at("2027-07-25", "12:00"), 14, placeOf("jonkoping")!)!;
    expect(local(e.best).date).toBe("2027-08-02");
    for (const [got, want] of [[e.from, Date.UTC(2027, 7, 2, 8, 30)], [e.best, Date.UTC(2027, 7, 2, 9, 15)], [e.to, Date.UTC(2027, 7, 2, 10, 2)]] as const) expect(Math.abs(got - want)).toBeLessThan(15 * 60_000);
    expect(e.part).toBeGreaterThan(0.25); expect(e.part).toBeLessThan(0.33);
  });
  it("is smaller farther north, and not there most of the time", () => {
    const part = (id: string) => sunEclipse(at("2027-08-02", "00:00"), 1, placeOf(id)!)?.part ?? 0;
    expect(part("malmo")).toBeGreaterThan(part("stockholm")); expect(part("stockholm")).toBeGreaterThan(part("umea"));
    expect(sunEclipse(at("2027-01-01", "12:00"), 60, sthlm)).toBeNull();
    expect(wantsDark({ item: "sol", from: 0, to: 0, best: 0 }, 9)).toBe(false);
  });
});

describe("what is about to leave", () => {
  it("goes before what stays all winter", () => {
    // Mercury is up at dusk for a short while, and Jupiter for months.
    const night = Array.from({ length: 40 }, (_, i) => createNight(`2027-0${i < 15 ? 1 : 2}-${String(i < 15 ? i + 17 : i - 14).padStart(2, "0")}`, sthlm)).findLast((n) => best(itemOf("Merkurius")!, n))!;
    expect(suggest(night, new Set()).map((s) => s.item.id)).toContain("Merkurius");
  });
});
