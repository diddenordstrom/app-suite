import type { Point } from "./draw";
import type { GridInfo } from "./heights";
import type { Peak } from "./names";
import data from "./routes.json";

export type PlaceId = "kebnekaise" | "kungsleden" | "galdhopiggen" | "stadjan" | "treparksmotet" | "sonfjallet" | "kungsleden-1" | "kungsleden-2" | "kungsleden-3" | "kungsleden-4";
export type RouteId = keyof typeof data.routes;

/** Kilometres, and metres up to the nearest fifty (checked against the heights in scene.test.ts); a way that is too long for its heights to say has none. */
export interface Route { id: RouteId; slug: string; km: number; climb?: number }

/** How a place is laid out. Metres are from the place's origin; `scale` is metres on the ground for a centimetre on a 50 × 70 print. */
export interface View {
  x: number; y: number; scale: number;
  /** Metres that the painted shapes and the lines are evened out over. */
  soft: number; calm: number;
  /** Where each painted shape begins, in metres above the sea, and how fast they close towards the edges. */
  levels: readonly [number, number, number]; close: number;
  /** Metres between lines; every fifth is heavier. */
  step: number;
}
export interface Place {
  id: PlaceId;
  /** A part of a longer trail: found by searching and among several in one, but not on the wall. */
  part?: true;
  name: string;
  /** What the Sámi call it, for the title. */
  sami?: string;
  routes: Route[];
  view: View;
  /** The number of the standard splatter, picked by eye. */
  standard: number;
  /** From OpenStreetMap; those that are named on a print when asked for. */
  peaks: Peak[];
  /** What it can be found by, besides its name. */
  words: string;
}

