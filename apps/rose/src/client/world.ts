/** What a place of one's own is made of, fetched from open sources by the browser itself: names, heights and trails. */
import type { Point } from "@/shared/draw";
import { autoView, type Auto } from "@/shared/auto";
import { fromFlat, gridFor, gridFrom, TILE, tilesFor, toFlat, zoomFor, type Spot } from "@/shared/geo";
import type { Grid } from "@/shared/heights";
import type { Peak } from "@/shared/names";
import { PAGE } from "@/shared/print";
import { SCALES } from "@/shared/ranges";
import { LAND, LAND_MIDDLE, MIDDLE } from "@/shared/scene";
import { lang, t } from "./i18n";

const HEIGHTS = "https://s3.amazonaws.com/elevation-tiles-prod/terrarium";
const tiles = new Map<string, Promise<Float32Array>>();

async function tile(zoom: number, at: string): Promise<Float32Array> {
  const res = await fetch(`${HEIGHTS}/${zoom}/${at}.png`);
  if (!res.ok) throw new Error(`heights: ${res.status}`);
  // The colours are numbers, so nothing may be made of them on the way.
  const image = await createImageBitmap(await res.blob(), { colorSpaceConversion: "none", premultiplyAlpha: "none" });
  const canvas = Object.assign(document.createElement("canvas"), { width: TILE, height: TILE }), c = canvas.getContext("2d", { willReadFrequently: true });
  if (!c) throw new Error("no canvas");
  c.drawImage(image, 0, 0);
  const d = c.getImageData(0, 0, TILE, TILE).data, out = new Float32Array(TILE * TILE);
  for (let i = 0; i < out.length; i++) out[i] = d[i * 4] * 256 + d[i * 4 + 1] + d[i * 4 + 2] / 256 - 32768;
  return out;
}
async function heights(mid: Spot, scale: number, page: { w: number; h: number }, middle: Point, per: number): Promise<Grid> {
  const info = gridFor(scale, page, middle, per), zoom = zoomFor(mid.lat, info.cell), got = new Map<string, Float32Array>();
  await Promise.all(tilesFor(info, mid, zoom).map(async (at) => {
    const key = `${zoom}/${at}`;
    let one = tiles.get(key);
    if (!one) {
      tiles.set(key, (one = tile(zoom, at)));
      one.catch(() => tiles.delete(key));
      // Enough for going back and forth, without filling a phone's memory.
      if (tiles.size > 120) tiles.delete(tiles.keys().next().value!);
    }
    got.set(at, await one);
  }));
  return gridFrom(info, mid, zoom, got);
}

export interface OwnGround extends Auto { grid: Grid }
export async function ownGround(mid: Spot, scale: number): Promise<OwnGround> {
  const grid = await heights(mid, scale, PAGE, MIDDLE, 8);
  return { grid, ...autoView(grid, scale) };
}
export const ownLand = (mid: Spot, scale: number) => heights(mid, scale, LAND, LAND_MIDDLE, 1.9);

// ---------- names ----------
export interface Found { key: string; name: string; where: string; lat: number; lon: number; scale: number }
interface Hit { place_id: number; lat: string; lon: string; name: string; display_name: string; category: string; type: string; boundingbox: [string, string, string, string]; address?: Record<string, string> }
/** What is most likely meant comes first: a mountain before a park, and a park before a street. */
const rank = (h: Hit) => (h.category === "natural" ? 0 : h.type === "national_park" || h.type === "island" || h.type === "forest" || h.type === "protected_area" ? 1 : h.category === "boundary" || h.category === "place" ? 2 : 3);

/** A place written as it stands in a map app, "63.0203, 12.1980". */
export function coordinates(query: string): Spot | null {
  const m = /^\s*(-?\d{1,2}(?:\.\d+)?)\s*[,; ]\s*(-?\d{1,3}(?:\.\d+)?)\s*$/.exec(query), lat = Number(m?.[1]), lon = Number(m?.[2]);
  return m && Math.abs(lat) <= 80 && Math.abs(lon) <= 180 ? { lat, lon } : null;
}

