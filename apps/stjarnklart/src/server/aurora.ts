import type { Kp } from "../shared/rare";

/* The forecast for the earth's magnetic field from NOAA's Space Weather Prediction Center: free, no key, three days ahead. */
const KEEP_MS = 3600_000, RETRY_MS = 15 * 60_000, STALE_MS = 12 * 3600_000;

export function createAurora(base: string, { fetch: ask = fetch, now = Date.now }: { fetch?: typeof fetch; now?: () => number } = {}) {
  let kp: Kp = [], at = 0, next = 0, busy: Promise<void> | null = null;
  async function load() {
    const r = await ask(`${base}/products/noaa-planetary-k-index-forecast.json`, { signal: AbortSignal.timeout(10_000) });
    const rows = (await r.json().catch(() => null)) as { time_tag?: unknown; kp?: unknown }[] | null;
    if (!r.ok || !Array.isArray(rows)) throw new Error(`no forecast (${r.status})`);
    // Their times are in UTC without saying so.
    const read = rows.flatMap((x): [number, number][] => { const t = Date.parse(`${String(x?.time_tag)}Z`), v = Number(x?.kp); return Number.isFinite(t) && Number.isFinite(v) && v >= 0 && v <= 9 ? [[t, v]] : []; });
    if (!read.length) throw new Error("an empty forecast");
    kp = read.filter(([t]) => t > now() - 864e5); at = now();
  }
  return async function aurora(): Promise<Kp> {
    if (now() >= next) busy ??= load().then(() => { next = now() + KEEP_MS; }, (e: Error) => { next = now() + RETRY_MS; console.warn(`northern lights: ${e.message}`); }).finally(() => { busy = null; });
    if (busy) await busy;
    return now() - at < STALE_MS ? kp : [];
  };
}
export type GetAurora = ReturnType<typeof createAurora>;
