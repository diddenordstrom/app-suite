import { addDays, weekStartOf, type ISODate, type WeekStart } from "./dates";
import type { Exercise, Load, Pattern } from "./gym";
import { muscleWeeks, type MuscleWeeks } from "./gymmuscles";
import { bestSet, volume, type GymEntry } from "./gymplan";
import { KEY_TYPES, type Workout } from "./types";

/*
 * Gym statistics (docs/decisions/fartlek-gym-module.md, "Gym tab"): first how the gym fits the run week
 * (regularity against the plan, legs kept away from the day before a key session), then strength per
 * exercise and volume. A runner cares about the race time, not the leg press, so the run-week part leads.
 * Pure, so the server (and the MCP tool) and the tests share it.
 */

/** Patterns that load the legs hard enough to matter the day before a key session (calves and prevention don't). */
export const HEAVY_LEG_PATTERNS: Pattern[] = ["knee_single", "knee_double", "hinge", "hamstring", "quad"];

export interface StatsSession { id: number; date: ISODate; startedAt: number | null; finishedAt: number | null; entries: GymEntry[] }

export interface GymWeek { start: ISODate; done: number; planned: number; volume: number }
export interface LiftPoint { date: ISODate; value: number }
/** What a lift is followed by: the weight, else reps (body weight without added weight) or seconds held. */
export type LiftUnit = "kg" | "reps" | "s";
export interface LiftTrend { exercise: string; unit: LiftUnit; sessions: number; points: LiftPoint[]; first: number; last: number }

export interface GymStats {
  from: ISODate; to: ISODate;
  weeks: GymWeek[];
  sessions: number;
  /** Planned gym sessions in the period that count against the done ones (not dropped). */
  planned: number;
  /** Mean length of the sessions with a start and a finish, in minutes. */
  minutes: number | null;
  /** Sessions with heavy leg work, and how many of them fell the day before a key session. */
  legSessions: number;
  legsBeforeKey: number;
  /** Sessions followed by a day without a key session (the next day can stay easy). */
  easyAfter: number;
  lifts: LiftTrend[];
  /** Weighted sets per muscle, week by week and on average. */
  muscles: MuscleWeeks;
}

/** Whether a session loaded the legs: a work set with weight on a heavy leg pattern. */
export function heavyLegs(entries: GymEntry[], exerciseOf: (id: string) => Exercise): boolean {
  return entries.some((e) => {
    const ex = exerciseOf(e.exercise);
    const pattern = e.slot ?? ex.pattern;
    return HEAVY_LEG_PATTERNS.includes(pattern) && ex.load !== "time" && e.sets.some((s) => s.kind === "work");
  });
}

/** The best set of an entry in each unit it has: the heaviest weight, the most reps, the longest hold. */
function liftValues(entry: GymEntry, load: Load): Partial<Record<LiftUnit, number>> {
  const b = bestSet(entry.sets);
  if (!b) return {};
  if (load === "time") return b.seconds ? { s: b.seconds } : {};
  return { ...(b.kg ? { kg: b.kg } : {}), ...(b.reps ? { reps: b.reps } : {}) };
}

/**
 * The statistics for `weeks` weeks ending with the week of `to`. `workouts` must cover the period and the day
 * after it (key sessions the day after a gym session).
 */
export function gymStats(sessions: StatsSession[], workouts: Workout[], to: ISODate, weeks: number, weekStart: WeekStart, exerciseOf: (id: string) => Exercise, ownOf?: (id: string) => Exercise | null, maxLifts = 6): GymStats {
  const first = addDays(weekStartOf(to, weekStart), -7 * (weeks - 1));
  const inRange = sessions.filter((s) => s.date >= first && s.date <= to).sort((a, b) => a.date.localeCompare(b.date) || (a.startedAt ?? 0) - (b.startedAt ?? 0));
  const live = workouts.filter((w) => w.status !== "dropped");
  const keyDays = new Set(live.filter((w) => KEY_TYPES.includes(w.type)).map((w) => w.date));
  const plannedGym = live.filter((w) => w.type === "strength" && w.date >= first && w.date <= to);

  const ws: GymWeek[] = Array.from({ length: weeks }, (_, i) => {
    const start = addDays(first, 7 * i), end = addDays(start, 6);
    const done = inRange.filter((s) => s.date >= start && s.date <= end);
    return {
      start, done: done.length,
      // A week with more sessions than planned counts as fully planned, so "done of planned" never reads 3 of 2.
      planned: Math.max(done.length, plannedGym.filter((w) => w.date >= start && w.date <= end).length),
      volume: Math.round(done.reduce((v, s) => v + volume(s.entries), 0)),
    };
  });

  const timed = inRange.filter((s) => s.startedAt && s.finishedAt && s.finishedAt > s.startedAt);
  const legs = inRange.filter((s) => heavyLegs(s.entries, exerciseOf));

  // Per exercise and unit, the best value of each day. An exercise is followed in kg when it had weight at
  // least twice (body-weight work with added weight), else in reps or seconds.
  const byExercise = new Map<string, Partial<Record<LiftUnit, LiftPoint[]>>>();
  for (const s of inRange) for (const e of s.entries) {
    const units = byExercise.get(e.exercise) ?? {};
    for (const [unit, v] of Object.entries(liftValues(e, exerciseOf(e.exercise).load)) as [LiftUnit, number][]) {
      const pts = (units[unit] ??= []);
      const same = pts.find((p) => p.date === s.date);
      if (same) same.value = Math.max(same.value, v); else pts.push({ date: s.date, value: v });
    }
    byExercise.set(e.exercise, units);
  }
  const lifts = [...byExercise.entries()]
    .flatMap(([exercise, units]): LiftTrend[] => {
      const unit = (["kg", "s", "reps"] as const).find((u) => (units[u]?.length ?? 0) >= 2);
      const points = unit ? units[unit]! : [];
      return unit ? [{ exercise, unit, sessions: points.length, points, first: points[0].value, last: points[points.length - 1].value }] : [];
    })
    .sort((a, b) => b.sessions - a.sessions || b.points[b.points.length - 1].date.localeCompare(a.points[a.points.length - 1].date))
    .slice(0, maxLifts);

  return {
    from: first, to, weeks: ws,
    sessions: inRange.length,
    planned: ws.reduce((n, w) => n + w.planned, 0),
    minutes: timed.length ? Math.round(timed.reduce((m, s) => m + (s.finishedAt! - s.startedAt!), 0) / timed.length / 60000) : null,
    legSessions: legs.length,
    legsBeforeKey: legs.filter((s) => keyDays.has(addDays(s.date, 1))).length,
    easyAfter: inRange.filter((s) => !keyDays.has(addDays(s.date, 1))).length,
    lifts,
    muscles: muscleWeeks(ws.map((w) => inRange.filter((s) => s.date >= w.start && s.date <= addDays(w.start, 6)).flatMap((s) => s.entries)), ownOf),
  };
}