/** Asks once for each search, never while somebody types: the server is run by volunteers. */
export async function search(query: string): Promise<Found[]> {
  const spot = coordinates(query);
  if (spot) return [{ key: "spot", name: t("own.nameless"), where: `${spot.lat}, ${spot.lon}`, ...spot, scale: 230 }];
  const res = await fetch(`https://nominatim.openstreetmap.org/search?${new URLSearchParams({ q: query, format: "jsonv2", limit: "15", addressdetails: "1", "accept-language": `${lang},en` })}`);
  if (!res.ok) throw new Error(`search: ${res.status}`);
  const hits = ((await res.json()) as Hit[]).filter((h) => h.name);
  const seen = new Set<string>();
  return hits.sort((a, b) => rank(a) - rank(b)).map((h) => {
    const [s, n, w, e] = h.boundingbox.map(Number), lat = Number(h.lat), lon = Number(h.lon), tall = (n - s) * 111412, wide = (e - w) * 111320 * Math.cos((lat * Math.PI) / 180);
    const small = Math.max(tall, wide) < 4000, a = h.address ?? {};
    return {
      key: String(h.place_id), name: h.name, where: [a.county ?? a.state ?? a.region, a.country].filter(Boolean).join(", "),
      lat: small ? lat : (s + n) / 2, lon: small ? lon : (w + e) / 2,
      scale: Math.round(small ? 230 : Math.min(SCALES.most, Math.max(SCALES.least, wide / 36, tall / 42))),
    };
  }).filter((f) => { const same = `${f.name} ${f.where}`; if (seen.has(same)) return false; seen.add(same); return true; }).slice(0, 6);
}

// ---------- trails ----------
/** A trail as far as it is in the picture, in metres from the middle. */
export interface OwnTrail { slug: string; name: string; km: number; lines: Point[][] }
const OVERPASS = ["https://overpass-api.de/api/interpreter", "https://overpass.kumi.systems/api/interpreter"], MARKED = "https://hiking.waymarkedtrails.org/api/v1";
interface Piece { type: string; id: number; tags?: Record<string, string>; geometry?: ({ lat: number; lon: number } | null)[]; members?: { type: string; geometry?: ({ lat: number; lon: number } | null)[] }[] }

const long = (line: readonly Point[]) => line.reduce((sum, p, i) => sum + (i ? Math.hypot(p[0] - line[i - 1][0], p[1] - line[i - 1][1]) : 0), 0);
/** Pieces that begin where others end, joined to as few as can be. */
export function joined(pieces: readonly Point[][]): Point[][] {
  const left = pieces.filter((p) => p.length > 1).map((p) => [...p]), near = (a: Point, b: Point) => Math.hypot(a[0] - b[0], a[1] - b[1]) < 2, out: Point[][] = [];
  while (left.length) {
    let line = left.shift()!;
    for (let i = 0; i < left.length;) {
      const p = left[i], a = line[0], b = line[line.length - 1];
      const next = near(b, p[0]) ? [...line, ...p.slice(1)] : near(b, p[p.length - 1]) ? [...line, ...[...p].reverse().slice(1)] : near(a, p[p.length - 1]) ? [...p, ...line.slice(1)] : near(a, p[0]) ? [...[...p].reverse(), ...line.slice(1)] : null;
      if (next) { line = next; left.splice(i, 1); i = 0; } else i++;
    }
    out.push(line);
  }
  return out;
}

