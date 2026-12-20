import type { Activity, Settings, Stream, ZoneBounds } from "./types";

export type ZoneSecs = [number, number, number, number, number];

/** Seconds each sample stands for (gap to the next one, capped so pauses don't count). */
export function sampleSecs(t: number[], i: number): number {
  return i + 1 < t.length ? Math.min(t[i + 1] - t[i], 30) : 5;
}

export function zoneOf(hr: number, b: ZoneBounds): number {
  return hr <= b[0] ? 0 : hr <= b[1] ? 1 : hr <= b[2] ? 2 : hr <= b[3] ? 3 : 4;
}

export function zoneSecsFromStream(s: Stream, b: ZoneBounds): ZoneSecs {
  const out: ZoneSecs = [0, 0, 0, 0, 0];
  s.hr.forEach((hr, i) => { if (hr != null) out[zoneOf(hr, b)] += sampleSecs(s.t, i); });
  return out;
}

/** User zones from the stream when both exist, else the watch's zones from Garmin (D25). */
export function zoneSecsFor(a: Pick<Activity, "zoneSecs">, stream: Stream | null, settings: Pick<Settings, "zones">): ZoneSecs | null {
  if (stream && settings.zones) return zoneSecsFromStream(stream, settings.zones);
  return a.zoneSecs;
}

export function zonesFromMaxHr(maxHr: number): ZoneBounds {
  return [0.6, 0.7, 0.8, 0.9].map((p) => Math.round(maxHr * p)) as ZoneBounds;
}

/**
 * Five running zones from lactate threshold HR, with the threshold inside zone 4 (as the watch's zones and
 * the rest of the app read them): 1 recovery under 80 %, 2 easy 80–89 %, 3 tempo 89–95 %, 4 threshold
 * 95–102 %, 5 over threshold. Friel's 84/89/94/99 % were used before; they belong to his seven zones
 * (threshold starts zone 5a), so with five zones the threshold landed in zone 5.
 */
export const LTHR_ZONE_SHARES = [0.8, 0.89, 0.95, 1.02] as const;
export function zonesFromLthr(lthr: number): ZoneBounds {
  return LTHR_ZONE_SHARES.map((p) => Math.round(lthr * p)) as ZoneBounds;
}

/** Upper bound of zones 1–4 as a share of threshold speed (or critical power): 1 recovery, 2 easy, 3 tempo, 4 threshold, 5 over. */
export const INTENSITY_ZONE_SHARES = [0.78, 0.88, 0.95, 1.02] as const;

/** Share of a run at easy effort that makes it count as an easy run (badge, Easy runs charts, "too fast" notes). */
export const EASY_MIN = 0.8;
export const countsAsEasy = (score: number) => score >= EASY_MIN;

/**
 * Easy score (old "zone 2 score", D26): share of time in zones 1–2. Below easy counts as fine.
 */
export function easyScore(zs: ZoneSecs | null): number | null {
  if (!zs) return null;
  const total = zs.reduce((a, b) => a + b, 0);
  return total ? (zs[0] + zs[1]) / total : null;
}

export function hrHistogram(s: Stream, bin = 5): { bpm: number; secs: number }[] {
  const m = new Map<number, number>();
  s.hr.forEach((hr, i) => {
    if (hr == null) return;
    const k = Math.floor(hr / bin) * bin;
    m.set(k, (m.get(k) ?? 0) + sampleSecs(s.t, i));
  });
  return [...m.entries()].sort((a, b) => a[0] - b[0]).map(([bpm, secs]) => ({ bpm, secs }));
}

export interface Distribution { low: number; mid: number; high: number; total: number }
/** Intensity distribution: zones 1–2 / zone 3 / zones 4–5 as shares of time. */
export function intensityDistribution(list: (ZoneSecs | null)[]): Distribution {
  let low = 0, mid = 0, high = 0;
  for (const z of list) if (z) { low += z[0] + z[1]; mid += z[2]; high += z[3] + z[4]; }
  const total = low + mid + high;
  return total ? { low: low / total, mid: mid / total, high: high / total, total } : { low: 0, mid: 0, high: 0, total: 0 };
}
