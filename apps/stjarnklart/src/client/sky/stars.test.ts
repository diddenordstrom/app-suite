import { describe, expect, it } from "vitest";
import { type Item, ITEMS, LINES, star } from "@/shared/items";
import { createNight } from "@/shared/night";
import { DEFAULT_PLACE, placeOf } from "@/shared/places";
import { constellation } from "@/shared/texts";
import { apart, D, type Vec } from "@/shared/vec";
import { pick, project, type Scene, viewOf } from "./draw";
import { litStars, type Star, STARS } from "./stars";

/** The catalogue is rounded, which an arc cosine makes a lot of for what is next to each other. */
const close = (a: Vec, b: Vec, degrees: number) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]) < degrees * D;
const all = (kind: Item["kind"]) => ITEMS.filter((x) => x.kind === kind).map((x) => x.id);

describe("one's own sky", () => {
  it("is black until something is found, and whole when everything is", () => {
    expect(litStars(new Set())).toEqual([]);
    expect(litStars(new Set(ITEMS.map((x) => x.id)))).toHaveLength(STARS.length);
  });
  it("lights a constellation with the stars its lines go between", () => {
    for (const id of all("constellation")) {
      const lit = litStars(new Set([id])), missing = LINES[id]!.flat().filter((v) => v[2] > -0.55 && !lit.some((s) => close(s.v, v, 0.3)));
      // A line may end at a star that it shares with its neighbour.
      expect(missing.length, id).toBeLessThan(3);
    }
  });
  it("has every star there is to find, lit by itself too", () => {
    for (const id of all("star")) { const s = STARS.find((q) => q.item === id)!; expect(close(s.v, star(id as "Vega"), 0.1), id).toBe(true); expect(litStars(new Set([id])), id).toEqual([s]); }
  });
  it("does not give the Pleiades away with the Bull", () => {
    const near = (found: string[]) => litStars(new Set(found)).filter((s) => apart(s.v, ITEMS.find((x) => x.id === "M45")!.v!) < 1).length;
    expect(near(["Tau"])).toBe(0); expect(near(["M45"])).toBeGreaterThan(5);
  });
  it("has a name in both languages for each star's constellation", () => {
    for (const s of STARS) if (s.con) for (const lang of ["sv", "en"] as const) expect(constellation(s.con, lang), s.name).toMatch(/^.{3,}$/);
  });
});

describe("what is pressed", () => {
  const step = createNight("2027-01-01", placeOf(DEFAULT_PLACE)!).steps[24]!, view = viewOf({ az: 180, alt: 30, zoom: 1 }, step, 400, 800), rigel = project(star("Rigel"), view)!;
  const press = (...found: string[]) => pick(rigel, view, { step, found: new Set(found), chosen: null, shown: false, lit: null, star: null, lines: true, pass: null } satisfies Scene);
  it("is nothing where it is dark", () => { expect(press()).toBeNull(); expect(press("UMa")).toBeNull(); });
  it("is a star with a secret until it has been found itself", () => {
    expect((press("Ori") as Star).item).toBe("Rigel");
    expect((press("Ori", "Rigel") as Item).id).toBe("Rigel");
  });
});
