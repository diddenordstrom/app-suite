/*
 * The governor (docs/decisions/fartlek-training-styles.md): the part of the planning engine that is the same for every runner
 * and every training style. It answers *how much*: each week's km and role, the long run's ceiling, how much quality the week
 * may hold, the gates after a race, absence and re-entry; and it has the last word over whatever a style proposes.
 *
 * Step 1 of the refactor: the types and today's values only. The engine (blockplan.ts, nextweek.ts) still reads its constants
 * directly; later steps move the volume side here and make the guards read from a runner's `Profile`.
 */
import { COACH } from "./coach";
import { NEXT } from "./nextweek";
import type { WeekRole } from "./blockplan";
import type { ISODate } from "./dates";

/**
 * How hard a session is, for the governor's rules (the quality budget, never hard next to hard) and for a profile that strikes
 * sessions. `easy`: zone 2 and an all-easy long run. `steady`: a long run with marathon-pace or progressive parts.
 * `controlled`: undertröskel, reps just under threshold (they tire less, so a style may hold several a week).
 * `hard`: threshold and faster.
 */
export type IntensityClass = "easy" | "steady" | "controlled" | "hard";

/**
 * The runner's profile: how careful the governor is. A profile only tightens: `normal` is today's guards, the ceiling, and no
 * level loosens them. The careful levels and their values are not decided yet (the decision page's open questions).
 */
export type ProfileLevel = "normal";
export interface Profile {
  level: ProfileLevel;
  /** Sensitive joints: the governor may strike sessions off a style's menu (which ones is open). */
  sensitiveJoints?: boolean;
}
export const PROFILE_NORMAL: Profile = { level: "normal" };

/** The guards a profile may tighten, as values (the shape `guardsFor` gives the engine once it reads them). */
export interface Guards {
  /** A planned week adds at most this on the week before (× growth base). */
  weekGrowth: number;
  /** No session more than this over the longest run of the last `spikeDays`. */
  spike: number;
  spikeDays: number;
  /** The long run's ceiling, in km and in minutes at easy pace (`marathonMin` in a marathon plan). */
  longCeiling: { km: number; min: number; marathonMin: number };
  /** Quality reps as a share of the week's run km, with one, two or three quality sessions. */
  quality: readonly [number, number, number];
  /** The deepest form a build week may reach, % of fitness. */
  formFloor: number;
  /** Re-entry, up to a load already handled: at most this on the growth base a week. */
  reentryGrowth: number;
}

/** Today's guards: what `normal` gives, read from the constants the engine uses. */
export const GUARDS_NORMAL: Guards = {
  weekGrowth: COACH.weekGrowth,
  spike: NEXT.spike,
  spikeDays: NEXT.spikeDays,
  longCeiling: NEXT.longCeiling,
  quality: [NEXT.qualityMax, NEXT.qualityMaxTwo, NEXT.qualityMaxThree],
  formFloor: COACH.floor,
  reentryGrowth: NEXT.reentryGrowth,
};

/** The guards for a profile. Every level must be at least as strict as `normal` in every value (a test holds it). */
export function guardsFor(profile: Profile): Guards {
  switch (profile.level) {
    case "normal": return GUARDS_NORMAL;
  }
}

/**
 * What the governor gives a style to spend in one week: the distributor (`distribute`, a later step) turns it into sessions,
 * and the governor judges and clips what comes out.
 */
export interface WeekBudget {
  weekStart: ISODate;
  role: WeekRole;
  /** The week's run km, and the km it would have been when absence keeps only its key sessions. */
  km: number;
  fullKm?: number;
  /** The safe cap the km were held to, and whether the week is re-entry toward a load already handled. */
  cap: number;
  reentry: boolean;
  /** The lighter week right before an A race's taper. */
  preTaper?: boolean;
  /** The long run may be no longer than this (spike rule and ceilings); null = no long run this week. */
  longMaxKm: number | null;
  /** Quality reps may take at most this share of the week's km, by the number of quality sessions (see `Guards.quality`). */
  quality: readonly [number, number, number];
}
