/*
 * Utveckling's Fördelning card (docs/decisions/fartlek-ramp-monotony.md): five zone durations in, three zones, the
 * polarization index and a name out. Written on durations, not on heart rate, so pace-zone or power-zone seconds feed it
 * the same way.
 */

/** Time in each of five zones, any unit (seconds). */
export type ZoneDurations = readonly [number, number, number, number, number];

/** Shares of the time (0–1) in easy (Z1+Z2), mid (Z3) and hard (Z4+Z5). */
export interface ThreeZones { easy: number; mid: number; hard: number }

export type DistributionKind = "pyramidal" | "polarized" | "threshold" | "mixed";

export interface Distribution extends ThreeZones {
  /** Total of the five durations. */
  total: number;
  /** Treff et al. 2019; null when mid or hard is 0. */
  pi: number | null;
  kind: DistributionKind;
}

/** The PI at and under which a week is not called polarized. */
export const POLARIZED_PI = 2;

/** Easy, mid and hard as shares of the time; null without time. */
export function threeZones(z: ZoneDurations): (ThreeZones & { total: number }) | null {
  const total = z.reduce((a, b) => a + b, 0);
  if (!(total > 0)) return null;
  return { easy: (z[0] + z[1]) / total, mid: z[2] / total, hard: (z[3] + z[4]) / total, total };
}

/** Polarization index (Treff et al. 2019): log10(easy ÷ mid × hard × 100) on shares as fractions. Undefined when mid or hard is 0. */
export function polarizationIndex(s: ThreeZones): number | null {
  if (!(s.mid > 0) || !(s.hard > 0) || !(s.easy > 0)) return null;
  return Math.log10((s.easy / s.mid) * s.hard * 100);
}

/**
 * Pyramidal: easy > mid > hard. Polarized: easy > hard > mid with an index over 2,0. Mostly threshold: mid is the biggest
 * of the three. Anything else is mixed (a neutral word, not a verdict).
 */
export function classifyDistribution(s: ThreeZones): DistributionKind {
  const pi = polarizationIndex(s);
  if (s.easy > s.mid && s.mid > s.hard) return "pyramidal";
  if (s.easy > s.hard && s.hard > s.mid && pi != null && pi > POLARIZED_PI) return "polarized";
  if (s.mid > s.easy && s.mid > s.hard) return "threshold";
  return "mixed";
}

/** Everything the card says from five zone durations; null without time. */
export function distributionOf(z: ZoneDurations): Distribution | null {
  const s = threeZones(z);
  if (!s) return null;
  return { ...s, pi: polarizationIndex(s), kind: classifyDistribution(s) };
}
