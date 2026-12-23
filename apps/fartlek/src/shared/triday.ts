import { OVERREACH, PAUSE_SKIPS, TOLERANCE, type MonthStatus, type SessionView, type WeekStatus, type WeekSummary } from "./compliance";
import { addDays, range, type ISODate } from "./dates";
import { sportOf } from "./load";
import { slotAt } from "./slot";
import { disciplineOf, workoutDiscipline } from "./sports";
import { activityRow, plannedSecs, sessionRow, type PlanRefs, type SportKey, type SportWeek } from "./sportweek";
import { isTriSport, type Activity, type SportChoice, type Workout } from "./types";

/*
 * Home when the week holds more than running (docs/decisions/fartlek-triathlon.md): the day's sessions in the order they go, what
 * the day's next one is and what the earlier ones did to it, the bars' parts, and how a finished week in time is judged. Pure.
 */

/** One session in a day's bar. `missed`: its day has passed and nothing filled it. */
export interface DayPart { sport: SportKey; state: "done" | "planned" | "missed"; secs: number; /** Worked out from a distance. */ estimated: boolean; workout: Workout | null }
export interface WeekDay { date: ISODate; parts: DayPart[] }

type Done = Pick<Activity, "id" | "name" | "typeKey" | "isRun" | "date" | "startTimeLocal" | "distanceM" | "durationS" | "segments">;
/** A row on the "Idag" card: a session planned today, or something done today that belonged to another day or to none. */
export interface DayRow { sport: SportKey; state: "done" | "planned" | "skipped"; secs: number; estimated: boolean; load: number; workout: Workout | null; activity: Done | null }
export interface MixedDay { rows: DayRow[]; secs: number; load: number; estimated: boolean }

export interface MixedMonth { doneS: number; soFarS: number; weekS: number; status: MonthStatus; weeks: { weekStart: ISODate; doneS: number; weekS: number }[] }
/** What Home gets beside a runner's numbers, only when a sport that is turned on is part of them. */
export interface HomeTri {
  days?: WeekDay[];
  day?: MixedDay;
  month?: MixedMonth;
  /** The latest ride or swim, when it is newer than the latest run. */
  last?: Activity & { load: number };
}

type Week = Pick<WeekSummary, "weekStart" | "sessions" | "extras">;
type Item = { session: SessionView | null; activity: Activity | null };

const ENDS = { am: 11 * 60, noon: 14 * 60, pm: 23 * 60 } as const;
const startMin = (a: Activity) => (slotAt(a.startTimeLocal) ? Number(a.startTimeLocal.slice(11, 13)) * 60 + (Number(a.startTimeLocal.slice(14, 16)) || 0) : 24 * 60);
/** Walks and stretching are no training sessions of their own, as in the week's sums (sportweek.ts). */
const counts = (a: Activity) => !["walk", "mobility"].includes(sportOf(a.typeKey));

/** The day's sessions as the plan orders them, with whatever else was done put in by the clock. */
function inOrder(own: SessionView[], other: Item[], date: ISODate): Item[] {
  const out: Item[] = own.map((session) => ({ session, activity: session.activity }));
  const at = (i: Item) => (i.activity?.date === date ? startMin(i.activity) : i.session?.workout.slot ? ENDS[i.session.workout.slot] : 24 * 60);
  for (const o of other.slice().sort((a, b) => startMin(a.activity!) - startMin(b.activity!))) {
    const n = out.findIndex((i) => at(i) > startMin(o.activity!));
    out.splice(n < 0 ? out.length : n, 0, o);
  }
  return out;
}

/** What was done on the date without being one of its own sessions: an extra, or a session planned for another day. */
const doneElsewhere = (week: Week, date: ISODate): Item[] => [
  ...week.sessions.filter((s) => s.activity?.date === date && s.workout.date !== date).map((session) => ({ session, activity: session.activity })),
  ...week.extras.filter((a) => a.date === date && counts(a)).map((activity) => ({ session: null, activity })),
];
const planned = (s: SessionView) => s.workout.type !== "rest" && s.workout.status !== "dropped";
/** A session a pause skipped is no longer asked for. */
const paused = (s: SessionView) => s.workout.status === "skipped" && PAUSE_SKIPS.includes(s.workout.skipReason ?? "");

/** The week's bars: what was done stands on the day it was done, what is left on the day it is planned. */
export function weekDays(week: Week, refs: PlanRefs, today: ISODate): WeekDay[] {
  return range(week.weekStart, addDays(week.weekStart, 6)).map((date) => {
    const own = week.sessions.filter((s) => s.workout.date === date && (s.activity ? s.activity.date === date : planned(s) && !paused(s)));
    const parts = inOrder(own, doneElsewhere(week, date), date).map(({ session, activity }): DayPart => {
      const workout = session?.workout ?? null;
      if (activity) return { sport: activityRow(activity), state: "done", secs: Math.round(activity.durationS), estimated: false, workout };
      const p = plannedSecs(workout!, refs);
      return { sport: sessionRow(session!), state: date < today ? "missed" : "planned", secs: p.s, estimated: p.estimated, workout };
    });
    return { date, parts };
  });
}

