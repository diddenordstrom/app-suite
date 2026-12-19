/*
 * The governor's guards that the week engine (nextweek.ts) reads (docs/decisions/fartlek-training-styles.md). A module of its own
 * so nextweek.ts can import it without importing the governor, which pulls in blockplan.ts and raceplan.ts: those read
 * `NEXT` while they load, and a cycle back to nextweek.ts would find it undefined. governor.ts re-exports these.
 *
 * The runner's profile (step 8) lives here too: the guards in force (`activeGuards`) are the normal ones, or the runner's
 * profile's while `withProfile` runs, as `tune()` is for a style's knobs.
 */

/**
 * The runner's profile: how careful the governor is (docs/decisions/fartlek-training-styles.md). A profile only tightens:
 * `normal` is today's guards, the ceiling, and no level loosens one. Set from the runner's approach (`Settings.approach`).
 */
export const PROFILE_LEVELS = ["normal", "careful", "veryCareful"] as const;
export type ProfileLevel = (typeof PROFILE_LEVELS)[number];
export interface Profile {
  level: ProfileLevel;
  /** Sensitive joints: the governor may strike sessions off a style's menu (which ones is open). */
  sensitiveJoints?: boolean;
}
export const PROFILE_NORMAL: Profile = { level: "normal" };

/**
 * How much each level tightens, as shares of the normal margin: `growth` of the weekly growth over 1 (+10 % → +8 % at 0.8, in a
 * marathon plan's build weeks +17.5 % → +14 %), `spike` of the spike rule (10 % → 8 %), `quality` of the quality budget; `floor`
 * points of form (% of fitness) the deepest build week stays above the normal floor (−30 % → −25 %, −40 % → −35 % in a race plan).
 * Agreed with the owner on 2026-12-13; tuning values, to be checked on real blocks. The rhythm (2:1 for both careful levels) is
 * read from the approach where blocks are laid out.
 */
export const PROFILE_TIGHTEN: Record<ProfileLevel, { growth: number; spike: number; quality: number; floor: number }> = {
  normal: { growth: 1, spike: 1, quality: 1, floor: 0 },
  careful: { growth: 0.8, spike: 0.8, quality: 0.85, floor: 5 },
  veryCareful: { growth: 0.6, spike: 0.5, quality: 0.7, floor: 10 },
};

/** The guards a profile may tighten, as values. */
export interface Guards {
  /** A planned week adds at most this on the week before (× growth base); a marathon plan's build week `marathonGrowth`. */
  weekGrowth: number;
  marathonGrowth: number;
  /** No session more than this over the longest run of the last `spikeDays`. */
  spike: number;
  spikeDays: number;
  /** The long run's ceiling, in km and in minutes at easy pace (`marathonMin` in a marathon plan). */
  longCeiling: { km: number; min: number; marathonMin: number };
  /** Quality reps as a share of the week's run km, with one, two or three quality sessions. */
  quality: readonly [number, number, number];
  /** Points of form the deepest build week stays above the normal floor (`COACH.floor`, or a race plan's `RACE_PLAN.buildFloor`). */
  floorShift: number;
  /** Re-entry, up to a load already handled: at most this on the growth base a week. */
  reentryGrowth: number;
  /** At low volume a build week may always grow this many km (`NEXT.lowStepKm`), tightened like the growth. */
  lowStepKm: number;
}

/** Today's guards: what `normal` gives, read from the constants the engine has used. */
export const normalGuards = (): Guards => ({
  weekGrowth: COACH.weekGrowth,
  marathonGrowth: COACH.marathonGrowth,
  spike: NEXT.spike,
  spikeDays: NEXT.spikeDays,
  longCeiling: NEXT.longCeiling,
  quality: [NEXT.qualityMax, NEXT.qualityMaxTwo, NEXT.qualityMaxThree],
  floorShift: 0,
  reentryGrowth: NEXT.reentryGrowth,
  lowStepKm: NEXT.lowStepKm,
});

/** The guards for a profile: the normal ones, tightened by the level (never loosened: a test holds it). */
export function guardsFor(profile: Profile): Guards {
  const n = normalGuards(), k = PROFILE_TIGHTEN[profile.level] ?? PROFILE_TIGHTEN.normal;
  if (profile.level === "normal") return n;
  const grow = (v: number) => 1 + (v - 1) * k.growth;
  return {
    ...n, weekGrowth: grow(n.weekGrowth), marathonGrowth: grow(n.marathonGrowth), spike: n.spike * k.spike,
    quality: [n.quality[0] * k.quality, n.quality[1] * k.quality, n.quality[2] * k.quality], floorShift: k.floor, lowStepKm: n.lowStepKm * k.growth,
  };
}

