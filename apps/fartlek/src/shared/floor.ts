import { addDays, type ISODate } from "./dates";
import type { PauseReason } from "./pause";
import type { Activity } from "./types";

/*
 * The floor (docs/decisions/fartlek-sick-mode.md): the least that keeps fitness while the plan is paused, without loading a body
 * that needs rest. Fitness holds on far less training as long as some of it is brisk, so the floor is few and short sessions
 * with a little speed in one. With a fever it is rest. Only ever shown: it plans nothing and a floor not met is never said.
 */

export const FLOOR = {
  /** The share of the runner's usual running time: training cut by a third to two thirds still keeps VO2max. */
  share: 1 / 3,
  /** Weeks before the pause that say what is usual. */
  weeks: 4,
  sessions: 2,
  minMin: 20, maxMin: 40, stepMin: 5,
  walkMin: 20,
  /** Brisk minutes in one of the sessions: from `longFrom` minutes the longer set. */
  brisk: { short: { times: 4, min: 1 }, long: { times: 4, min: 2 }, longFrom: 30 },
  /** An activity this long counts as one of the sessions. */
  countsMin: 15,
} as const;

export type FloorKind = "rest" | "walk" | "cross" | "run";
export interface Floor {
  kind: FloorKind;
  sessions: number;
  /** Minutes a session. */
  min: number;
  /** A little speed in one of the sessions; null when the body should have none. */
  brisk: { times: number; min: number } | null;
}

type Done = Pick<Activity, "date" | "isRun" | "durationS">;

/** Minutes of running in a usual week before the pause, over the weeks that had any. */
export function usualMinutes(activities: Done[], pauseFrom: ISODate): number {
  const from = addDays(pauseFrom, -7 * FLOOR.weeks);
  const weeks = Array.from({ length: FLOOR.weeks }, (_, k) => {
    const a = addDays(from, 7 * k), b = addDays(a, 6);
    return activities.filter((x) => x.isRun && x.date >= a && x.date <= b).reduce((s, x) => s + x.durationS / 60, 0);
  }).filter((m) => m > 0);
  return weeks.length ? weeks.reduce((s, m) => s + m, 0) / weeks.length : 0;
}

export function floorOf(reason: PauseReason, usualMin: number): Floor {
  if (reason === "sickBody") return { kind: "rest", sessions: 0, min: 0, brisk: null };
  if (reason === "sickHead") return { kind: "walk", sessions: FLOOR.sessions, min: FLOOR.walkMin, brisk: null };
  const each = Math.round((usualMin * FLOOR.share) / FLOOR.sessions / FLOOR.stepMin) * FLOOR.stepMin;
  const min = Math.min(FLOOR.maxMin, Math.max(FLOOR.minMin, each));
  const { short, long, longFrom } = FLOOR.brisk;
  return { kind: reason === "injury" ? "cross" : "run", sessions: FLOOR.sessions, min, brisk: { ...(min >= longFrom ? long : short) } };
}

/** Sessions of the floor done in the last seven days of the pause. No run counts while ill or injured; with no energy a walk does too. */
export function floorDone(floor: Floor, activities: Done[], pauseFrom: ISODate, today: ISODate): number {
  const week = addDays(today, -6), from = week > pauseFrom ? week : pauseFrom;
  const n = activities.filter((a) => a.date >= from && a.date <= today && a.durationS >= FLOOR.countsMin * 60 && (floor.kind === "run" || !a.isRun)).length;
  return Math.min(n, floor.sessions);
}
