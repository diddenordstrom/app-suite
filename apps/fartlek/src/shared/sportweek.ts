import { courseSecs, FALLBACK_THRESHOLD_PACE, PLAN_IF, sportOf } from "./load";
import { courseTotals, segmentSums } from "./swimrun";
import { BIKE_KMH_DEFAULT, SWIM_PACE_DEFAULT, SWIM_POOL_SHARE } from "./sportload";
import { disciplineOf, effortOf, EFFORT_IF, swimrunEffort, workoutDiscipline } from "./sports";
import { isStrengthType, type Activity, type Discipline, type Workout } from "./types";
import { addDays, type ISODate } from "./dates";
import type { SessionView, WeekSummary } from "./compliance";

/*
 * A week in time and per sport (docs/decisions/fartlek-triathlon.md), beside the run km of `summarizeWeek`: three sports only add up
 * in hours. Done time is the activity's own, a swim's rests at the wall included: it is what the session took of the day.
 */

/** A day's part or row can be a swimrun; the week's rows never are, since its legs stand in the run's and the swim's. */
export type SportKey = "swim" | "bike" | "run" | "swimrun" | "gym" | "other";
const ORDER: SportKey[] = ["swim", "bike", "run", "gym", "other"];

/** One sport's week: done, planned up to now and planned in all, in seconds and metres (gym and other have no metres). */
export interface SportWeekRow {
  sport: SportKey; doneS: number; soFarS: number; weekS: number; doneM: number; soFarM: number; weekM: number;
  /** Some of the planned time is worked out from a distance. */
  estimated: boolean;
  /** Some of a swim's planned metres are worked out from its minutes. */
  metresGuessed?: true;
}
export interface SportWeek {
  /** Only sports with something planned or done. */
  rows: SportWeekRow[];
  doneS: number; soFarS: number; weekS: number;
  sessionsDone: number; sessionsSoFar: number; sessionsWeek: number;
  estimated: boolean;
}

/** What time is worked out from when a session only has a distance. */
export interface PlanRefs { thresholdPace: number | null; css: number | null }

export { BIKE_KMH_DEFAULT, SWIM_PACE_DEFAULT };
/** A gym session planned without a length, as its load counts it. */
const GYM_S_DEFAULT = 3600;

/** A planned session's time: its minutes as they are, else worked out from its distance and what kind of session it is. */
export function plannedSecs(w: Pick<Workout, "type" | "sport" | "effort" | "distanceKm" | "durationMin" | "course">, refs: PlanRefs): { s: number; estimated: boolean } {
  if (w.type === "rest") return { s: 0, estimated: false };
  if (w.durationMin != null) return { s: Math.round(w.durationMin * 60), estimated: false };
  if (w.type === "strength") return { s: GYM_S_DEFAULT, estimated: true };
  const swimrun = swimrunEffort(w);
  if (swimrun && w.course) {
    const t = courseSecs(w.course, swimrun, refs.thresholdPace, refs.css);
    return { s: Math.round(t.runS + t.swimS), estimated: true };
  }
  const km = w.distanceKm ?? 0;
  if (!km) return { s: 0, estimated: false };
  const est = (s: number) => ({ s: Math.round(s), estimated: true });
  switch (workoutDiscipline(w)) {
    case "run": return est((km * (refs.thresholdPace ?? FALLBACK_THRESHOLD_PACE)) / PLAN_IF[w.type]);
    case "swim": return est(km * 10 * (refs.css ? refs.css / EFFORT_IF.swim[effortOf(w) ?? "easy"] : SWIM_PACE_DEFAULT));
    case "bike": return est((km / BIKE_KMH_DEFAULT) * 3600);
    default: return est(km * 360); // as the week's planned minutes always read a distance without a time
  }
}

/** Metres of a planned swim that only has minutes, to the nearest 50: what fits between the rests at its kind of session's pace. A swim is counted in metres, so without them its row would say nothing. */
export function plannedSwimM(w: Pick<Workout, "type" | "sport" | "effort" | "durationMin">, refs: PlanRefs): number {
  const per100 = refs.css ? refs.css / EFFORT_IF.swim[effortOf(w) ?? "easy"] : SWIM_PACE_DEFAULT;
  return Math.round(((w.durationMin ?? 0) * 60 * SWIM_POOL_SHARE * 100) / per100 / 50) * 50;
}

