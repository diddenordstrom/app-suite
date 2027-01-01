import { gunzipSync } from "node:zlib";
import type { Place } from "../shared/places";

/*
 * How bright the night sky is over a place, from David Lorenz's light pollution atlas (djlorenz.github.io/astronomy/lp),
 * which is worked out from a year of satellite pictures. It comes as squares of five degrees. It changes once a year, so
 * an answer is kept for as long as the server runs, and the square itself is not.
 */
const YEAR = 2025, SIDE = 600, PER_DEGREE = 120;
const RETRY_MS = 3600_000, MANY = 200;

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

export function createLight(base: string, { fetch: ask = fetch, now = Date.now }: { fetch?: typeof fetch; now?: () => number } = {}) {
  const kept = new Map<string, { ratio: number | null; next: number; busy?: Promise<void> }>();
  async function load(place: Place): Promise<number> {
    const { file, ix, iy } = squareOf(place), r = await ask(`${base}/astronomy/binary_tiles/${YEAR}/${file}`, { signal: AbortSignal.timeout(15_000) });
    if (!r.ok) throw new Error(`no square (${r.status})`);
    return ratioAt(new Int8Array(gunzipSync(Buffer.from(await r.arrayBuffer()), { maxOutputLength: 1024 * 1024 })), ix, iy);
  }
  /** Null when it is not known. */
  return async function light(place: Place): Promise<number | null> {
    const k = kept.get(place.id) ?? { ratio: null, next: 0 };
    kept.delete(place.id); kept.set(place.id, k);
    if (kept.size > MANY) kept.delete(kept.keys().next().value!);
    if (k.ratio === null && now() >= k.next) k.busy ??= load(place).then((v) => { k.ratio = v; }, (e: Error) => { k.next = now() + RETRY_MS; console.warn(`light over ${place.id}: ${e.message}`); }).finally(() => { k.busy = undefined; });
    if (k.busy) await k.busy;
    return k.ratio;
  };
}
export type GetLight = ReturnType<typeof createLight>;
