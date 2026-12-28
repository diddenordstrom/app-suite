/** Whole mountain ranges, to begin from on a page of one's own. The names are keys `range.<id>`, and `range.<id>.in` says where. */
export type RangeId = "skanderna" | "alperna" | "pyreneerna" | "karpaterna" | "kaukasus" | "himalaya" | "klippiga" | "anderna";
export interface Range { id: RangeId; lat: number; lon: number; scale: number }
export const RANGES: readonly Range[] = [
  { id: "skanderna", lat: 64.8, lon: 15.2, scale: 29500 },
  { id: "alperna", lat: 45.9, lon: 10.4, scale: 21500 },
  { id: "pyreneerna", lat: 42.5, lon: 0.6, scale: 10500 },
  { id: "karpaterna", lat: 47, lon: 22.6, scale: 18500 },
  { id: "kaukasus", lat: 42.3, lon: 43.8, scale: 25000 },
  { id: "himalaya", lat: 32.2, lon: 86.5, scale: 74000 },
  { id: "klippiga", lat: 45.5, lon: -112, scale: 56000 },
  { id: "anderna", lat: -22, lon: -68.5, scale: 148000 },
];
/** Metres to a centimetre that a print can have, and up to where trails are looked for. */
export const SCALES = { least: 120, most: 160000, trails: 700 } as const;