const rowOf = (d: Discipline | null): SportKey => d ?? "other";
export const activityRow = (a: Pick<Activity, "typeKey" | "isRun" | "segments">): SportKey => (a.segments ? "swimrun" : a.isRun ? "run" : isStrengthType(a.typeKey) ? "gym" : rowOf(disciplineOf(a.typeKey)));
/** A session that doesn't say its sport is of the one it was done in, so its plan and its result stand in the same row. */
export function sessionRow(s: SessionView): SportKey {
  if (s.workout.type === "strength") return "gym";
  if (s.workout.split) return "swimrun";
  const d = workoutDiscipline(s.workout);
  return d ?? (s.activity ? activityRow(s.activity) : "other");
}

/** The week's sums. What is due follows `summarizeWeek`: the days before today, and today's sessions once they are done. */
export function sportWeek(week: Pick<WeekSummary, "weekStart" | "sessions" | "extras">, refs: PlanRefs, today: ISODate): SportWeek {
  const rows = new Map<SportKey, SportWeekRow>();
  const row = (sport: SportKey) => {
    let r = rows.get(sport);
    if (!r) rows.set(sport, r = { sport, doneS: 0, soFarS: 0, weekS: 0, doneM: 0, soFarM: 0, weekM: 0, estimated: false });
    return r;
  };
  const metres = (k: SportKey) => k !== "gym" && k !== "other";
  const past = today > addDays(week.weekStart, 6), future = today < week.weekStart;
  let sessionsDone = 0, sessionsSoFar = 0, sessionsWeek = 0;

  // A swimrun stands in the run's row and the swim's, by its legs, and is one session; what no leg has is only in the week's time.
  let between = 0, soFarBetween = 0, plannedBetween = 0;
  const done = (a: Activity) => {
    if (a.segments) {
      const t = segmentSums(a.segments, a.durationS);
      for (const k of ["run", "swim"] as const) {
        const r = row(k);
        r.doneS += Math.round(t[`${k}S`]);
        r.doneM += Math.round(t[`${k}M`]);
      }
      between += Math.round(t.transitionS);
      return;
    }
    const r = row(activityRow(a));
    r.doneS += Math.round(a.durationS);
    if (metres(r.sport)) r.doneM += Math.round(a.distanceM);
  };
  for (const s of week.sessions) {
    const w = s.workout;
    if (s.activity) done(s.activity);
    if (w.type === "rest" || w.status === "dropped") continue;
    if (s.activity) sessionsDone++;
    const isDue = past || (!future && (w.date < today || (w.date === today && !!s.activity)));
    if (w.split && w.course) {
      const effort = swimrunEffort(w)!, t = courseSecs(w.course, effort, refs.thresholdPace, refs.css), m = courseTotals(w.course);
      // A typed time holds the change overs too: what the legs don't fill is in the week's time only.
      const whole = w.durationMin != null ? w.durationMin * 60 : t.runS + t.swimS, share = t.runS + t.swimS ? Math.min(1, whole / (t.runS + t.swimS)) : 0;
      for (const k of ["run", "swim"] as const) {
        const r = row(k), secs = Math.round(t[`${k}S`] * share), metres = m[`${k}M`];
        r.weekS += secs;
        r.weekM += metres;
        r.estimated ||= w.durationMin == null;
        if (isDue) { r.soFarS += secs; r.soFarM += metres; }
      }
      const rest = Math.max(0, Math.round(whole - (t.runS + t.swimS) * share));
      plannedBetween += rest;
      if (isDue) { soFarBetween += rest; sessionsSoFar++; }
      sessionsWeek++;
      continue;
    }
    const plan = plannedSecs(w, refs), r = row(sessionRow(s)), guess = r.sport === "swim" && !w.distanceKm && !!w.durationMin;
    const m = guess ? plannedSwimM(w, refs) : metres(r.sport) ? Math.round((w.distanceKm ?? 0) * 1000) : 0;
    r.weekS += plan.s;
    r.weekM += m;
    r.estimated ||= plan.estimated;
    if (guess) r.metresGuessed = true;
    sessionsWeek++;
    if (isDue) {
      r.soFarS += plan.s;
      r.soFarM += m;
      sessionsSoFar++;
    }
  }
  // A walk or some stretching of its own is no training session; one that filled a planned session counted above.
  for (const a of week.extras) if (!["walk", "mobility"].includes(sportOf(a.typeKey))) done(a);

  const list = ORDER.flatMap((k) => rows.get(k) ?? []).filter((r) => r.doneS || r.weekS || r.doneM || r.weekM);
  const sum = (k: "doneS" | "soFarS" | "weekS") => list.reduce((a, r) => a + r[k], 0);
  return { rows: list, doneS: sum("doneS") + between, soFarS: sum("soFarS") + soFarBetween, weekS: sum("weekS") + plannedBetween, sessionsDone, sessionsSoFar, sessionsWeek, estimated: list.some((r) => r.estimated) };
}
