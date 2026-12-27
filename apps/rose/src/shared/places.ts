import type { Point } from "./draw";
import type { GridInfo } from "./heights";
import data from "./routes.json";

export type PlaceId = "kebnekaise" | "kungsleden" | "galdhopiggen" | "stadjan";
export type RouteId = keyof typeof data.routes;
export type Motif = "map" | "lines";

/** A spot named on the height profile; `at` is longitude and latitude, or the first or last point of the route. */
export interface Spot { name: string; at: "start" | "end" | readonly [number, number]; below?: boolean }
/** Kilometres, and metres up to the nearest fifty (checked against the heights in scene.test.ts). */
export interface Route { id: RouteId; slug: string; km: number; climb: number; spots: Spot[] }

/** How a place is laid out. Metres are from the place's origin; `scale` is metres on the ground for a centimetre on a 50 × 70 print. */
export interface Place {
  id: PlaceId;
  name: string;
  title: string;
  /** The rows under the title that are filled in from the start. */
  under: string;
  foot: string;
  routes: Route[];
  /** Ends in a peak (a triangle) or somewhere to sleep (a ring). */
  peak: boolean;
  /** Metres between thin height lines, and between heavy ones. */
  steps: readonly [number, number];
  map: { x: number; y: number; scale: number };
  /** The map when the profile is above it. */
  small: { x: number; y: number; scale: number };
  lines: { x: number; half: number; near: number; far: number; base: number; lift: number; rows: number };
  profile: { low: number; high: number; step: number; tilt: boolean };
  words: string;
}

export const PLACES: readonly Place[] = [
  {
    id: "kungsleden", name: "Kungsleden", title: "KUNGSLEDEN", under: "ABISKO – NIKKALUOKTA", foot: "103 KM / TJÄKTJAPASSET 1140 M", peak: false, steps: [100, 500],
    routes: [{ id: "kungsleden", slug: "abisko-nikkaluokta", km: 102.7, climb: 1200, spots: [
      { name: "ABISKO", at: "start" }, { name: "ALESJAURE", at: [18.4154716, 68.1364854] }, { name: "TJÄKTJAPASSET", at: [18.2444644, 68.0171283] },
      { name: "SÄLKA", at: [18.2820478, 67.9461644] }, { name: "KEBNEKAISE", at: [18.6194738, 67.8680346] }, { name: "NIKKALUOKTA", at: "end" },
    ] }],
    map: { x: 0, y: -4500, scale: 1400 }, small: { x: 0, y: 0, scale: 2080 },
    lines: { x: 0, half: 27500, near: -35000, far: 33000, base: 350, lift: 2.6, rows: 95 }, profile: { low: 300, high: 1200, step: 25, tilt: true },
    words: "abisko nikkaluokta alesjaure tjäktja sälka singi lappland fjällen dag hammarskjöldsleden",
  },
  {
    id: "galdhopiggen", name: "Galdhøpiggen", title: "GALDHØPIGGEN", under: "NORGE", foot: "61,6365°N / 8,3124°Ö", peak: true, steps: [20, 100],
    routes: [{ id: "galdhopiggen", slug: "spiterstulen", km: 6.1, climb: 1400, spots: [{ name: "SPITERSTULEN", at: "start" }, { name: "GALDHØPIGGEN", at: "end" }] }],
    map: { x: 200, y: -200, scale: 185 }, small: { x: 0, y: -200, scale: 205 },
    lines: { x: 0, half: 4600, near: -4600, far: 4600, base: 1050, lift: 1.35, rows: 82 }, profile: { low: 1000, high: 2500, step: 40, tilt: false },
    words: "galdhopiggen norge spiterstulen jotunheimen lom juvasshytta",
  },
  {
    id: "kebnekaise", name: "Kebnekaise", title: "KEBNEKAISE", under: "SVERIGE", foot: "67,9008°N / 18,5169°Ö", peak: true, steps: [20, 100],
    routes: [
      { id: "keb-vastra", slug: "vastra", km: 8.7, climb: 1600, spots: [{ name: "FJÄLLSTATIONEN", at: "start" }, { name: "VIERRANVÁRRI", at: [18.4988291, 67.8824123] }, { name: "KAFFEDALEN", at: [18.5022745, 67.8863228], below: true }, { name: "SYDTOPPEN", at: "end" }] },
      { id: "keb-ostra", slug: "ostra", km: 6.9, climb: 1400, spots: [{ name: "FJÄLLSTATIONEN", at: "start" }, { name: "SYDTOPPEN", at: "end" }] },
    ],
    map: { x: 0, y: 0, scale: 205 }, small: { x: 250, y: -600, scale: 235 },
    lines: { x: -200, half: 5200, near: -4100, far: 6300, base: 700, lift: 1.45, rows: 82 }, profile: { low: 600, high: 2100, step: 40, tilt: false },
    words: "kebnekaise sverige sydtoppen nordtoppen vierranvárri kaffedalen lappland fjällen",
  },
  {
    id: "stadjan", name: "Städjan", title: "STÄDJAN", under: "NIPFJÄLLET", foot: "61,9189°N / 12,8789°Ö", peak: true, steps: [10, 50],
    routes: [{ id: "stadjan", slug: "nipfjallet", km: 6.6, climb: 250, spots: [{ name: "NIPFJÄLLET", at: "start" }, { name: "STÄDJAN", at: "end" }] }],
    map: { x: 0, y: -300, scale: 185 }, small: { x: 0, y: -200, scale: 235 },
    lines: { x: 0, half: 3300, near: -3500, far: 3000, base: 640, lift: 3, rows: 80 }, profile: { low: 700, high: 1150, step: 15, tilt: false },
    words: "nipfjället idre dalarna sverige fjällen",
  },
];

export const placeOf = (id: string | undefined) => PLACES.find((p) => p.id === id);

export const grids = (id: PlaceId) => data.places[id] as unknown as { origin: [number, number]; near: GridInfo; far: GridInfo };
export const routePoints = (id: RouteId) => data.routes[id] as unknown as Point[];

/** Metres from the place's origin; the same sums as in tools/places.py. */
export function toGround(id: PlaceId, [lon, lat]: readonly [number, number]): Point {
  const [lon0, lat0] = grids(id).origin;
  return [(lon - lon0) * 111320 * Math.cos((lat0 * Math.PI) / 180), (lat - lat0) * 111412];
}

const plain = (s: string) => s.toLowerCase().normalize("NFD").replace(/\p{M}/gu, "").replace(/ø/g, "o");
/** Every word has to be there, with or without its dots and rings. */
export function findPlaces(query: string): Place[] {
  const words = plain(query).split(/\s+/).filter(Boolean);
  return PLACES.filter((p) => { const text = plain(`${p.name} ${p.words}`); return words.every((w) => text.includes(w)); });
}