export const PLACES: readonly Place[] = [
  {
    id: "kebnekaise", name: "Kebnekaise", sami: "Giebmegáisi", standard: 9,
    routes: [{ id: "keb-vastra", slug: "vastra", km: 8.7, climb: 1600 }, { id: "keb-ostra", slug: "ostra", km: 6.9, climb: 1400 }],
    view: { x: -100, y: 100, scale: 225, soft: 110, calm: 54, levels: [1150, 1500, 1800], close: 2600, step: 70 },
    peaks: [{ name: "Sydtoppen", x: -1891, y: 1099 }, { name: "Nordtoppen", x: -1397, y: 1555 }, { name: "Tolpagorni", sami: "Duolbagorni", x: -1980, y: -1995 }, { name: "Vierranvárri", x: -2649, y: -942 }, { name: "Tarfalatjårro", sami: "Darfálčorru", x: 3793, y: 2526 }, { name: "Singitjåkka", sami: "Siŋŋičohkka", x: -3271, y: -3445 }, { name: "Kaskasatjåkka", sami: "Gaskasčohkka", x: 886, y: 5707 }],
    words: "giebmegáisi giebnegáisi sverige sydtoppen nordtoppen vierranvárri kaffedalen lappland fjällen",
  },
  {
    id: "kungsleden", name: "Kungsleden", standard: 4,
    routes: [{ id: "kungsleden", slug: "abisko-nikkaluokta", km: 102.7, climb: 1200 }],
    view: { x: 0, y: -1500, scale: 1350, soft: 620, calm: 330, levels: [900, 1250, 1580], close: 2400, step: 200 },
    peaks: [{ name: "Kebnekaise", x: -4786, y: -22592 }, { name: "Sälka", x: -19926, y: -19125 }, { name: "Kåtotjåkka", x: -394, y: 4547 }, { name: "Sielmatjåkka", x: -7595, y: -7037 }, { name: "Pallentjåkka", x: 7518, y: 16040 }, { name: "Tjäktjatjåkka", x: -13319, y: -9748 }],
    words: "abisko nikkaluokta alesjaure tjäktja sälka singi lappland fjällen dag hammarskjöldsleden sverige",
  },
  {
    id: "galdhopiggen", name: "Galdhøpiggen", standard: 19,
    routes: [{ id: "galdhopiggen", slug: "spiterstulen", km: 6.1, climb: 1400 }],
    view: { x: 0, y: -100, scale: 188, soft: 100, calm: 50, levels: [1500, 1900, 2200], close: 2600, step: 70 },
    peaks: [{ name: "Galdhøpiggen", x: -2433, y: 654 }, { name: "Galdhøe", x: -2118, y: 2133 }, { name: "Svellnose", x: -1081, y: 338 }, { name: "Store Tverråtinden", x: -3005, y: -1717 }, { name: "Styggehøe", x: -1148, y: -4379 }],
    words: "norge spiterstulen jotunheimen lom juvasshytta",
  },
  {
    id: "stadjan", name: "Städjan", standard: 2,
    routes: [{ id: "stadjan", slug: "nipfjallet", km: 6.6, climb: 250 }, { id: "stadjan-lillnipen", slug: "lillnipen", km: 7.3, climb: 250 }],
    view: { x: 0, y: 150, scale: 205, soft: 70, calm: 45, levels: [780, 900, 1010], close: 2600, step: 30 },
    peaks: [{ name: "Städjan", x: 793, y: -2279 }, { name: "Lillnipen", x: -881, y: 2973 }, { name: "Nipfjället", x: -2555, y: 2116 }],
    words: "nipfjället lillnipen idre dalarna sverige fjällen",
  },
  {
    id: "treparksmotet", name: "Treparksmötet", standard: 11,
    routes: [{ id: "treparksmotet", slug: "ritsem", km: 14.0, climb: 250 }],
    view: { x: 0, y: 100, scale: 385, soft: 170, calm: 90, levels: [830, 1230, 1640], close: 2300, step: 100 },
    peaks: [{ name: "Akka", x: 5405, y: -916 }, { name: "Gisuris", x: -2104, y: -8746 }, { name: "Nijak", x: 5353, y: -10223 }],
    words: "akka áhkká ritsem änonjálmme sarek padjelanta stora sjöfallet laponia gisuris kisuris padjelantaleden lappland nationalpark sverige fjällen",
  },
  {
    id: "sonfjallet", name: "Sonfjället", standard: 28,
    routes: [{ id: "sonfjallet", slug: "lillfjallet", km: 1.2, climb: 250 }],
    view: { x: 0, y: 0, scale: 218, soft: 85, calm: 45, levels: [830, 1010, 1150], close: 1500, step: 40 },
    peaks: [{ name: "Högfjället", x: 778, y: 12 }, { name: "Lillfjället", x: 1217, y: 3157 }, { name: "Gråsidan", x: -2079, y: -514 }, { name: "Valmfjället", x: -760, y: 817 }, { name: "Korpflyet", x: 537, y: -3757 }, { name: "Medstöten", x: -1231, y: -2654 }],
    words: "sånfjället lillfjället högfjället nyvallen härjedalen hede björn nationalpark sverige fjällen",
  },
  // The whole of Kungsleden, in its four parts.
  {
    id: "kungsleden-1", part: true, name: "Abisko – Vakkotavare", standard: 4,
    routes: [{ id: "kungsleden-1", slug: "hela", km: 105.9 }],
    view: { x: 0, y: 0, scale: 2200, soft: 900, calm: 530, levels: [900, 1180, 1480], close: 3400, step: 200 },
    peaks: [{ name: "Kebnekaise", x: 3286, y: -7689 }, { name: "Sälka", x: -11852, y: -4288 }, { name: "Kåtotjåkka", x: 7666, y: 19507 }],
    words: "kungsleden sverige lappland fjällen alesjaure tjäktja sälka singi kaitumjaure teusajaure",
  },
  {
    id: "kungsleden-2", part: true, name: "Saltoluokta – Kvikkjokk", standard: 9,
    routes: [{ id: "kungsleden-2", slug: "hela", km: 71.1 }],
    view: { x: 0, y: 0, scale: 1300, soft: 540, calm: 320, levels: [780, 1080, 1420], close: 3400, step: 150 },
    peaks: [{ name: "Skierffe", x: 3759, y: -939 }, { name: "Bårddetjåhkkå", x: -22579, y: -1213 }, { name: "Gådoktjåhkkå", x: -12796, y: 4712 }, { name: "Tjahkelij", x: 4064, y: -5616 }],
    words: "kungsleden sverige lappland fjällen sitojaure aktse rapadalen sarek pårte",
  },
  {
    id: "kungsleden-3", part: true, name: "Kvikkjokk – Ammarnäs", standard: 19,
    routes: [{ id: "kungsleden-3", slug: "hela", km: 183.1 }],
    view: { x: 0, y: 0, scale: 2850, soft: 1150, calm: 690, levels: [660, 860, 1090], close: 3000, step: 150 },
    peaks: [{ name: "Pieljekaise", x: 2082, y: -13364 }, { name: "Staika", x: 7983, y: 60144 }, { name: "Norra Fierrás", x: -42285, y: 7564 }],
    words: "kungsleden sverige lappland fjällen vuonatjviken jäkkvik adolfström polcirkeln",
  },
  {
    id: "kungsleden-4", part: true, name: "Ammarnäs – Hemavan", standard: 28,
    routes: [{ id: "kungsleden-4", slug: "hela", km: 79.4 }],
    view: { x: 0, y: 0, scale: 1650, soft: 680, calm: 400, levels: [740, 900, 1130], close: 3000, step: 100 },
    peaks: [{ name: "Norra Sytertoppen", x: -17314, y: -1045 }, { name: "Ammarfjället", x: 1691, y: 20453 }, { name: "Stuor-Ájgart", x: 14272, y: 5334 }, { name: "Ryfjället", x: -2124, y: -29708 }],
    words: "kungsleden sverige lappland fjällen aigert serve tärnasjö syter viterskalet",
  },
];

export const WALL = PLACES.filter((p) => !p.part);
export const placeOf = (id: string | undefined) => PLACES.find((p) => p.id === id);

export const grids = (id: PlaceId) => data.places[id] as unknown as { origin: [number, number]; near: GridInfo; far: GridInfo };
/** Borders of national parks, from the point where they meet and out; most places have none. */
export const bordersOf = (id: PlaceId) => ((data.borders as Record<string, unknown>)[id] ?? []) as Point[][];
export const routePoints = (id: RouteId) => data.routes[id] as unknown as Point[];

/** What the print of all national parks can be found by. */
export const PARKS_WORDS = "sveriges alla nationalparker national parks of sweden karta";
export const plain = (s: string) => s.toLowerCase().normalize("NFD").replace(/\p{M}/gu, "").replace(/ø/g, "o");
export const matches = (text: string, query: string) => { const words = plain(query).split(/\s+/).filter(Boolean), all = plain(text); return words.length > 0 && words.every((w) => all.includes(w)); };
/** Every word has to be there, with or without its dots and rings. Parts of a trail come last, and only when something is looked for. */
export function findPlaces(query: string): Place[] {
  const words = plain(query).split(/\s+/).filter(Boolean);
  return (words.length ? PLACES : WALL).filter((p) => { const text = plain(`${p.name} ${p.words}`); return words.every((w) => text.includes(w)); });
}
