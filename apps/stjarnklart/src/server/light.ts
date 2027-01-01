import { gunzipSync } from "node:zlib";
import type { Place } from "../shared/places";
import type { Ring } from "../shared/spots";
import land from "./land.json";

/*
 * How bright the night sky is over a place, from David Lorenz's light pollution atlas (djlorenz.github.io/astronomy/lp),
 * which is worked out from a year of satellite pictures. It comes as squares of five degrees. It changes once a year, so
 * an answer is kept for as long as the server runs.
 */
const YEAR = 2025, SIDE = 600, PER_DEGREE = 120;
const RETRY_MS = 3600_000, MANY = 200;
/** Unpacked squares kept for a while, a third of a megabyte each: a search around a place asks the same ones over and over. */
const SQUARES = 6;

/** Which square, and where in it. */
export function squareOf({ lat, lon }: { lat: number; lon: number }) {
  const x = (((lon + 180) % 360) + 360) % 360, y = lat + 65, col = Math.floor(x / 5), row = Math.floor(y / 5);
  const at = (v: number, n: number) => Math.min(SIDE, Math.max(1, Math.round(PER_DEGREE * (v - 5 * n) + 0.5)));
  return { file: `binary_tile_${col + 1}_${row + 1}.dat.gz`, ix: at(x, col), iy: at(y, row) };
}
/** The corner is whole, in two bytes; each point after it is the change from the one before, up the side and then along. */
export function ratioAt(square: Int8Array, ix: number, iy: number): number {
  if (square.length < SIDE * SIDE + 1) throw new Error("not a square of the atlas");
  let v = 128 * square[0]! + square[1]!;
  for (let i = 1; i < iy; i++) v += square[SIDE * i + 1]!;
  for (let i = 1; i < ix; i++) v += square[SIDE * (iy - 1) + 1 + i]!;
  return Math.max(0, (5 / 195) * (Math.exp(0.0195 * v) - 1));
}

export function createAtlas(base: string, ask: typeof fetch = fetch) {
  const squares = new Map<string, Promise<Int8Array>>();
  const load = async (file: string) => {
    const r = await ask(`${base}/astronomy/binary_tiles/${YEAR}/${file}`, { signal: AbortSignal.timeout(15_000) });
    if (!r.ok) throw new Error(`no square (${r.status})`);
    return new Int8Array(gunzipSync(Buffer.from(await r.arrayBuffer()), { maxOutputLength: 1024 * 1024 }));
  };
  return async function ratio(at: { lat: number; lon: number }): Promise<number> {
    const { file, ix, iy } = squareOf(at);
    let square = squares.get(file);
    if (!square) {
      square = load(file);
      squares.set(file, square);
      square.catch(() => squares.delete(file));
      if (squares.size > SQUARES) squares.delete(squares.keys().next().value!);
    }
    return ratioAt(await square, ix, iy);
  };
}
export type Atlas = ReturnType<typeof createAtlas>;

/** One answer for each place, asked for once; `empty` until it is known. */
function kept<T>(what: string, empty: T, find: (place: Place) => Promise<T>, now: () => number) {
  const all = new Map<string, { value: T; known: boolean; next: number; busy?: Promise<void> }>();
  return async (place: Place): Promise<T> => {
    const k = all.get(place.id) ?? { value: empty, known: false, next: 0 };
    all.delete(place.id); all.set(place.id, k);
    if (all.size > MANY) all.delete(all.keys().next().value!);
    if (!k.known && now() >= k.next) k.busy ??= find(place).then((v) => { k.value = v; k.known = true; }, (e: Error) => { k.next = now() + RETRY_MS; console.warn(`${what} ${place.id}: ${e.message}`); }).finally(() => { k.busy = undefined; });
    if (k.busy) await k.busy;
    return k.value;
  };
}

/** Null when it is not known. */
export const createLight = (atlas: Atlas, { now = Date.now }: { now?: () => number } = {}) => kept<number | null>("light over", null, atlas, now);
export type GetLight = ReturnType<typeof createLight>;

/** From Natural Earth's coasts and lakes, in squares of a twentieth of a degree: coarse, but it keeps people out of the large lakes and the sea. */
export function onLand(lat: number, lon: number): boolean {
  const runs = land.rows[Math.floor((lat - land.lat) / land.step)];
  let x = Math.floor((lon - land.lon) / land.step), dry = false;
  if (runs === undefined || x < 0) return false;
  for (const n of runs.split(" ")) { if (x < Number(n)) return dry; x -= Number(n); dry = !dry; }
  return false;
}
const RINGS = [5, 10, 15, 20, 30, 40], WAYS = 8, KM_PER_DEGREE = 111.2;
/**
 * Which way it gets darker, ring by ring. Each way is judged by the middle one of many points over land and not by its
 * darkest: nobody knows if there is a road to a point, but a direction can be looked along on a map.
 */
export function createNearby(atlas: Atlas, { now = Date.now, dry = onLand }: { now?: () => number; dry?: typeof onLand } = {}) {
  return kept<Ring[]>("darker near", [], async (place) => {
    const out: Ring[] = [];
    for (const km of RINGS) {
      let top: Ring | null = null;
      for (let w = 0; w < WAYS; w++) {
        const az = (w * 360) / WAYS, found: number[] = [];
        let asked = 0;
        for (const turn of [-16, -8, 0, 8, 16]) for (const off of [-0.2, 0, 0.2]) {
          const a = ((az + turn) * Math.PI) / 180, d = km * (1 + off), lat = place.lat + (Math.cos(a) * d) / KM_PER_DEGREE, lon = place.lon + (Math.sin(a) * d) / (KM_PER_DEGREE * Math.cos((place.lat * Math.PI) / 180));
          asked++;
          if (dry(lat, lon)) found.push(await atlas({ lat, lon }));
        }
        if (found.length < asked / 2) continue;
        const ratio = found.sort((a, b) => a - b)[found.length >> 1]!;
        if (!top || ratio < top.ratio) top = { km, az, ratio };
      }
      if (top) out.push(top);
    }
    return out;
  }, now);
}
export type GetNearby = ReturnType<typeof createNearby>;