type Box = readonly [south: number, west: number, north: number, east: number];
const written = (box: Box) => box.map((v) => v.toFixed(5)).join(",");
const askTrails = (box: Box) => { const b = written(box); return `[out:json][timeout:20];(relation[route~"^(hiking|foot)$"](${b});way[highway=path][name](${b}););out geom(${b});`; };
async function overpass<T>(server: string, ask: string, wait: number): Promise<T[]> {
  const res = await fetch(server, { method: "POST", body: new URLSearchParams({ data: ask }), signal: AbortSignal.timeout(wait) });
  if (!res.ok) throw new Error(`trails: ${res.status}`);
  return ((await res.json()) as { elements: T[] }).elements;
}

const WORLD = 20037508.34;
interface Marked { id: number; type: string; name?: string; ref?: string; itinerary?: string[] | null }
/** Every line in an answer, wherever it stands: a trail there is made of trails, which are made of ways. */
function linesIn(o: unknown): [number, number][][] {
  if (Array.isArray(o)) return o.flatMap(linesIn);
  if (!o || typeof o !== "object") return [];
  const g = o as { type?: string; coordinates?: unknown };
  if (g.type === "LineString") return [g.coordinates as [number, number][]];
  if (g.type === "MultiLineString") return g.coordinates as [number, number][][];
  return Object.values(o).flatMap(linesIn);
}
/** The same trails from another place, for when Overpass has too much to do. It knows fewer paths. */
async function marked([s, w, n, e]: Box): Promise<Piece[]> {
  const up = (lat: number) => (Math.log(Math.tan(((90 + lat) * Math.PI) / 360)) * WORLD) / Math.PI, across = (lon: number) => (lon * WORLD) / 180;
  const get = async (path: string) => { const res = await fetch(`${MARKED}/${path}`, { signal: AbortSignal.timeout(12_000) }); if (!res.ok) throw new Error(`trails: ${res.status}`); return res.json() as Promise<unknown>; };
  const { results } = (await get(`list/by_area?bbox=${[across(w), up(s), across(e), up(n)].map((v) => v.toFixed(0)).join(",")}&limit=10`)) as { results: Marked[] };
  const all = await Promise.allSettled(results.filter((r) => r.type === "relation").map(async (r): Promise<Piece> => ({
    type: "relation", id: r.id, tags: { name: r.name ?? r.itinerary?.join(" – ") ?? r.ref ?? "" },
    members: linesIn(((await get(`details/relation/${r.id}`)) as { route?: unknown }).route).map((l) => ({ type: "way", geometry: l.map(([x, y]) => ({ lon: (x / WORLD) * 180, lat: (Math.atan(Math.exp((y / WORLD) * Math.PI)) * 360) / Math.PI - 90 })) })),
  })));
  return all.flatMap((r) => (r.status === "fulfilled" ? [r.value] : []));
}

/** What of the ground is in the picture. */
function around(mid: Spot, scale: number) {
  const reach = { x: 22 * scale, up: 25 * scale, down: 24 * scale };
  const corners = [fromFlat(mid, -reach.x, reach.up), fromFlat(mid, reach.x, reach.up), fromFlat(mid, -reach.x, -reach.down), fromFlat(mid, reach.x, -reach.down)];
  const lat = corners.map((c) => c.lat), lon = corners.map((c) => c.lon), box: Box = [Math.min(...lat), Math.min(...lon), Math.max(...lat), Math.max(...lon)];
  return { reach, box };
}

