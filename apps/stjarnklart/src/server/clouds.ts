import type { CloudsResponse } from "../shared/api";
import type { Place } from "../shared/places";

/*
 * Cloud cover hour by hour from Open-Meteo (free, no key; docs/decisions/stjarnklart.md). It is asked about a
 * town or a square kilometre and never about a person, and everybody in the same place shares one answer.
 */
const KEEP_MS = 30 * 60_000;
/** After a failure it is left alone for a while, and an old answer is used until it is too old to trust. */
const RETRY_MS = 5 * 60_000;
const STALE_MS = 6 * 3600_000;
const DAYS = 8;
/** Places remembered at a time; the ones asked about longest ago go first. */
const MANY = 200;

export function createClouds(base: string, { fetch: ask = fetch, now = Date.now }: { fetch?: typeof fetch; now?: () => number } = {}) {
  const kept = new Map<string, { at: number; triedAt: number; answer: CloudsResponse | null; busy?: Promise<void> }>();
  async function load(place: Place): Promise<CloudsResponse> {
    const q = new URLSearchParams({ latitude: String(place.lat), longitude: String(place.lon), hourly: "cloud_cover", timeformat: "unixtime", timezone: "GMT", past_days: "1", forecast_days: String(DAYS) });
    const r = await ask(`${base}/v1/forecast?${q}`, { headers: { accept: "application/json" }, signal: AbortSignal.timeout(10_000) });
    const b = (await r.json().catch(() => null)) as { hourly?: { time?: unknown; cloud_cover?: unknown } } | null;
    const time = b?.hourly?.time, cover = b?.hourly?.cloud_cover;
    if (!r.ok || !Array.isArray(time) || !Array.isArray(cover) || !time.length || typeof time[0] !== "number") throw new Error(`no cloud cover (${r.status})`);
    return { place: place.id, start: time[0] * 1000, cover: time.map((_, i) => (typeof cover[i] === "number" ? cover[i] : null)) };
  }
  return async function clouds(place: Place): Promise<CloudsResponse> {
    const k = kept.get(place.id) ?? { at: 0, triedAt: 0, answer: null };
    kept.delete(place.id); kept.set(place.id, k);
    if (kept.size > MANY) kept.delete(kept.keys().next().value!);
    const t = now();
    if (t - k.at > KEEP_MS && t - k.triedAt > RETRY_MS) {
      k.busy ??= load(place).then((a) => { k.answer = a; k.at = now(); k.triedAt = 0; }, (e: Error) => { k.triedAt = now(); console.warn(`clouds over ${place.id}: ${e.message}`); }).finally(() => { k.busy = undefined; });
    }
    if (k.busy) await k.busy;
    return k.answer && now() - k.at < STALE_MS ? k.answer : { place: place.id, start: 0, cover: [] };
  };
}
export type GetClouds = ReturnType<typeof createClouds>;
