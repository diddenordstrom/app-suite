import { describe, expect, it } from "vitest";
import { altAz, bodies, ground, moonFrom } from "./ephemeris";
import { ITEMS, itemOf, LINES, offBy, reach, star, way, where } from "./items";
import { addDays, at, best, bestTonight, comesBack, createNight, local, nextClear, nightOf, suggest } from "./night";
import { hereId, placeOf, PLACES } from "./places";
import { textOf } from "./texts";
import { apart, dir } from "./vec";

const sthlm = placeOf("stockholm")!, kiruna = placeOf("kiruna")!;
/** The same cover from the evening of `date` for a week, but for the hours in `clear`. */
function cover(date: string, percent: number, clear: [string, number][] = []) {
  const m = new Map<number, number>(), from = at(date, "12:00");
  for (let i = 0; i < 24 * 8; i++) m.set(from + i * 3600_000, percent);
  for (const [time, hours] of clear) for (let i = 0; i < hours; i++) m.set(at(time < "12" ? addDays(date, 1) : date, time) + i * 3600_000, 0);
  return m;
}

describe("the sky", () => {
  // Reckoned with PyEphem for Stockholm on 19 December 2026 at 19:00 UTC.
  it("has the moon and the planets where an almanac has them", () => {
    const t = Date.UTC(2026, 11, 19, 19), g = ground(t, sthlm), b = bodies(t);
    const near = (got: [number, number], alt: number, az: number) => expect(apart(dir(got[1], got[0]), dir(az, alt))).toBeLessThan(0.5);
    near(altAz(moonFrom(b, g), g), 45.34, 188.48);
    near(altAz(b.planets.Saturnus, g), 28.85, 206.63);
    near(altAz(b.planets.Mars, g), -8.4, 50.36);
    near(altAz(b.sun, g), -37.02, 287.19);
    expect(b.moonLit).toBeCloseTo(0.76, 1);
  });
  it("turns around Polaris, as high as the place lies north", () => {
    for (const h of [0, 7, 15]) expect(Math.abs(altAz(star("Polaris"), ground(Date.UTC(2027, 3, 2, h), kiruna))[0] - kiruna.lat)).toBeLessThan(1);
  });
});

describe("a place", () => {
  it("can be one's own, to about a kilometre, if it is in the neighbourhood", () => {
    expect(hereId(58.00412, 13.49731)).toBe("58.00,13.50");
    expect(placeOf("58.00,13.50")).toMatchObject({ lat: 58, lon: 13.5, name: "58.00, 13.50" });
    expect(hereId(48.85, 2.35)).toBeNull();
    for (const id of ["48.85,2.35", "58.0041,13.5", "58.00,13.50;", "99.00,13.00", "nowhere"]) expect(placeOf(id)).toBeUndefined();
    // What is worked out for a position agrees with what the towns have.
    for (const p of PLACES) expect(Math.abs(placeOf(hereId(p.lat, p.lon)!)!.east - p.east), p.id).toBeLessThanOrEqual(1);
  });
});

describe("what there is to find", () => {
  it("has a name, a way there and a place in both languages", () => {
    const b = bodies(0);
    expect(new Set(ITEMS.map((x) => x.id)).size).toBe(ITEMS.length);
    for (const x of ITEMS) {
      for (const lang of ["sv", "en"] as const) for (const s of Object.values(textOf(x.id, lang))) expect(s, x.id).toBeTruthy();
      for (const v of [...way(x), ...(x.kind === "moment" ? [] : [where(x, b)!])]) expect(Math.hypot(...v), x.id).toBeCloseTo(1, 2);
    }
    for (const id of Object.keys(LINES)) expect(itemOf(id)?.kind).toBe("constellation");
  });
  it("has a larger ring for what is larger, and a wider one when the compass is not set", () => {
    const [mars, bear, hare] = ["Mars", "UMa", "Lep"].map((id) => itemOf(id)!) as [typeof ITEMS[0], typeof ITEMS[0], typeof ITEMS[0]];
    expect(reach(mars, true)).toBeLessThan(reach(hare, true));
    expect(reach(hare, true)).toBeLessThan(reach(bear, true));
    expect(reach(mars, false)).toBeGreaterThan(reach(mars, true));
  });
  it("counts any part of the Milky Way", () => {
    const b = bodies(0);
    expect(offBy(itemOf("MW")!, star("Deneb"), b)).toBeLessThan(5);
    expect(offBy(itemOf("MW")!, star("Arcturus"), b)).toBeGreaterThan(50);
  });
});

