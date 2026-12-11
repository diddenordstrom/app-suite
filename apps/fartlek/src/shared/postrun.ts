import type { SessionView } from "./compliance";
import { RUN_WORKOUT_TYPES, type Activity, type WorkoutType } from "./types";
import type { StepSummary } from "./stepmatch";

/*
 * The notification after a run (docs/decisions/fartlek-post-run-push.md): a few words on the run that just came in,
 * held against the plan. Pure, so the tests pin what goes out; the server writes the text.
 */

export const POST_RUN = {
  /** How often the server asks the source whether a new run is in, per runner. */
  pollMin: 20,
  /** Local hours the server asks in: from `fromHour` to before `toHour`. Nobody runs a notification at 03:00. */
  fromHour: 5,
  toHour: 23,
  /** A run that started longer ago than this is old news (an upload of last week's run): no notification. */
  freshHours: 8,
} as const;

/**
 * planned: matched a planned session and done. short: matched, but under 90 % of the planned distance.
 * extra: the week has a plan, but nothing planned took this run. free: no plan this week.
 */
export type PostRunKind = "planned" | "short" | "extra" | "free";

export interface PostRunParts {
  kind: PostRunKind;
  /** The planned session's type, when one took the run. */
  type: WorkoutType | null;
  km: number;
  durationS: number;
  plannedKm: number | null;
  /** Work reps in target out of all, for a structured session. */
  reps: { done: number; total: number } | null;
}

/** What to say about `activity`, given the sessions of its week (already matched) and, for steps, how the reps went. */
export function postRunParts(activity: Activity, sessions: SessionView[], reps: StepSummary | null = null): PostRunParts {
  const base = { km: activity.distanceM / 1000, durationS: activity.durationS };
  const s = sessions.find((x) => x.activity?.id === activity.id);
  if (s) {
    // Only a distance the runner planned: a session planned in minutes has no km to hold the run against.
    const plannedKm = s.workout.distanceKm ?? null;
    return {
      ...base, kind: s.outcome === "short" ? "short" : "planned", type: s.workout.type, plannedKm,
      reps: reps && reps.workTotal ? { done: reps.workIn, total: reps.workTotal } : null,
    };
  }
  const hasPlan = sessions.some((x) => RUN_WORKOUT_TYPES.includes(x.workout.type) && x.workout.status !== "dropped");
  return { ...base, kind: hasPlan ? "extra" : "free", type: null, plannedKm: null, reps: null };
}
