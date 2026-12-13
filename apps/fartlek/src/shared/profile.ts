import type { Level, Settings } from "./types";
import type { Profile } from "./guards";

/**
 * The runner profiles of the start wizard (docs/decisions/fartlek-light-mode.md). Without any history the engine
 * starts from the profile's weekly km and longest run instead of its one default; the run days are only suggestions
 * the wizard fills in. Days: 0 = Sunday.
 */
export const PROFILES: Record<Level, { startKm: number; longKm: number; runDays: number[]; longRunDay: number; gymDays: number[] }> = {
  // 0–1 runs a week, up to about 5 km: three short runs to start.
  beginner: { startKm: 8, longKm: 4, runDays: [2, 4, 0], longRunDay: 0, gymDays: [] },
  // 2–3 runs a week, about 15–20 km: about where they are.
  medium: { startKm: 15, longKm: 8, runDays: [2, 4, 0], longRunDay: 0, gymDays: [] },
  // 4 runs or more, 30–40 km a week.
  experienced: { startKm: 30, longKm: 14, runDays: [2, 4, 6, 0], longRunDay: 0, gymDays: [] },
};

/** The profile's start when there is no history to start from; null without a profile (the engine's own default). */
export const profileStart = (s: Pick<Settings, "level">) => (s.level ? { km: PROFILES[s.level].startKm, longKm: PROFILES[s.level].longKm } : null);

/** A careful runner (either careful level) builds in 2:1 blocks (two build weeks, one lighter), others in 3:1. */
export const careful = (s: Pick<Settings, "approach">) => s.approach !== "normal";

/**
 * The governor's profile from the runner's approach (docs/decisions/fartlek-training-styles.md): "careful" and "veryCareful"
 * tighten its guards (shared/guards.ts `PROFILE_TIGHTEN`), "normal" keeps them.
 */
export const profileOf = (s: Pick<Settings, "approach">): Profile => ({ level: s.approach });