let active: Guards | null = null;
/** The guards in force: the normal ones, or the runner's profile's while `withProfile` runs. */
export const activeGuards = (): Guards => active ?? normalGuards();

/** Runs `fn` (synchronously, a plan being made) with this profile's guards in force. */
export function withProfile<T>(profile: Profile, fn: () => T): T {
  const prev = active;
  active = profile.level === "normal" ? null : guardsFor(profile);
  try { return fn(); } finally { active = prev; }
}
import { hasReps, NEXT, type SuggestItem } from "./nextweek";
import { COACH } from "./coach";
import { SUB_SHARE, type StepRefs } from "./steps";

/**
 * The long run's limits: no session more than `NEXT.spike` over the longest run of the last 30 days (`spikeKm`, not rounded; the
 * longest long run and the longest run of any kind count), and the ceiling in km and in minutes at easy pace (`ceilingKm`; the
 * longer time of a marathon plan with `marathon`). A style's long run is held to both.
 */
export function longLimits(longestKm: number, anyKm: number, easyPace: number | null, marathon: boolean): { spikeKm: number; ceilingKm: number } {
  const spikeKm = Math.max(longestKm, anyKm) * (1 + activeGuards().spike);
  const ceilingKm = Math.min(NEXT.longCeiling.km, easyPace ? ((marathon ? NEXT.longCeiling.marathonMin : NEXT.longCeiling.min) * 60) / easyPace : Infinity);
  return { spikeKm, ceilingKm };
}

/**
 * How hard a session is, for the governor's rules (the quality budget, never hard next to hard) and for a profile that strikes
 * sessions. `easy`: zone 2 and an all-easy long run. `steady`: a long run with marathon-pace, progressive or faster parts.
 * `controlled`: undertröskel, reps just under threshold (they tire less, so a style may hold several a week).
 * `hard`: threshold and faster (a race-phase session at marathon pace counts here too: it has no undertröskel reps).
 */
export type IntensityClass = "easy" | "steady" | "controlled" | "hard";

/** A session's intensity class, from its type and steps. */
export function intensityOf(it: Pick<SuggestItem, "type" | "steps">): IntensityClass {
  if (it.type === "long") return it.steps ? "steady" : "easy";
  if (it.type !== "threshold") return "easy";
  return it.steps && hasReps(it.steps, "sub") && !hasReps(it.steps, "threshold") ? "controlled" : "hard";
}

/** Key sessions, which may not be on days next to each other: the long run and every quality session. */
export const isKeySession = (it: Pick<SuggestItem, "type"> | undefined) => !!it && (it.type === "threshold" || it.type === "long");

/** From this many quality sessions in a week, a controlled one may be the day before an all-easy long run. */
export const NEXT_TO_LONG_FROM = 3;

/**
 * The one exception to "never hard next to hard" (docs/decisions/fartlek-second-threshold.md, step 3): a controlled session the
 * day before an all-easy long run, in a week of `NEXT_TO_LONG_FROM` quality sessions or more. Only the day before: the day after
 * the long run is for recovering.
 */
export const mayPrecedeLong = (before: IntensityClass, long: IntensityClass, quality: number) =>
  before === "controlled" && long === "easy" && quality >= NEXT_TO_LONG_FROM;

/* ---------- The quality budget (step 9) ---------- */

/**
 * How much a minute of reps tires, as a share of a minute at threshold: the load (rTSS) of a minute goes with the intensity factor
 * squared, and undertröskel runs at `SUB_SHARE` of threshold pace, so a controlled minute is 0.96² ≈ 0.92 of a hard one. Easy and
 * steady running isn't quality work: the long run has its own guards.
 */
export const LOAD_WEIGHT: Record<IntensityClass, number> = { easy: 0, steady: 0, controlled: SUB_SHARE ** 2, hard: 1 };