/** Today's card, when a ride or a swim of a sport that is on is part of the day; else undefined, and the card is a runner's. */
export function mixedDay(week: Week, sports: readonly SportChoice[], refs: PlanRefs, today: ISODate, loads: { done: (a: Activity) => number; planned: (w: Workout) => number }): MixedDay | undefined {
  const rows = inOrder(week.sessions.filter((s) => s.workout.date === today && planned(s)), doneElsewhere(week, today), today).map(({ session, activity }): DayRow => {
    const workout = session?.workout ?? null;
    if (activity) {
      const { id, name, typeKey, isRun, date, startTimeLocal, distanceM, durationS, segments } = activity;
      return { sport: activityRow(activity), state: "done", secs: Math.round(durationS), estimated: false, load: loads.done(activity), workout, activity: { id, name, typeKey, isRun, date, startTimeLocal, distanceM, durationS, ...(segments ? { segments } : {}) } };
    }
    const p = plannedSecs(workout!, refs);
    return { sport: sessionRow(session!), state: workout!.status === "skipped" ? "skipped" : "planned", secs: p.s, estimated: p.estimated, load: loads.planned(workout!), workout, activity: null };
  });
  const on = (d: ReturnType<typeof disciplineOf>) => isTriSport(d) && sports.includes(d);
  if (!rows.some((r) => r.sport === "swimrun" || (r.workout && on(workoutDiscipline(r.workout))) || (r.activity && on(disciplineOf(r.activity.typeKey))))) return undefined;
  // A session of today's that was done on another day took nothing of this one.
  const sum = rows.filter((r) => r.state === "planned" || r.activity?.date === today);
  return { rows, secs: sum.reduce((a, r) => a + r.secs, 0), load: sum.reduce((a, r) => a + r.load, 0), estimated: sum.some((r) => r.estimated) };
}

/** A ride or a run this long is felt in the legs in a session later the same day. */
export const CARRY_MIN_S = 45 * 60;

export interface DayHead {
  /** The first session not done yet; null when nothing is left. */
  next: DayRow | null;
  /** The session straight after it, when the two are a brick and neither is done. */
  brick: DayRow | null;
  /** What was ridden before a run, or run before a ride, today: the legs start tired. Swimming spares them, both ways. */
  carry: { sport: "bike" | "run"; secs: number } | null;
}
export function dayHead(day: MixedDay, today: ISODate): DayHead {
  const next = day.rows.find((r) => r.state === "planned") ?? null;
  if (!next) return { next, brick: null, carry: null };
  const brick = day.rows.find((r) => r.state === "planned" && r.workout?.brickOf != null && r.workout.brickOf === next.workout?.id) ?? null;
  const from = next.sport === "run" ? "bike" : next.sport === "bike" ? "run" : null;
  const secs = day.rows.filter((r) => r.sport === from && r.state === "done" && r.activity?.date === today).reduce((a, r) => a + r.secs, 0);
  return { next, brick, carry: from && secs >= CARRY_MIN_S ? { sport: from, secs } : null };
}

/** The other half of the brick a session is in; null for an ordinary session. Moving either to another day breaks the link. */
export function brickHalf(sessions: SessionView[], id: number): Workout | null {
  const w = sessions.find((s) => s.workout.id === id)?.workout;
  return (w && sessions.find((s) => (w.brickOf != null ? s.workout.id === w.brickOf : s.workout.brickOf === w.id))?.workout) ?? null;
}

/** Runs of a day for a run week's bar: planned and run km, one part per session. A run fills the day's own open session before it is a part of its own. */
export interface RunPart { planned: number; ran: number }
export function runParts(own: { planned: number; ran: number }[], others: number[]): RunPart[] {
  const parts = own.filter((p) => p.planned > 0 || p.ran > 0).map((p) => ({ ...p }));
  for (const km of others) {
    if (km <= 0) continue;
    const open = parts.find((p) => p.ran === 0);
    if (open) open.ran = km;
    else parts.push({ planned: 0, ran: km });
  }
  return parts;
}

type Judged = Pick<WeekSummary, "weekStart" | "status" | "missed" | "sessions"> & { sportWeek?: SportWeek };
/**
 * How a week with more than running went, on its time. `summarizeWeek` judges the run km, so one missed run in a week of rides
 * and swims read as "behind". The same limits as there: within 15 % is on track, and one missed session alone never makes it behind.
 */
export function mixedStatus(w: Judged, today: ISODate): WeekStatus {
  const sw = w.sportWeek;
  if (!sw || !sw.weekS || w.status === "upcoming" || w.status === "no_plan") return w.status;
  const ratio = sw.doneS / sw.weekS;
  if (ratio > 1 + OVERREACH) return "overreaching";
  if (today <= addDays(w.weekStart, 6)) return "in_progress"; // never behind before it is over
  if (ratio >= 1 - TOLERANCE || (w.missed === 1 && ratio >= 0.6)) return "on_track";
  return w.sessions.some((s) => s.outcome === "skipped" && paused(s)) ? "paused" : "behind";
}

/** The month in time, by the limits of `summarizeMonth`. */
export function mixedMonth(weeks: (Judged & { sportWeek: SportWeek })[], finished: boolean, today: ISODate): MixedMonth {
  const sum = (k: "doneS" | "soFarS" | "weekS") => weeks.reduce((a, w) => a + w.sportWeek[k], 0);
  const doneS = sum("doneS"), weekS = sum("weekS"), behind = weeks.filter((w) => mixedStatus(w, today) === "behind").length;
  const ratio = weekS ? doneS / weekS : 0;
  const status: MonthStatus = !weekS ? "no_plan" : ratio > 1 + OVERREACH ? "overreaching" : !finished ? "in_progress"
    : ratio >= 1 - TOLERANCE || (ratio >= 0.7 && behind <= 1) ? "on_track" : "behind";
  return { doneS, soFarS: sum("soFarS"), weekS, status, weeks: weeks.map((w) => ({ weekStart: w.weekStart, doneS: w.sportWeek.doneS, weekS: w.sportWeek.weekS })) };
}
