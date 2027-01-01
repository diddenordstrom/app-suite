import { describe, expect, it } from "vitest";
import { ahead, onDay, skyEvents, yearOf } from "./events";
import { eventWords } from "./eventTexts";
import { placeOf } from "./places";

const sthlm = placeOf("stockholm")!, year = skyEvents("2027-01-01", sthlm), named = (n: string) => year.filter((e) => e.name === n).map((e) => e.best);
const close = (got: string[], want: string[]) => { expect(got).toHaveLength(want.length); got.forEach((d, i) => expect(Math.abs(Date.parse(d) - Date.parse(want[i]!)) / 864e5, `${d} ${want[i]}`).toBeLessThanOrEqual(1)); };

describe("the year ahead", () => {
  // The almanac's dates for 2027.
  it("has the planets at their nearest when they are", () => close(named("near"), ["2027-02-10", "2027-02-19", "2027-10-18"]));
  it("has the new moons, but not in the light nights", () => close(named("newMoon"), ["2027-01-07", "2027-02-06", "2027-03-08", "2027-04-06", "2027-08-31", "2027-09-30", "2027-10-29", "2027-11-28", "2027-12-27"]));
  it("has the one eclipse of the sun, and no moon that only dims", () => { expect(named("sun")).toEqual(["2027-08-02"]); expect([...named("moonPart"), ...named("moonTotal")]).toEqual([]); });
  it("finds a red moon when there is one", () => expect(skyEvents("2028-12-20", sthlm, 20).find((e) => e.name === "moonTotal")?.date).toBe("2028-12-31"));
  it("knows when Mercury is to be had in the evening", () => close(named("mercury"), ["2027-02-05", "2027-05-21"]));
  it("says when the dark goes and when it is back", () => {
    const last = year.find((e) => e.name === "lastDark")!, first = year.find((e) => e.name === "firstDark")!;
    expect(last.date.slice(0, 7)).toBe("2027-04"); expect(last.back).toBe(first.date);
    expect(skyEvents("2027-01-01", placeOf("kiruna")!).find((e) => e.name === "firstDark")!.date > first.date).toBe(true);
  });
  it("keeps what has begun until it is over, with the same id from day to day", () => {
    const at = (d: string) => yearOf(d, sthlm).filter((e) => ahead(e, d) && onDay(e, "2027-02-09")).map((e) => `${e.id} ${e.date} ${e.to}`);
    expect(at("2027-02-09")).toHaveLength(2);
    expect(at("2027-02-09")).toEqual(at("2027-01-05"));
  });
  it("has words for everything in both languages", () => {
    for (const e of [...year, ...skyEvents("2028-12-20", sthlm, 20)]) for (const lang of ["sv", "en"] as const) { const w = eventWords(e, lang); expect(w.title, e.id).toMatch(/^\S.{4,}$/); expect(`${w.title} ${w.text}`, e.id).not.toMatch(/[{}]|undefined|NaN| {2}|,\s*\.|kl ,/); }
    expect(eventWords(year.find((e) => e.name === "quadrantids")!, "sv").text).toBe("Många stjärnfall på några få timmar. Flest natten mot 4 januari, kring 05:00. Månen stör inte.");
  });
});
