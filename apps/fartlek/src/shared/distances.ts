/*
 * The half and the marathon: their distances and the one rule that classes a race as either. Every page that treats a
 * race as a half or a marathon (race plan, race phase, Races hints, goal-pace target, needed threshold) reads this.
 * Recognising a race among synced runs (racecheck.ts) and the predictions' marathon band are a different question and
 * keep their own, tighter tolerances, but take the distances from here. Also the share of threshold speed each is raced at,
 * and marathon pace from threshold that follows from it.
 */

export const HALF_M = 21097.5;
export const MARATHON_M = 42195;
export const HALF_KM = HALF_M / 1000;
export const MARATHON_KM = MARATHON_M / 1000;

/** A race this close (km) to a half or a marathon is planned as one. */
export const RACE_KIND_TOL_KM = 1;

export type RaceKind = "marathon" | "half";

/**
 * Race pace as a share of threshold speed: a half a little under threshold, a marathon well under, any other distance in
 * between. `neededThreshold` asks a goal for it; its inverse gives race pace from a threshold.
 */
export const THRESHOLD_SHARE = { half: 0.96, marathon: 0.9, other: 0.93 } as const;

/**
 * Marathon pace (sec/km) from threshold pace: one rule for the race phase's MP without a goal or prediction, the long-run
 * template's MP and the long run's faster finish far from a race (docs/decisions/fartlek-key-sessions-first.md).
 */
export const mpFromThreshold = (thresholdPace: number) => thresholdPace / THRESHOLD_SHARE.marathon;
/** Half-marathon pace (sec/km) from threshold pace. */
export const hmpFromThreshold = (thresholdPace: number) => thresholdPace / THRESHOLD_SHARE.half;

/** Marathon or half within `RACE_KIND_TOL_KM`; null for any other distance. */
export const raceKindOf = (km: number): RaceKind | null =>
  Math.abs(km - MARATHON_KM) <= RACE_KIND_TOL_KM ? "marathon" : Math.abs(km - HALF_KM) <= RACE_KIND_TOL_KM ? "half" : null;
