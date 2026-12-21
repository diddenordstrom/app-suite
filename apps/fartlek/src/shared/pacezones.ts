/**
 * Pace zones (docs/decisions/fartlek-pace-power-zones.md): five zones read like the heart-rate zones, by share of
 * threshold SPEED, so the threshold pace lands in zone 4 as threshold HR does. The same shares serve power
 * zones from critical power.
 */
import { MIN_SPEED, usesGap } from "./bands";
import { INTENSITY_ZONE_SHARES, sampleSecs, type ZoneSecs } from "./zones";
import type { PaceZoneBounds, Stream } from "./types";

export { INTENSITY_ZONE_SHARES };

/**
 * Zone bounds from a threshold pace (s/km): the pace at 78 / 88 / 95 / 102 % of threshold speed, slowest first.
 * Threshold 4:00/km gives 5:08, 4:33, 4:13, 3:55.
 */
export function paceZonesFromThreshold(thresholdPace: number): PaceZoneBounds {
  return INTENSITY_ZONE_SHARES.map((p) => Math.round(thresholdPace / p)) as PaceZoneBounds;
}

/** Zone index 0–4 of a pace (s/km): a pace on a bound belongs to the slower zone, as a heart rate on a bound belongs to the lower one. */
export function paceZoneOf(pace: number, b: PaceZoneBounds): number {
  return pace >= b[0] ? 0 : pace >= b[1] ? 1 : pace >= b[2] ? 2 : pace >= b[3] ? 3 : 4;
}

/**
 * The bounds in use on a date: the runner's own, else from the threshold pace valid on that date; null with neither.
 * `auto` is true when they come from the threshold.
 */
export function paceZonesIn(own: PaceZoneBounds | null, thresholdPace: number | null): { bounds: PaceZoneBounds; auto: boolean } | null {
  if (own) return { bounds: own, auto: false };
  return thresholdPace ? { bounds: paceZonesFromThreshold(thresholdPace), auto: true } : null;
}

/**
 * Seconds in each pace zone of one run, from the stream: grade-adjusted pace when most samples have Garmin's GAP (as the
 * pace bands do), else raw pace. Samples slower than `MIN_SPEED` (standing, pausing) count in no zone; each sample
 * stands for the gap to the next one, capped like the heart-rate zones.
 */
export function paceZoneSecs(s: Stream, b: PaceZoneBounds): ZoneSecs {
  const out: ZoneSecs = [0, 0, 0, 0, 0];
  const gap = usesGap(s);
  s.t.forEach((_, i) => {
    const v = gap ? s.gap![i] ?? s.speed[i] : s.speed[i];
    if (v == null || v < MIN_SPEED) return;
    out[paceZoneOf(1000 / v, b)] += sampleSecs(s.t, i);
  });
  return out;
}

/** Text key part for a bounds list, so a cached row can tell which zones it was computed with. */
export const boundsKey = (b: readonly number[] | null) => (b ? b.join(",") : "");
