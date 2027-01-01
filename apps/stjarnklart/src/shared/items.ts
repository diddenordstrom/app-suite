import lines from "./catalog/lines.json";
import named from "./catalog/named.json";
import { altAz, type Bodies, type Ground, PLANETS, type Planet } from "./ephemeris";
import { apart, clamp, D, dir, dot, norm, sum, type Vec } from "./vec";

/*
 * Everything there is to find, with the bare eye and nothing else. The ids are what is kept in the database, so an id
 * never changes its meaning. What is said about each is in texts.ts.
 */
export const KINDS = ["planet", "constellation", "star", "galaxy", "fuzzy", "moment"] as const;
export type Kind = (typeof KINDS)[number];
/** In general: 1 is seen in town, 2 needs the dark, 3 needs luck. What holds where one lives is in light.ts. */
export type Level = 1 | 2 | 3;
export type StarName = keyof typeof named;
export interface Item { id: string; kind: Kind; level: Level; /** How bright it is: for a constellation the faintest star that is needed to know it, for a patch of mist as if it were a star that is as hard to see. Lower is brighter. */ mag?: number; /** Where it is, for what has no star or line of its own. */ v?: Vec; /** The way there: a star or a place to start from, and on. */ from?: (StarName | Vec)[] }

export const ITEMS: Item[] = [
  { id: "Venus", kind: "planet", level: 1, mag: -4 },
  { id: "Jupiter", kind: "planet", level: 1, mag: -2 },
  { id: "Mars", kind: "planet", level: 1, mag: 1.3 },
  { id: "Saturnus", kind: "planet", level: 1, mag: 0.9 },
  { id: "Merkurius", kind: "planet", level: 3, mag: 0 },
  { id: "UMa", kind: "constellation", level: 1, mag: 3.3 },
  { id: "UMi", kind: "constellation", level: 2, mag: 4.4, from: ["Merak","Dubhe","Polaris"] },
  { id: "Cas", kind: "constellation", level: 1, mag: 3.4, from: ["Alioth","Polaris","Navi"] },
  { id: "Ori", kind: "constellation", level: 1, mag: 2.8 },
  { id: "Tau", kind: "constellation", level: 1, mag: 3.6, from: ["Alnitak","Mintaka","Aldebaran"] },
  { id: "Gem", kind: "constellation", level: 1, mag: 3.5, from: ["Rigel","Betelgeuse","Castor"] },
  { id: "CMa", kind: "constellation", level: 1, mag: 3, from: ["Mintaka","Alnitak","Sirius"] },
  { id: "CMi", kind: "constellation", level: 1, mag: 2.9, from: ["Bellatrix","Betelgeuse","Procyon"] },
  { id: "Lep", kind: "constellation", level: 2, mag: 3.6, from: ["Alnilam","Saiph"] },
  { id: "Aur", kind: "constellation", level: 1, mag: 3.2, from: ["Dubhe","Capella"] },
  { id: "Per", kind: "constellation", level: 2, mag: 3.6, from: ["Navi","Ruchbah","Mirfak"] },
  { id: "And", kind: "constellation", level: 2, mag: 3.3, from: ["Alpheratz","Mirach","Almach"] },
  { id: "Peg", kind: "constellation", level: 1, mag: 2.9, from: ["Scheat","Markab","Algenib"] },
  { id: "Ari", kind: "constellation", level: 2, mag: 3.6, from: ["Almach","Hamal"] },
  { id: "Leo", kind: "constellation", level: 1, mag: 3.5, from: ["Dubhe","Merak","Regulus"] },
  { id: "Vir", kind: "constellation", level: 2, mag: 3.9, from: ["Alkaid","Arcturus","Spica"] },
  { id: "Boo", kind: "constellation", level: 1, mag: 3.6, from: ["Mizar","Alkaid","Arcturus"] },
  { id: "CrB", kind: "constellation", level: 2, mag: 4.1, from: ["Arcturus","Alphecca"] },
  { id: "Her", kind: "constellation", level: 2, mag: 3.9, from: ["Vega","Alphecca"] },
  { id: "Lyr", kind: "constellation", level: 1, mag: 3.6 },
  { id: "Cyg", kind: "constellation", level: 1, mag: 3.2, from: ["Vega","Deneb","Sadr"] },
  { id: "Aql", kind: "constellation", level: 1, mag: 3.5, from: ["Deneb","Vega","Altair"] },
  { id: "Del", kind: "constellation", level: 2, mag: 4.4, from: ["Vega","Altair"] },
  { id: "Dra", kind: "constellation", level: 2, mag: 3.7, from: ["Vega","Eltanin"] },
  { id: "Cep", kind: "constellation", level: 2, mag: 3.5, from: ["Schedar","Caph","Alderamin"] },
  { id: "Crv", kind: "constellation", level: 2, mag: 3, from: ["Arcturus","Spica","Gienah"] },
  { id: "Polaris", kind: "star", level: 1, mag: 2, from: ["Merak","Dubhe","Polaris"] },
  { id: "Sirius", kind: "star", level: 1, mag: -1.4, from: ["Mintaka","Alnitak","Sirius"] },
  { id: "Betelgeuse", kind: "star", level: 1, mag: 0.5, from: ["Rigel","Betelgeuse"] },
  { id: "Rigel", kind: "star", level: 1, mag: 0.2, from: ["Betelgeuse","Rigel"] },
  { id: "Aldebaran", kind: "star", level: 1, mag: 0.9, from: ["Alnitak","Mintaka","Aldebaran"] },
  { id: "Capella", kind: "star", level: 1, mag: 0.1, from: ["Dubhe","Capella"] },
  { id: "Procyon", kind: "star", level: 1, mag: 0.4, from: ["Bellatrix","Betelgeuse","Procyon"] },
  { id: "Pollux", kind: "star", level: 1, mag: 1.2, from: ["Castor","Pollux"] },
  { id: "Regulus", kind: "star", level: 1, mag: 1.4, from: ["Dubhe","Merak","Regulus"] },
  { id: "Arcturus", kind: "star", level: 1, mag: 0, from: ["Mizar","Alkaid","Arcturus"] },
  { id: "Spica", kind: "star", level: 1, mag: 1, from: ["Alkaid","Arcturus","Spica"] },
  { id: "Vega", kind: "star", level: 1, mag: 0 },
  { id: "Deneb", kind: "star", level: 1, mag: 1.3, from: ["Vega","Deneb"] },
  { id: "Altair", kind: "star", level: 1, mag: 0.8, from: ["Deneb","Vega","Altair"] },
  { id: "Algol", kind: "star", level: 1, mag: 2.1, from: ["Mirfak","Algol"] },
  { id: "M31", kind: "galaxy", level: 2, mag: 5, v: dir(10.68, 41.27), from: ["Alpheratz","Mirach",dir(10.68, 41.27)] },
  { id: "MW", kind: "galaxy", level: 2, mag: 5.5, v: dir(306.0, 38) },
  { id: "M45", kind: "fuzzy", level: 1, mag: 3.5, v: dir(56.85, 24.1), from: ["Mintaka","Aldebaran",dir(56.85, 24.1)] },
  { id: "Hya", kind: "fuzzy", level: 1, mag: 3.8, v: dir(66.75, 15.9), from: ["Mintaka","Aldebaran"] },
  { id: "M42", kind: "fuzzy", level: 2, mag: 4, v: dir(83.82, -5.39), from: ["Alnilam",dir(83.82, -5.39)] },
  { id: "Dbl", kind: "fuzzy", level: 2, mag: 4.7, v: dir(35.25, 57.13), from: ["Navi","Ruchbah",dir(35.25, 57.13)] },
  { id: "M44", kind: "fuzzy", level: 2, mag: 4.8, v: dir(130.05, 19.7), from: ["Pollux",dir(130.05, 19.7),"Regulus"] },
  { id: "ISS", kind: "moment", level: 1 },
  { id: "met", kind: "moment", level: 1 },
  { id: "aur", kind: "moment", level: 3 },
  { id: "nlc", kind: "moment", level: 3 },
  { id: "ear", kind: "moment", level: 1 },
  { id: "ecl", kind: "moment", level: 3 },
  { id: "sol", kind: "moment", level: 3 },
];
const BY = new Map(ITEMS.map((x) => [x.id, x]));
export const itemOf = (id: unknown): Item | undefined => (typeof id === "string" ? BY.get(id) : undefined);

