import { isStrengthType, type Activity } from "./types";
import type { ISODate } from "./dates";

/*
 * Tying a gym session logged in Fartlek to the plan and to Garmin (docs/decisions/fartlek-gym-module.md):
 * a logged session is the same session as a Garmin gym activity on the same day, and either one fills a
 * planned gym session. Until Garmin has synced (or when it never does), the logged session stands in
 * for the activity in the plan as an activity with the id `gym:<session id>`.
 */

export const GYM_ACTIVITY_PREFIX = "gym:";
export const isGymActivityId = (id: string) => id.startsWith(GYM_ACTIVITY_PREFIX);
export const gymSessionIdOf = (id: string): number | null => isGymActivityId(id) ? Number(id.slice(GYM_ACTIVITY_PREFIX.length)) || null : null;

/** What the plan needs of a logged gym session. */
export interface GymSessionRef {
  id: number;
  date: ISODate;
  startedAt: number | null;
  finishedAt: number | null;
  /** The planned gym session it was started from, if any. */
  workoutId: number | null;
  /** The imported name, else "Gym", for the stand-in activity. */
  name: string;
}

export interface GymLinks {
  /** Logged session id → the Garmin activity it is the same session as. */
  activityOf: Map<number, string>;
  /** Garmin activity id → the logged session. */
  sessionOf: Map<string, number>;
  /**
   * The activities for week matching: Garmin's, a gym one carrying the planned workout its session was
   * started from (`forWorkout`), plus a stand-in for each logged session without a Garmin activity.
   */
  activities: Activity[];
}

/**
 * Pairs logged sessions with Garmin gym activities on the same day, in the order they started, and makes
 * a stand-in activity for each session left over. `timeOf` turns a start time in ms into the local
 * "YYYY-MM-DD HH:MM:SS" Garmin uses, so the two kinds sort together.
 */
export function linkGym(sessions: GymSessionRef[], activities: Activity[], timeOf: (ms: number) => string): GymLinks {
  const activityOf = new Map<number, string>();
  const sessionOf = new Map<string, number>();
  const gyms = activities.filter((a) => isStrengthType(a.typeKey)).sort((a, b) => a.startTimeLocal.localeCompare(b.startTimeLocal));
  const byDate = new Map<ISODate, GymSessionRef[]>();
  for (const s of [...sessions].sort((a, b) => (a.startedAt ?? 0) - (b.startedAt ?? 0) || a.id - b.id)) {
    (byDate.get(s.date) ?? byDate.set(s.date, []).get(s.date)!).push(s);
  }
  for (const [date, list] of byDate) {
    const day = gyms.filter((a) => a.date === date);
    list.forEach((s, i) => {
      const a = day[i];
      if (a) { activityOf.set(s.id, a.id); sessionOf.set(a.id, s.id); }
    });
  }
  const standIns = sessions.filter((s) => !activityOf.has(s.id)).map((s): Activity => ({
    id: `${GYM_ACTIVITY_PREFIX}${s.id}`, name: s.name, typeKey: "strength_training",
    startTimeLocal: s.startedAt ? timeOf(s.startedAt) : `${s.date} 12:00:00`, date: s.date,
    distanceM: 0, durationS: s.startedAt && s.finishedAt && s.finishedAt > s.startedAt ? Math.round((s.finishedAt - s.startedAt) / 1000) : 0,
    avgHr: null, maxHr: null, elevationGain: null, zoneSecs: null, isRun: false, thresholdFlag: false, hasDetail: false,
    forWorkout: s.workoutId,
  }));
  const workoutOf = new Map(sessions.map((s) => [s.id, s.workoutId]));
  const hinted = activities.map((a) => {
    const w = workoutOf.get(sessionOf.get(a.id) ?? -1);
    return w != null ? { ...a, forWorkout: w } : a;
  });
  return { activityOf, sessionOf, activities: [...hinted, ...standIns] };
}
