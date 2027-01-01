import { describe, expect, it } from "vitest";
import { faintest } from "./light";
import { at, createNight } from "./night";
import { placeOf } from "./places";
import { darker, darkest, opens, parseCoords, type SpotNight, trip } from "./spots";

const TOWN = 14, VILLAGE = 4.3, FOREST = 0.6, NATURE = 0.05;
const ids = (xs: { id: string }[]) => xs.map((x) => x.id);

describe("coordinates", () => {
  it("are read as people paste them", () => {
    for (const s of ["58.004123, 13.497321", "(58.004123, 13.497321)", "58.004123 13.497321", "58,004123 13,497321", "58,004123; 13,497321", "58.004123° N, 13.497321° E", "https://maps.apple.com/?ll=58.004123,13.497321&z=12", "https://www.google.com/maps/@58.004123,13.497321,12z", "https://maps.google.com/?q=58.004123%2C13.497321"]) expect(parseCoords(s), s).toEqual({ lat: 58.004123, lon: 13.497321 });
  });
  it("are nothing when they are somewhere else or not there at all", () => {
    for (const s of ["", "Mossen", "58.004123", "48.858, 2.294", "100%", "13.497321, 58.004123"]) expect(parseCoords(s), s).toBeNull();
  });
});

describe("a darker place", () => {
  it("opens what was hard from home, the Milky Way first", () => {
    const won = ids(opens(faintest(TOWN), faintest(FOREST)));
    expect(won.slice(0, 2)).toEqual(["MW", "M31"]);
    expect(won).not.toContain("Jupiter");
    expect(opens(faintest(FOREST), faintest(FOREST))).toEqual([]);
    expect(opens(null, faintest(FOREST))).toEqual([]);
  });
  it("is worth the trip as long as the next one opens more, and then it says so", () => {
    const steps = darker(TOWN, [{ km: 5, az: 90, ratio: 13 }, { km: 10, az: 270, ratio: VILLAGE }, { km: 15, az: 270, ratio: VILLAGE }, { km: 20, az: 270, ratio: FOREST }, { km: 30, az: 315, ratio: NATURE }, { km: 40, az: 315, ratio: 0 }]);
    expect(steps.map((s) => s.km)).toEqual([10, 20, 30]);
    expect(ids(steps[1]!.new)).toContain("MW"); expect(ids(steps[0]!.new)).not.toContain("MW");
  });
  it("gets as far as the Milky Way from a large city", () => {
    const steps = darker(60, [30, 18, 10, VILLAGE, FOREST].map((ratio, i) => ({ km: (i + 1) * 10, az: 0, ratio })));
    expect(steps).toHaveLength(3);
    expect(ids(steps.at(-1)!.new)).toContain("MW");
  });
  it("is not offered to one who lives in the dark already", () => {
    expect(darker(NATURE, [{ km: 10, az: 0, ratio: 0 }])).toEqual([]);
  });
});

describe("a trip tonight", () => {
  const place = placeOf("58.00,13.50")!, clear = new Map(Array.from({ length: 48 }, (_, i) => [at("2027-01-05", "12:00") + i * 3600_000, 5]));
  const night = (cover: number) => createNight("2027-01-05", place, new Map([...clear.keys()].map((t) => [t, cover])));
  const spot = (name: string, ratio: number | null, cover = 5): SpotNight => ({ spot: { id: name, name, lat: 58, lon: 13.5 }, ratio, night: night(cover) });
  it("goes to the place that gives the most, if it is clear there", () => {
    const home = faintest(TOWN), go = trip([spot("by", VILLAGE), spot("skog", FOREST), spot("moln", NATURE, 95), spot("okänd", null)], home, new Set());
    expect(go!.spot.name).toBe("skog");
    expect(ids(go!.items)).toContain("M31");
    expect(ids(trip([spot("skog", FOREST)], home, new Set(["M31"]))!.items)).not.toContain("M31");
  });
  it("stays at home when nothing is won", () => {
    expect(trip([spot("skog", FOREST)], faintest(NATURE), new Set())).toBeNull();
    expect(darkest([spot("by", VILLAGE), spot("skog", FOREST)], TOWN)?.name).toBe("skog");
    expect(darkest([spot("by", VILLAGE)], NATURE)).toBeNull();
  });
});