/** The marked trails in the picture. First the one with most of its way close to the middle, for that is what was looked for. */
export async function trails(mid: Spot, scale: number): Promise<OwnTrail[]> {
  const { reach, box } = around(mid, scale), ask = askTrails(box);
  let pieces: Piece[] | null = null;
  for (const from of [() => overpass<Piece>(OVERPASS[0], ask, 9_000), () => marked(box), () => overpass<Piece>(OVERPASS[1], ask, 20_000)]) {
    try { pieces = await from(); break; } catch { /* the next one */ }
  }
  if (!pieces) throw new Error("no trails");
  const flat = (g: Piece["geometry"]) => {
    const parts: Point[][] = [[]];
    // What is outside the box comes as nothing, and there a line ends.
    for (const p of g ?? []) if (p) { const at = toFlat(mid, p.lon, p.lat); if (Math.abs(at[0]) < reach.x && at[1] < reach.up && at[1] > -reach.down) parts[parts.length - 1].push(at); else parts.push([]); } else parts.push([]);
    return parts.filter((p) => p.length > 1);
  };
  const all = new Map<string, { slug: string; name: string; pieces: Point[][] }>();
  for (const e of pieces) {
    const g = e.tags ?? {}, name = (g.name ?? (g.from && g.to ? `${g.from} – ${g.to}` : g.ref ? g.ref : "")).trim();
    if (!name) continue;
    const parts = e.type === "relation" ? (e.members ?? []).filter((m) => m.type === "way").flatMap((m) => flat(m.geometry)) : flat(e.geometry), had = all.get(name.toLowerCase());
    // The same trail is often there both as a whole and in pieces; the whole comes first.
    if (had) { if (e.type === "way" && had.slug.startsWith("w")) had.pieces.push(...parts); }
    else all.set(name.toLowerCase(), { slug: `${e.type[0]}${e.id}`, name, pieces: parts });
  }
  return [...all.values()].map(({ slug, name, pieces }) => { const lines = joined(pieces); return { slug, name, lines, km: lines.reduce((s, l) => s + long(l), 0) / 1000, near: lines.reduce((s, l) => s + long(l.filter((p) => Math.hypot(p[0], p[1]) < scale * 13)), 0) }; })
    .filter((x) => x.km * 1000 > scale * 3).sort((a, b) => b.near - a.near || b.km - a.km).slice(0, 12).map(({ slug, name, km, lines }) => ({ slug, name, km, lines }));
}

// ---------- peaks ----------
interface Top { lat: number; lon: number; tags: Record<string, string> }
/** The same peaks from the server for names, which gives forty at most, for when Overpass has too much to do. */
async function topsByName([s, w, n, e]: Box): Promise<Top[]> {
  const res = await fetch(`https://nominatim.openstreetmap.org/search?${new URLSearchParams({ q: "[natural=peak]", viewbox: [w, n, e, s].map((v) => v.toFixed(5)).join(","), bounded: "1", format: "jsonv2", limit: "40", extratags: "1", "accept-language": `${lang},en` })}`, { signal: AbortSignal.timeout(12_000) });
  if (!res.ok) throw new Error(`peaks: ${res.status}`);
  return ((await res.json()) as { lat: string; lon: string; name: string; extratags?: Record<string, string> | null }[]).filter((h) => h.name).map((h) => ({ lat: Number(h.lat), lon: Number(h.lon), tags: { name: h.name, ele: h.extratags?.ele ?? "" } }));
}

/** The named peaks in the picture, the highest first; one whose height nobody has written down comes last. Lesser tops right beside a higher one are left out. */
export async function peaks(mid: Spot, scale: number): Promise<Peak[]> {
  const ask = `[out:json][timeout:20];node[natural~"^(peak|volcano)$"][name](${written(around(mid, scale).box)});out 400;`;
  for (const from of [() => overpass<Top>(OVERPASS[0], ask, 9_000), () => topsByName(around(mid, scale).box), () => overpass<Top>(OVERPASS[1], ask, 20_000)]) {
    try {
      const found = await from(), high = (p: Top) => parseFloat(p.tags.ele ?? "") || 0;
      return found.sort((a, b) => high(b) - high(a)).map((p) => { const [x, y] = toFlat(mid, p.lon, p.lat); return { name: p.tags[`name:${lang}`] ?? p.tags.name, x, y }; })
        .reduce<Peak[]>((kept, p) => (kept.some((k) => Math.hypot(k.x - p.x, k.y - p.y) < scale * 3.2) ? kept : [...kept, p]), []);
    } catch { /* the next one */ }
  }
  throw new Error("no peaks");
}
