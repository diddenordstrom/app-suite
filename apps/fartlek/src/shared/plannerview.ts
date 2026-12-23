import { mixedStatus } from "./triday";
import type { Msg } from "./types";
import { brickFits } from "./brick";
import type { SessionView, WeekSummary } from "./compliance";
import { OVERREACH, TOLERANCE } from "./compliance";
import type { ISODate } from "./dates";
import { stepIntensity, stepsLoad } from "./load";
import { workoutDiscipline } from "./sports";
import type { SportRef } from "./sportload";
import { sportStepS } from "./sportsteps";
import { plannedSecs, sportWeek, type PlanRefs, type SportWeek, type SportWeekRow } from "./sportweek";
import { flattenSteps, type StepRefs, type WorkoutSteps } from "./steps";
import type { Discipline, TriSport, Workout } from "./types";

/* What the planner shows in a week or a month with more than running (docs/decisions/fartlek-triathlon.md), worked out apart from its looks. */

/** A session whose day has passed without it, in a running week: a mixed week says so at once, a run week first when it is over. */
export const passedBy = (s: Pick<SessionView, "workout" | "outcome">, today: ISODate): boolean => s.outcome === "to_do" && s.workout.date < today;

/** The sessions a day's sum adds up: two or more still to do, today or later. Null when the day has no sum. */
export function sumOf(day: Pick<SessionView, "workout" | "activity">[], date: ISODate, today: ISODate): Workout[] | null {
  if (date < today) return null;
  const left = day.filter((s) => !s.activity && s.workout.status === "planned" && s.workout.type !== "rest").map((s) => s.workout);
  return left.length > 1 ? left : null;
}
/** Whether a day's sum is in time: something in it isn't a run. */
export const sumInTime = (day: Workout[]): boolean => day.some((w) => workoutDiscipline(w) !== "run");

export function timeOf(day: Workout[], refs: PlanRefs): { s: number; estimated: boolean } {
  return day.map((w) => plannedSecs(w, refs)).reduce((a, x) => ({ s: a.s + x.s, estimated: a.estimated || x.estimated }), { s: 0, estimated: false });
}

/** A day's sessions in what may stand beside each other: single ones, and a brick's two halves as one that never parts. The list is in day order. */
export function brickGroups<T extends { workout: Pick<Workout, "id" | "brickOf"> }>(day: T[]): T[][] {
  const out: T[][] = [];
  for (const s of day) {
    const before = out.at(-1);
    if (s.workout.brickOf != null && before?.at(-1)?.workout.id === s.workout.brickOf) before.push(s);
    else out.push([s]);
  }
  return out;
}

type Half = Pick<Workout, "id" | "date" | "type" | "sport">;
/**
 * The sessions `w` can go straight after: another of the three sports the same day, still planned, that is not a second itself and
 * has no second yet. The one it already
 * follows, else the last of each sport, since that is what "after the ride" means on a day with two.
 */
export function brickFirsts(w: Half & { brickOf?: number | null }, day: Workout[]): Workout[] {
  // A session that already has one after it can't be a second: a brick is two.
  if (day.some((x) => x.brickOf === w.id && x.id !== w.id)) return [];
  const fits = day.filter((x) => brickFits(x, w) && x.status === "planned" && x.brickOf == null && !day.some((y) => y.brickOf === x.id && y.id !== w.id));
  const last = new Map<Discipline, Workout>();
  for (const x of fits) if (last.get(workoutDiscipline(x)!)?.id !== w.brickOf || w.brickOf == null) last.set(workoutDiscipline(x)!, x);
  return [...last.values()];
}

