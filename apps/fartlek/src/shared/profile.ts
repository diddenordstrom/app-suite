import type { Level, Settings } from "./types";

/**
 * The runner profiles of the start wizard (docs/decisions/fartlek-light-mode.md). Without any history the engine
 * starts from the profile's weekly km and longest run instead of its one default; the run days are only suggestions
 * the wizard fills in. Days: 0 = Sunday.
 */
export const PROFILES: Record<Level, { startKm: number; longKm: number; runDays: number[]; longRunDay: number; gymDays: number[] }> = {
  beginner: { startKm: 10, longKm: 5, runDays: [2, 4, 0], longRunDay: 0, gymDays: [3] },
  medium: { startKm: 25, longKm: 10, runDays: [2, 4, 6, 0], longRunDay: 0, gymDays: [3] },
  experienced: { startKm: 40, longKm: 16, runDays: [1, 2, 4, 6, 0], longRunDay: 0, gymDays: [3] },
};

/** The profile's start when there is no history to start from; null without a profile (the engine's own default). */
export const profileStart = (s: Pick<Settings, "level">) => (s.level ? { km: PROFILES[s.level].startKm, longKm: PROFILES[s.level].longKm } : null);

/** A careful runner builds in 2:1 blocks (two build weeks, one lighter), others in 3:1. */
export const careful = (s: Pick<Settings, "approach">) => s.approach === "careful";
