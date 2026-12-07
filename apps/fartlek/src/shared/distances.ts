/*
 * The half and the marathon: their distances and the one rule that classes a race as either. Every page that treats a
 * race as a half or a marathon (race plan, race phase, Races hints, goal-pace target, needed threshold) reads this.
 * Recognising a race among synced runs (racecheck.ts) and the predictions' marathon band are a different question and
 * keep their own, tighter tolerances, but take the distances from here.
 */

export const HALF_M = 21097.5;
export const MARATHON_M = 42195;
export const HALF_KM = HALF_M / 1000;
export const MARATHON_KM = MARATHON_M / 1000;

/** A race this close (km) to a half or a marathon is planned as one. */
export const RACE_KIND_TOL_KM = 1;

export type RaceKind = "marathon" | "half";

/** Marathon or half within `RACE_KIND_TOL_KM`; null for any other distance. */
export const raceKindOf = (km: number): RaceKind | null =>
  Math.abs(km - MARATHON_KM) <= RACE_KIND_TOL_KM ? "marathon" : Math.abs(km - HALF_KM) <= RACE_KIND_TOL_KM ? "half" : null;