export const star = (name: StarName): Vec => named[name] as Vec;
export const way = (x: Item): Vec[] => (x.from ?? []).map((f) => (typeof f === "string" ? star(f) : f));
/** The lines of each constellation, as directions. */
export const LINES: Record<string, Vec[][]> = Object.fromEntries(Object.entries(lines as unknown as Record<string, [number, number][][]>).map(([k, ls]) => [k, ls.map((l) => l.map(([ra, dec]) => dir(ra, dec)))]));
const MIDDLE: Record<string, Vec> = Object.fromEntries(Object.entries(LINES).map(([k, ls]) => [k, norm(sum(...ls.flat().map((v): [Vec, number] => [v, 1])))]));

/** Where it stands. A moment has no place, so it has none. */
export function where(x: Item, b: Bodies): Vec | null {
  if (x.kind === "constellation") return MIDDLE[x.id]!;
  if (x.kind === "planet") return b.planets[x.id as Planet];
  if (x.kind === "star") return star(x.id as StarName);
  return x.v ?? null;
}
export const isPlanet = (id: string): id is Planet => (PLANETS as readonly string[]).includes(id);

/** How dark it must be (the sun's height) and how high it must stand to be worth looking for. */
export const darkFor = (x: Item) => (x.kind === "planet" ? (x.id === "Merkurius" ? -4 : -5) : x.level === 2 ? -13 : -8);
/** Some constellations never come high this far north, and would otherwise never be up: they are taken as they are. */
const SOUTHERN = -10;
export const lowest = (x: Item) => (x.kind === "planet" ? (x.id === "Merkurius" ? 3 : 7) : x.kind === "constellation" ? (Math.asin(MIDDLE[x.id]![2]) / D < SOUTHERN ? 7 : 20) : 13);

const GALAXY_POLE: Vec = [-0.8677, -0.1981, 0.456];
/** Degrees from where the phone points to the thing. The Milky Way is a band, so any part of it counts. */
export function offBy(x: Item, aim: Vec, b: Bodies): number {
  if (x.id === "MW") return Math.abs(Math.asin(clamp(dot(aim, GALAXY_POLE), -1, 1))) / D;
  const v = where(x, b);
  return v ? apart(aim, v) : 180;
}
/** How far off still counts, in degrees: as large as the thing is, but never finer than a compass can tell. `tuned`: the compass has been set against something known. */
export function reach(x: Item, tuned: boolean): number {
  const r = x.kind === "constellation" ? clamp(Math.max(...LINES[x.id]!.flat().map((v) => apart(v, MIDDLE[x.id]!))) * 0.85, 7, 16)
    : x.id === "MW" ? 12 : x.kind === "planet" || x.kind === "star" ? 6.5 : 7;
  return tuned ? r : Math.max(r, 9);
}
export const heightOf = (x: Item, b: Bodies, g: Ground): number => { const v = where(x, b); return v ? altAz(v, g)[0] : -90; };
