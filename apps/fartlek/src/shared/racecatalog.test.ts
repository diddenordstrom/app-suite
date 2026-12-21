import { describe, expect, it } from "vitest";
import { findRaces, matchCatalog, nextDate, RACE_CATALOG } from "./racecatalog";

describe("race catalogue", () => {
  it("has unique ids and dates in order", () => {
    expect(new Set(RACE_CATALOG.map((r) => r.id)).size).toBe(RACE_CATALOG.length);
    for (const r of RACE_CATALOG) expect([...r.dates].sort()).toEqual(r.dates);
  });

  it("finds a race without accents, by name or city", () => {
    expect(findRaces("goteborgsvarvet", "2026-12-11")[0].race.id).toBe("goteborgsvarvet");
    expect(findRaces("Lidingö", "2026-12-11").map((h) => h.race.id)).toEqual(["lidingoloppet-varmilen", "lidingoloppet"]);
    expect(findRaces("varvet göteborg", "2026-12-11").map((h) => h.race.id)).toEqual(["varvetmilen-goteborg", "goteborgsvarvet"]);
  });

  it("puts dated races first, soonest first; an empty query lists only dated ones", () => {
    const all = findRaces("", "2026-12-11", 50);
    expect(all.every((h) => h.date)).toBe(true);
    expect(all.map((h) => h.date)).toEqual(all.map((h) => h.date).sort());
    const gbg = findRaces("göteborg", "2026-12-11", 50);
    expect(gbg.at(-1)!.date).toBeNull();
  });

  it("has no date once the race is over", () => {
    const varvet = RACE_CATALOG.find((r) => r.id === "goteborgsvarvet")!;
    expect(nextDate(varvet, "2027-05-21")).toBe("2027-05-22");
    expect(nextDate(varvet, "2027-05-22")).toBeNull();
  });
});

describe("matchCatalog", () => {
  it("matches on distance and name, in either direction, and ignores accents", () => {
    expect(matchCatalog("Stockholm Marathon", 42.195)?.id).toBe("stockholm-marathon");
    expect(matchCatalog("stockholm marathon 2027", 42.2)?.id).toBe("stockholm-marathon");
    expect(matchCatalog("Goteborgsvarvet", 21.0975)?.id).toBe("goteborgsvarvet");
    expect(matchCatalog("Stockholm Marathon", 21.0975)).toBeNull();
    expect(matchCatalog("Min runda", 10)).toBeNull();
    expect(matchCatalog("", 10)).toBeNull();
  });
  it("gives every race a position with two decimals", () => {
    for (const r of RACE_CATALOG) for (const v of [r.lat, r.lon]) expect(Math.round(v * 100) / 100).toBe(v);
  });
});
