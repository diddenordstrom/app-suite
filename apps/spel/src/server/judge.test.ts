import { describe, expect, it } from "vitest";
import { FILMS } from "./films";
import { isFilm, isOneOf, plain } from "./judge";

const film = (id: string) => FILMS.find((f) => f.id === id)!;

describe("a film's name", () => {
  it("is right in Swedish, in English and under its other names", () => {
    for (const s of ["Tillbaka till framtiden", "back to the future", " Back to the Future! "]) expect(isFilm(s, film("framtiden"))).toBe(true);
    expect(isFilm("Lord of the Rings", film("ringen"))).toBe(true);
    expect(isFilm("harry potter", film("potter"))).toBe(true);
    expect(isFilm("ET", film("et"))).toBe(true);
    expect(isFilm("Amelie", film("amelie"))).toBe(true);
  });
  it("forgives a slip of the finger, but not another film", () => {
    expect(isFilm("Gladiatro", film("gladiator"))).toBe(true);
    expect(isFilm("Rocky", film("rocky3"))).toBe(false);
    expect(isFilm("Rocky 3", film("rocky3"))).toBe(true);
    expect(isFilm("Rocky 2", film("rocky3"))).toBe(false);
    expect(isFilm("", film("rocky"))).toBe(false);
    expect(isFilm("The", film("matrix"))).toBe(false);
  });
});

describe("a name", () => {
  it("needs only the surname, and the right first name when there is one", () => {
    for (const s of ["Scott", "Ridley Scott", "ridley scot"]) expect(isOneOf(s, ["Ridley Scott"])).toBe(true);
    expect(isOneOf("Tony Scott", ["Ridley Scott"])).toBe(false);
    expect(isOneOf("Francis Coppola", ["Francis Ford Coppola"])).toBe(true);
    expect(isOneOf("Hildur Gudnadottir", ["Hildur Guðnadóttir"])).toBe(true);
    expect(isOneOf("Ridley", ["Ridley Scott"])).toBe(false);
    expect(isOneOf("", ["Ridley Scott"])).toBe(false);
  });
  it("is enough for one of several, and several may be written", () => {
    expect(isOneOf("Allers och Minkoff", ["Roger Allers", "Rob Minkoff"])).toBe(true);
    expect(isOneOf("Minkoff", ["Roger Allers", "Rob Minkoff"])).toBe(true);
    expect(isOneOf("Simon & Garfunkel", ["Paul Simon", "Simon & Garfunkel"])).toBe(true);
    expect(isOneOf("Ray Parker", ["Ray Parker Jr."])).toBe(true);
  });
});

describe("the list of films", () => {
  it("has a track, a year and names for each, and nothing twice", () => {
    expect(new Set(FILMS.map((f) => f.id)).size).toBe(FILMS.length);
    expect(new Set(FILMS.map((f) => f.track)).size).toBe(FILMS.length);
    for (const f of FILMS) {
      expect(f.track, f.id).toMatch(/^[A-Za-z0-9]{22}$/);
      expect(f.year, f.id).toBeGreaterThan(1900);
      expect(f.directors.length && f.music.length, f.id).toBeTruthy();
      for (const d of f.directors) expect(isOneOf(d, f.directors), d).toBe(true);
      for (const m of f.music) expect(isOneOf(m, f.music), m).toBe(true);
      expect(isFilm(f.sv, f) && isFilm(f.en, f) && plain(f.sv) !== "", f.id).toBe(true);
    }
  });
  it("never takes one film for another", () => {
    for (const f of FILMS) for (const g of FILMS) if (f !== g) expect(isFilm(f.sv, g) || isFilm(f.en, g), `${f.id} for ${g.id}`).toBe(false);
  });
});
