/*
 * The governor's guards that the week engine (nextweek.ts) reads (docs/decisions/fartlek-training-styles.md). A module of its own
 * so nextweek.ts can import it without importing the governor, which pulls in blockplan.ts and raceplan.ts: those read
 * `NEXT` while they load, and a cycle back to nextweek.ts would find it undefined. governor.ts re-exports these.
 */
import { hasReps, NEXT, type SuggestItem } from "./nextweek";

/**
 * The long run's limits: no session more than `NEXT.spike` over the longest run of the last 30 days (`spikeKm`, not rounded; the
 * longest long run and the longest run of any kind count), and the ceiling in km and in minutes at easy pace (`ceilingKm`; the
 * longer time of a marathon plan with `marathon`). A style's long run is held to both.
 */
export function longLimits(longestKm: number, anyKm: number, easyPace: number | null, marathon: boolean): { spikeKm: number; ceilingKm: number } {
  const spikeKm = Math.max(longestKm, anyKm) * (1 + NEXT.spike);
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
