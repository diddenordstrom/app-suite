import {
  BLOCK_KEY_TYPES, crossSportOf, isRunType, isSwimrunType, isTriSport, KEY_TYPES, RUN_WORKOUT_TYPES,
  type Activity, type CrossDay, type Discipline, type Effort, type Race, type SportChoice, type SportThreshold, type TriSport, type Workout,
} from "./types";
import type { ISODate } from "./dates";

/* Running, cycling and swimming side by side (docs/decisions/fartlek-triathlon.md): which sport something is, and what counts as key in it. */

/** The discipline of a watch activity type; null for everything that is none of the three. A swimrun is both, so its distance over its time is neither's pace. */
export function disciplineOf(typeKey: string): Discipline | null {
  if (isSwimrunType(typeKey)) return null;
  if (isRunType(typeKey)) return "run";
  const s = crossSportOf(typeKey);
  return isTriSport(s) ? s : null;
}

/** The discipline of a planned session; null for gym, rest and other sports. */
export function workoutDiscipline(w: Pick<Workout, "type" | "sport">): Discipline | null {
  if (RUN_WORKOUT_TYPES.includes(w.type)) return "run";
  return w.type === "cross" && isTriSport(w.sport) ? w.sport : null;
}

/** A planned ride or swim that says what it is; one without an effort is a plain cross session, as before. */
export const effortOf = (w: Pick<Workout, "type" | "sport" | "effort">): Effort | null => (w.effort && w.type === "cross" && isTriSport(w.sport) ? w.effort : null);
const hardOrLong = (e: Effort | null) => e != null && e !== "easy";

export const isSwimrun = (w: Pick<Workout, "type" | "sport">): boolean => w.type === "cross" && w.sport === "swimrun";
/** A planned swimrun's effort; easy when it was saved without one. Null for any other session. */
export const swimrunEffort = (w: Pick<Workout, "type" | "sport" | "effort">): Effort | null => (isSwimrun(w) ? w.effort ?? "easy" : null);
/** A planned session of a sport beside running that says what it is: a ride, a swim or a swimrun. */
export const sportEffortOf = (w: Pick<Workout, "type" | "sport" | "effort">): Effort | null => swimrunEffort(w) ?? effortOf(w);

type KeyInput = Pick<Workout, "type" | "sport" | "effort">;
/** A key session: long, threshold, intervals or a race, in any of the three sports. */
export const isKeySession = (w: KeyInput): boolean => KEY_TYPES.includes(w.type) || hardOrLong(sportEffortOf(w));
/** The same for a block's count, where a race is a reminder and not part of the plan. */
export const isBlockKey = (w: KeyInput): boolean => BLOCK_KEY_TYPES.includes(w.type) || hardOrLong(sportEffortOf(w));

/** A race everything about running may read: predictions, race pace, the race plan. A triathlon's one distance says nothing there. */
export const isRunRace = (r: Pick<Race, "kind">): boolean => (r.kind ?? "run") === "run";

/** Whether a week is shown in time: something in it, planned or done, is of a sport that is turned on. A dropped session is no longer in it. */
export function mixedWeek(sports: readonly SportChoice[], week: { sessions: { workout: Workout; activity: Pick<Activity, "typeKey" | "segments"> | null }[]; extras: Pick<Activity, "typeKey" | "segments">[] }): boolean {
  if (!sports.length) return false;
  const on = (d: Discipline | null) => d != null && d !== "run" && sports.includes(d);
  const done = (a: Pick<Activity, "typeKey" | "segments">) => !!a.segments || on(disciplineOf(a.typeKey));
  return week.sessions.some((s) => (s.workout.status !== "dropped" && (on(workoutDiscipline(s.workout)) || !!s.workout.split)) || (!!s.activity && done(s.activity)))
    || week.extras.some(done);
}

/** Other-sport minutes per weekday whatever the sport, one entry a day, for the engine: it plans runs around them and looks each day up once. */
export function sumCrossByDay(days: CrossDay[]): { day: number; min: number }[] {
  const m = new Map<number, number>();
  for (const c of days) m.set(c.day, (m.get(c.day) ?? 0) + c.min);
  return [...m].map(([day, min]) => ({ day, min }));
}

/** The threshold that held on a date: the newest on or before it, else the first one, as running's (`thresholdOn`). Null without any. */
export function sportThresholdOn(list: SportThreshold[], date: ISODate): SportThreshold | null {
  const sorted = list.slice().sort((a, b) => a.effectiveDate.localeCompare(b.effectiveDate));
  return sorted.findLast((t) => t.effectiveDate <= date) ?? sorted[0] ?? null;
}

/** Share of threshold a planned ride (power) or swim (speed) is at, by its effort. */
export const EFFORT_IF: Record<TriSport, Record<Effort, number>> = {
  bike: { easy: 0.65, long: 0.72, threshold: 0.82, intervals: 0.83 },
  swim: { easy: 0.88, long: 0.9, threshold: 0.94, intervals: 0.95 },
};

/** Middle of zones 1–5 as a share of FTP and of CSS speed. */
export const ZONE_IF: Record<TriSport, readonly number[]> = { bike: [0.5, 0.65, 0.83, 0.98, 1.12], swim: [0.84, 0.9, 0.96, 1.0, 1.05] };