describe("a year", () => {
  it("has a night for everything that has a place in the sky, from the south of Sweden", () => {
    const south = placeOf("jonkoping")!, left = new Set(ITEMS.filter((x) => x.kind !== "moment"));
    for (let d = "2027-01-01"; d < "2028-01-01" && left.size; d = addDays(d, 5)) { const n = createNight(d, south); for (const x of left) if (best(x, n)) left.delete(x); }
    expect([...left].map((x) => x.id)).toEqual([]);
  });
});

describe("a night", () => {
  it("lasts until eight in the morning, in Swedish time whatever the season", () => {
    expect(nightOf(at("2027-01-02", "07:59"))).toBe("2027-01-01");
    expect(nightOf(at("2027-01-02", "08:00"))).toBe("2027-01-02");
    for (const d of ["2027-01-02", "2027-07-02", "2027-03-28", "2027-10-31"]) expect(local(at(d, "16:00"))).toEqual({ date: d, time: "16:00" });
  });
  it("is one spell when it is clear, none when it is overcast", () => {
    expect(createNight("2027-01-05", sthlm, cover("2027-01-05", 5)).spells).toHaveLength(1);
    expect(createNight("2027-01-05", sthlm, cover("2027-01-05", 95)).spells).toHaveLength(0);
  });
  it("has a spell in the gap between clouds, if it is long enough", () => {
    const gap = createNight("2027-01-05", sthlm, cover("2027-01-05", 95, [["21:00", 3]]));
    expect(gap.spells.map((s) => [local(s.from).time, local(s.to).time])).toEqual([["20:45", "23:15"]]);
    expect(createNight("2027-01-05", sthlm, cover("2027-01-05", 95, [["21:00", 1]])).spells).toEqual([]);
  });
  it("does not know without a forecast, and then goes by the dark", () => {
    const n = createNight("2027-01-05", sthlm);
    expect(n.known).toBe(false);
    expect(n.spells).toEqual([n.dark]);
  });
  it("never gets dark in Kiruna in June", () => {
    const n = createNight("2027-06-21", kiruna, cover("2027-06-21", 0));
    expect([n.dark, n.spells, suggest(n, new Set())]).toEqual([null, [], []]);
  });
  it("finds the next clear one", () => {
    const m = cover("2027-01-05", 95);
    for (let i = 0; i < 16; i++) m.set(at("2027-01-08", "16:00") + i * 3600_000, 0);
    expect(nextClear("2027-01-05", sthlm, m)?.date).toBe("2027-01-08");
    expect(nextClear("2027-01-05", sthlm, cover("2027-01-05", 95))).toBeNull();
  });
});

describe("suggestions", () => {
  it("are up in the dark, of different kinds, and not found before", () => {
    const n = createNight("2027-01-05", sthlm), s = suggest(n, new Set());
    expect(new Set(s.map((x) => x.item.kind)).size).toBe(3);
    const first = s[0]!.item;
    expect(first.kind).toBe("planet");
    expect(suggest(n, new Set([first.id])).map((x) => x.item.id)).not.toContain(first.id);
  });
  it("keep to the clear spell", () => {
    const n = createNight("2027-01-05", sthlm, cover("2027-01-05", 95, [["18:00", 2]]));
    for (const x of ITEMS) { const b = bestTonight(x, n); if (b) expect(n.steps[b.step]!.cloud).toBeLessThanOrEqual(35); }
    expect(best(itemOf("Jupiter")!, n, n.spells[0])).toBeNull();
  });
  it("say when something comes back", () => {
    expect(comesBack(itemOf("Ori")!, sthlm, "2027-05-20")).toMatchObject({ year: 2027, evening: false });
    expect(comesBack(itemOf("Aql")!, sthlm, "2027-01-05")?.year).toBe(2027);
  });
});