export interface BrickPair { first: Workout; second: Workout }
/** The brick a session is half of; null when it is none. */
export function brickOf(list: Workout[], id: number): BrickPair | null {
  const second = list.find((w) => w.brickOf != null && (w.id === id || w.brickOf === id));
  const first = second && list.find((w) => w.id === second.brickOf);
  return first && second ? { first, second } : null;
}
/** Whether a change to one half parted the two; `after` is that half as saved, null when it was deleted. */
export function parts(pair: BrickPair, after: Half | null): boolean {
  if (!after) return true;
  return !brickFits(after.id === pair.first.id ? after : pair.first, after.id === pair.second.id ? after : pair.second);
}

/** What the hard part of a ride's or a swim's steps is, when more than half the load comes from it. */
export interface LoadStory { min: number; at: "near" | "over" }
const HARD_FROM = 0.9, OVER_FROM = 1.05;
export function loadStory(steps: WorkoutSteps, sport: TriSport, refs: StepRefs, ref: SportRef | null): LoadStory | null {
  const flat = flattenSteps(steps), hard = flat.filter((f) => stepIntensity(f.def.target, null, sport, ref) >= HARD_FROM);
  if (!hard.length || hard.length === flat.length) return null;
  const of = (list: typeof flat) => stepsLoad({ v: 1, items: list.map((f) => ({ kind: "step", step: f.def })) }, null, sport, ref);
  if (of(hard) * 2 <= of(flat)) return null;
  const secs = hard.map((f) => sportStepS(f.def, refs, sport)), total = secs.reduce((a, s) => a + s, 0);
  const mean = hard.reduce((a, f, i) => a + stepIntensity(f.def.target, null, sport, ref) * secs[i], 0) / total;
  return { min: Math.max(1, Math.round(total / 60)), at: mean > OVER_FROM ? "over" : "near" };
}

export type MonthWord = "on_track" | "behind" | "overreaching";
export interface SportMonth extends SportWeek { status: MonthWord | null; reasons: Msg[] }

/**
 * The month's weeks added up in time and per sport, every week by the same rule whether it holds one sport or three. Its verdict has
 * the run month's limits, read on time; null when nothing was planned.
 */
export function sportMonth(weeks: WeekSummary[], refs: PlanRefs, today: ISODate, finished: boolean): SportMonth {
  const all = weeks.map((w) => w.sportWeek ?? sportWeek(w, refs, today));
  const rows = new Map<string, SportWeekRow>();
  for (const r of all.flatMap((w) => w.rows)) {
    const x = rows.get(r.sport);
    if (!x) { rows.set(r.sport, { ...r }); continue; }
    for (const k of ["doneS", "soFarS", "weekS", "doneM", "soFarM", "weekM"] as const) x[k] += r[k];
    x.estimated ||= r.estimated;
    x.metresGuessed ||= r.metresGuessed;
  }
  const sum = (k: "doneS" | "soFarS" | "weekS" | "sessionsDone" | "sessionsSoFar" | "sessionsWeek") => all.reduce((a, w) => a + w[k], 0);
  const doneS = sum("doneS"), soFarS = sum("soFarS"), weekS = sum("weekS");
  const behind = weeks.filter((w, i) => mixedStatus({ ...w, sportWeek: all[i] }, today) === "behind").length;
  const ratio = weekS ? doneS / weekS : 0;
  const status = !weekS ? null : ratio > 1 + OVERREACH ? "overreaching"
    : finished ? (ratio >= 1 - TOLERANCE || (ratio >= 0.7 && behind <= 1) ? "on_track" : "behind")
    : soFarS > 0 && doneS / soFarS < 0.9 ? "behind" : "on_track";
  const order = ["swim", "bike", "run", "gym", "other"];
  return {
    rows: [...rows.values()].sort((a, b) => order.indexOf(a.sport) - order.indexOf(b.sport)), doneS, soFarS, weekS,
    sessionsDone: sum("sessionsDone"), sessionsSoFar: sum("sessionsSoFar"), sessionsWeek: sum("sessionsWeek"), estimated: all.some((w) => w.estimated), status,
    reasons: behind ? [{ key: "reason.weeksBehind", params: { count: behind } }] : [],
  };
}
