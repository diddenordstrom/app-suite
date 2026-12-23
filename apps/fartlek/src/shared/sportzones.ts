import { sampleSecs, zonesFromLthr, type ZoneSecs } from "./zones";
import { pick } from "./zonebounds";
import type { PaceZoneBounds, PowerZoneBounds, Stream, SwimLength, ZoneBounds } from "./types";
import { powerZoneOf } from "./power";
import { paceZoneOf } from "./pacezones";

export * from "./zonebounds";

/* Zones for the bike and the pool, from the sport's own threshold (docs/decisions/fartlek-triathlon.md). The runner's own bounds always win. */

/** Heart-rate zones at running's shares of the sport's own threshold heart rate. */
export const sportHrZonesIn = (own: ZoneBounds | null, hr: number | null | undefined) => pick(own, hr, zonesFromLthr);

/** The three bands a swimmer reads: easy is `easyFrom` and slower, fast is under `fastUnder`, threshold is between. s per 100 m. */
export const swimBands = (b: PaceZoneBounds): { easyFrom: number; fastUnder: number } => ({ easyFrom: b[1], fastUnder: b[3] });

/** How far the bounds move with a new threshold, smallest and largest: "Zonerna flyttas 4–7 W". */
export function zoneShift(from: readonly number[], to: readonly number[]): { min: number; max: number } {
  const d = to.map((v, i) => v - from[i]).sort((a, b) => Math.abs(a) - Math.abs(b));
  return { min: d[0], max: d[d.length - 1] };
}

/** Seconds in each power zone of a ride. Coasting (0 W) is zone 1, unlike a run's, so the zones add up to the ride. */
export function bikeZoneSecs(s: Stream, b: PowerZoneBounds): ZoneSecs {
  const out: ZoneSecs = [0, 0, 0, 0, 0];
  s.t.forEach((_, i) => { const w = s.power?.[i]; if (w != null && w >= 0) out[powerZoneOf(w, b)] += sampleSecs(s.t, i); });
  return out;
}

/** Seconds swum in each pace zone of a pool swim, length by length; rests count in none. Null in open water, where the pace can't be trusted. */
export function swimZoneSecs(swim: { poolM: number | null; lengths: SwimLength[] }, b: PaceZoneBounds): ZoneSecs | null {
  const active = swim.lengths.filter((l) => l.active && l.durationS > 0);
  if (!swim.poolM || !active.length) return null;
  const out: ZoneSecs = [0, 0, 0, 0, 0];
  for (const l of active) out[paceZoneOf(Math.round((l.durationS / swim.poolM) * 1e4) / 100, b)] += l.durationS;
  return out;
}
