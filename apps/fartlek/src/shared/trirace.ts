import type { RaceLegs } from "./types";

/*
 * A triathlon on the race list (docs/decisions/fartlek-triathlon.md): three legs and two transitions.
 * The legs' sums; nothing here predicts anything.
 */

export const TRI_LEGS = ["swim", "bike", "run"] as const;
export type TriLeg = (typeof TRI_LEGS)[number];

/** The usual distances, in metres (swim, bike, run). */
export const TRI_PRESETS = [
  { key: "sprint", swim: 750, bike: 20000, run: 5000 },
  { key: "olympic", swim: 1500, bike: 40000, run: 10000 },
  { key: "half", swim: 1900, bike: 90000, run: 21100 },
  { key: "full", swim: 3800, bike: 180000, run: 42200 },
] as const;

/** Which preset the legs are, or null. */
export const presetOf = (l: Pick<RaceLegs, TriLeg>) => TRI_PRESETS.find((p) => TRI_LEGS.every((k) => p[k] === l[k].m)) ?? null;

export const triKm = (l: Pick<RaceLegs, TriLeg>): number => (l.swim.m + l.bike.m + l.run.m) / 1000;

/** The whole in seconds when all three legs are given (transitions count where given), else null. */
export function triTotal(legs: Record<TriLeg, number | null>, t1: number | null, t2: number | null): number | null {
  if (TRI_LEGS.some((k) => legs[k] == null)) return null;
  return legs.swim! + legs.bike! + legs.run! + (t1 ?? 0) + (t2 ?? 0);
}

/** What a leg's time means: seconds per 100 m (swim), km/h (bike), seconds per km (run). */
export const legRate = (leg: TriLeg, m: number, s: number): number =>
  leg === "swim" ? s / (m / 100) : leg === "bike" ? m / 1000 / (s / 3600) : s / (m / 1000);

/**
 * A leg's time as typed: `h:mm:ss`, or two parts read as minutes and seconds when the leg could be done that
 * fast, else as hours and minutes (`32:00` for a swim, `1:15` for a bike).
 */
export function parseLegTime(text: string, leg: TriLeg, m: number): number | null {
  const x = text.trim().match(/^(\d{1,3}):([0-5]\d)(?::([0-5]\d))?$/);
  if (!x) return null;
  const [a, b] = [Number(x[1]), Number(x[2])];
  if (x[3] != null) return a * 3600 + b * 60 + Number(x[3]) || null;
  const short = a * 60 + b;
  const rate = short > 0 && m > 0 ? legRate(leg, m, short) : null;
  const possible = rate != null && (leg === "swim" ? rate >= 55 : leg === "run" ? rate >= 150 : rate <= 60);
  return (possible ? short : a * 3600 + b * 60) || null;
}

/** A transition as typed: minutes and seconds. */
export function parseTransition(text: string): number | null {
  const x = text.trim().match(/^(\d{1,2}):([0-5]\d)$/);
  return x ? Number(x[1]) * 60 + Number(x[2]) || null : null;
}