/**
 * The share of the week's run km that quality work may take, by the intensity classes of the week's quality sessions: the first
 * session gets `quality[0]` (15 %), and each further controlled one moves a step up (20 %, 25 %), since reps just under threshold
 * tire less and the Norwegian amateur model fits several a week; a further hard session moves nothing and shares the budget.
 * The same for every style (docs/decisions/fartlek-training-styles.md); the profile tightens the steps.
 */
export function qualityShareFor(classes: readonly IntensityClass[]): number {
  const q = activeGuards().quality;
  const hard = classes.filter((c) => c === "hard").length;
  const step = Math.max(0, Math.min(q.length - 1, classes.length - 1 - Math.max(0, hard - 1)));
  return q[step];
}

/** Threshold-equivalent km of a rep set: its minutes at threshold pace, weighted by how much it tires (`LOAD_WEIGHT`). */
export const loadKm = (reps: number, min: number, intensity: IntensityClass, refs: Pick<StepRefs, "thresholdPace">) =>
  refs.thresholdPace ? (reps * min * 60 * LOAD_WEIGHT[intensity]) / refs.thresholdPace : 0;

/**
 * Whether `k` quality sessions can go on the run days (weekdays, 0 = Sunday) with no key session on a day next to another, the
 * long run on `longDay` included and the week taken as a cycle (the long run comes back on the same day). `beforeLong`: one
 * session may be the day before the long run (`mayPrecedeLong`). A step of several sessions is planned only when it holds.
 */
export function canSpace(runDays: readonly number[], longDay: number, k: number, beforeLong: boolean): boolean {
  if (k <= 1) return true;
  const near = (a: number, b: number) => { const d = (((a - b) % 7) + 7) % 7; return d === 1 || d === 6; };
  const open = runDays.filter((d) => d !== longDay);
  const ok = (chosen: number[]) => chosen.every((d, i) => chosen.every((e, j) => i === j || !near(d, e))
    && (!near(d, longDay) || (beforeLong && (d + 1) % 7 === longDay)));
  const pick = (from: number, chosen: number[]): boolean => {
    if (chosen.length === k) return ok(chosen);
    for (let i = from; i < open.length; i++) if (pick(i + 1, [...chosen, open[i]])) return true;
    return false;
  };
  return pick(0, []);
}

/**
 * No threshold or other quality session in a week under `QUALITY_FROM_KM` (the owner, 2026-12-13): a small week is for building
 * the habit and the legs. The style puts a session of its own there instead (Fartlek's: a fartlek, `Style.quality.small`).
 */
export const QUALITY_FROM_KM = 20;

/** Weekdays next to each other around the week (0 = Sunday). */
const nextTo = (a: number, b: number) => { const d = (((a - b) % 7) + 7) % 7; return d === 1 || d === 6; };

/**
 * Whether a run day off the long run's neighbours is left for a quality session (weekdays, the week as a cycle). Not with three
 * run days in a row and the long run in the middle.
 */
export const roomBesideLong = (runDays: readonly number[], longDay: number) => runDays.some((d) => d !== longDay && !nextTo(d, longDay));

/**
 * The second exception to hard next to hard (agreed with the owner on 2026-12-13): when the run days leave no room beside the long
 * run, a quality session goes the day *after* an all-easy long run, never the day before it, so the long run is run on fresh
 * legs and the easy long run is the warm-up day before the session. The quality session is never struck for it.
 */
export const mayFollowLong = (long: IntensityClass, quality: IntensityClass, roomless: boolean) => roomless && long === "easy" && quality !== "easy";

/**
 * On `maxDays` run days or fewer, an easy run squeezed between a quality session and the long run (or another key session) the
 * next day is an active recovery run: at most `min` minutes at easy pace (`fallbackKm` without one), the rest of its km going to
 * the week's other easy runs.
 */
export const RECOVERY_RUN = { min: 30, fallbackKm: 4, maxDays: 3 } as const;

/**
 * On more than `RECOVERY_RUN.maxDays` run days, an easy run the day before the long run is a shakeout (docs/decisions/
 * fartlek-shakeout.md): about `share` of the week's easy km, between `minMin` and `maxMin` minutes at easy pace (`fallbackKm`
 * without one, never under `NEXT.easyMinKm`), and the other easy runs split the rest. It is planned whenever the runner has that
 * day and the other easy runs can carry the rest within their limits; otherwise the week is planned as before.
 */
export const SHAKEOUT = { share: 0.25, minMin: 20, maxMin: 30, fallbackKm: 4 } as const;
