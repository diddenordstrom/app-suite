import { inDayOrder } from "./brick";
import type { StepSummary } from "./stepmatch";
import { addDays, daysBetween, type ISODate } from "./dates";
import { matchWeek, type Match } from "./matching";
import type { Activity, Msg, Workout } from "./types";
import { isKeySession, isSwimrun, sportEffortOf, workoutDiscipline } from "./sports";
import { courseTotals } from "./swimrun";
import type { SportWeek } from "./sportweek";
import type { ZoneSecs } from "./zones";
import { r1 } from "./num";

/**
 * Week and month "on track" judgement (D11, D13). Tolerant by design:
 * within ~15 % of the target is on track, and one missed session never alone makes a week "behind".
 * No per-day red marks: unmatched past workouts are neutral "missed", unmatched runs are extras.
 */
export const TOLERANCE = 0.15;
export const OVERREACH = 0.25;
export const DONE_SHARE = 0.9;

export type WeekStatus = "on_track" | "behind" | "overreaching" | "in_progress" | "upcoming" | "no_plan" | "paused";

/** Skip reasons that pause the plan (sick mode, docs/decisions/fartlek-sick-mode.md): a week short for them is paused, never behind. */
export const PAUSE_SKIPS: readonly string[] = ["sick", "injury", "tired"];
export type SessionOutcome = "done" | "short" | "to_do" | "missed" | "skipped" | "dropped" | "upcoming" | "rest";

/** A planned run that is more than 10 % longer than the longest run in the 30 days before it (research §5). */
/** `assumed`: against what the runner profile says a new runner manages, not a run (shared/blocks.ts `RunPoint`). */
export interface Spike { km: number; refKm: number; pct: number; assumed?: true }
export interface SessionView {
  workout: Workout; outcome: SessionOutcome; match: Match | null; activity: Activity | null; spike?: Spike | null;
  /** For a run session with steps: reps in target (added by the plan route). */
  stepSummary?: StepSummary | null;
}
export interface WeekTarget { km: number | null; minutes: number | null; note: string | null }

export interface WeekSummary {
  weekStart: ISODate;
  plannedKm: number;
  plannedMin: number;
  targetKm: number | null;
  actualKm: number;
  actualMin: number;
  runs: number;
  sessions: SessionView[];
  extras: Activity[];
  keyPlanned: number;
  keyDone: number;
  /** What the plan asked for up to now (decision "Numbers: done against the plan so far"): the whole target for a past week, none for a future one. */
  soFarKm: number | null;
  keySoFar: number;
  missed: number;
  status: WeekStatus;
  reasons: Msg[];
  backoff: boolean;
  /** Share of time in zones 1–2 on the sessions planned as easy or long that have a run linked; null when none. */
  easyShare: number | null;
  /** The week in time and per sport; only from the API, and only when it holds a sport that is turned on (server/analysis.ts `withSportWeek`). */
  sportWeek?: SportWeek;
}

/** Below this share of Z1–2 time, easy and long sessions are flagged as not easy (a signal, never a status). */
export const EASY_SHARE_FLAG = 0.8;

/** Z1–2 share over the easy/long sessions that were run. Heart rate is noisy, so this is info, not a verdict. */
export function easySessionShare(sessions: SessionView[], zonesOf: (a: Activity) => ZoneSecs | null = (a) => a.zoneSecs): { share: number; secs: number; count: number } | null {
  let low = 0, all = 0, count = 0;
  for (const s of sessions) {
    if (!s.activity || !s.activity.isRun || (s.workout.type !== "easy" && s.workout.type !== "long")) continue;
    const z = zonesOf(s.activity);
    if (!z) continue;
    const total = z.reduce((a, b) => a + b, 0);
    if (!total) continue;
    low += z[0] + z[1];
    all += total;
    count++;
  }
  return all ? { share: low / all, secs: all, count } : null;
}

const sum = (xs: number[]) => xs.reduce((a, b) => a + b, 0);

/**
 * The run km a session plans. A ride or swim planned with an effort has km of its own sport, never of the run week; one without
 * (planned before sports could be turned on) counts as it always did, so a runner's week keeps its numbers.
 */
export function plannedKmOf(w: Workout): number {
  // A swimrun's run legs are run; its whole distance never is (docs/decisions/fartlek-swimrun.md).
  if (isSwimrun(w)) return w.split ? courseTotals(w.course).runM / 1000 : 0;
  if (w.effort && workoutDiscipline(w) !== "run") return 0;
  if (w.distanceKm != null) return w.distanceKm;
  if (w.durationMin != null && w.type !== "cross" && w.type !== "strength" && w.type !== "rest") return w.durationMin / 6;
  return 0;
}

export function summarizeWeek(
  weekStart: ISODate,
  workouts: Workout[],
  activities: Activity[],
  target: WeekTarget | null,
  today: ISODate,
  zonesOf?: (a: Activity) => ZoneSecs | null,
): WeekSummary {
  const weekEnd = addDays(weekStart, 6);
  const phase: "past" | "current" | "future" = today > weekEnd ? "past" : today < weekStart ? "future" : "current";
  const matches = matchWeek(workouts, activities, zonesOf);
  const byW = new Map(matches.map((m) => [m.workoutId, m]));
  const usedA = new Set(matches.map((m) => m.activityId));
  const aById = new Map(activities.map((a) => [a.id, a]));

  const sessions: SessionView[] = inDayOrder(workouts)
    .map((w) => {
      const match = byW.get(w.id) ?? null;
      const activity = match ? aById.get(match.activityId) ?? null : null;
      let outcome: SessionOutcome;
      if (w.type === "rest") outcome = "rest";
      else if (activity) {
        const planned = plannedKmOf(w);
        outcome = !planned || activity.distanceM / 1000 >= planned * DONE_SHARE || !activity.isRun ? "done" : "short";
      } else if (w.status === "dropped") outcome = "dropped";
      else if (w.status === "skipped") outcome = "skipped";
      else if (phase === "future" || w.date > today) outcome = phase === "future" ? "upcoming" : "to_do";
      else outcome = phase === "past" ? "missed" : "to_do";
      return { workout: w, outcome, match, activity };
    });

  const active = workouts.filter((w) => w.status !== "dropped" && w.type !== "rest");
  const plannedKm = r1(sum(active.map(plannedKmOf)));
  const plannedMin = sum(active.map((w) => w.durationMin ?? (w.distanceKm ?? 0) * 6));
  const runs = activities.filter((a) => a.isRun);
  // The legs have run a swimrun's run legs, so they are in the week's km; it is still no run.
  const onFoot = activities.flatMap((a) => a.segments ?? []).filter((s) => s.sport === "run");
  const actualKm = r1(sum([...runs, ...onFoot].map((a) => a.distanceM)) / 1000);
  const actualMin = Math.round(sum(activities.map((a) => a.durationS)) / 60);
  const targetKm = target?.km ?? (plannedKm || null);
  const keyPlanned = active.filter(isKeySession).length;
  const keyDone = sessions.filter((s) => isKeySession(s.workout) && (s.outcome === "done" || s.outcome === "short")).length;
  const missed = sessions.filter((s) => s.outcome === "missed").length;
  const extras = activities.filter((a) => !usedA.has(a.id));

  // A session is due once its day has passed, or today once it is done, so a morning never reads as behind.
  const due = sessions.filter((s) => s.workout.status !== "dropped" && s.workout.type !== "rest" && (s.workout.date < today || (s.workout.date === today && !!s.activity)));
  const dueKm = sum(due.map((s) => plannedKmOf(s.workout)));
  const soFarKm = !targetKm ? null : phase === "past" ? targetKm : phase === "future" ? 0
    : r1(plannedKm ? (targetKm * dueKm) / plannedKm : (targetKm * daysBetween(weekStart, today)) / 7);
  const keySoFar = phase === "past" ? keyPlanned : phase === "future" ? 0 : due.filter((s) => isKeySession(s.workout)).length;

  // The run km are judged beside the runs missed; a ride or swim missed says nothing about them.
  const missedRuns = sessions.filter((s) => s.outcome === "missed" && !sportEffortOf(s.workout)).length;
  // A week of rides and swims has no km to judge, so its sessions are: behind only when two or more, and over 40 %, were not done.
  const timed = active.filter((w) => sportEffortOf(w)), left = timed.filter((w) => !byW.has(w.id)).length;
  const sessionsShort = !targetKm && left > 1 && left / timed.length > 0.4;

  const reasons: Msg[] = [];
  let status: WeekStatus;
  if (!targetKm && !workouts.length) status = "no_plan";
  else if (phase === "future") status = "upcoming";
  else {
    const ratio = targetKm ? actualKm / targetKm : 1;
    if (targetKm) reasons.push({ key: "reason.kmOf", params: { actual: actualKm, target: r1(targetKm), pct: Math.round(ratio * 100) } });
    // Against the plan so far (docs/decisions/fartlek-numbers.md); a running week adds the whole week.
    if (keyPlanned) reasons.push(phase === "past" ? { key: "reason.keyOf", params: { done: keyDone, planned: keyPlanned } }
      : { key: "reason.keySoFar", params: { done: keyDone, soFar: keySoFar, planned: keyPlanned } });
    if (targetKm && ratio > 1 + OVERREACH) {
      status = "overreaching";
      reasons.push({ key: "reason.wellAbove" });
    } else if (phase === "current") status = "in_progress";
    else if (sessionsShort) status = "behind";
    else if (!targetKm || ratio >= 1 - TOLERANCE) status = "on_track";
    else if (missedRuns === 1 && ratio >= 0.6) {
      status = "on_track";
      reasons.push({ key: "reason.oneMissed" });
    } else status = "behind";
    if (status === "behind" && sessions.some((s) => s.outcome === "skipped" && PAUSE_SKIPS.includes(s.workout.skipReason ?? ""))) {
      status = "paused";
      reasons.push({ key: "reason.paused" });
    }
  }
  return {
    weekStart, plannedKm, plannedMin, targetKm, actualKm, actualMin, runs: runs.length, sessions, extras,
    keyPlanned, keyDone, soFarKm, keySoFar, missed, status, reasons, backoff: /backoff/i.test(target?.note ?? ""),
    easyShare: easySessionShare(sessions, zonesOf)?.share ?? null,
  };
}

export type MonthStatus = "on_track" | "behind" | "overreaching" | "in_progress" | "no_plan";
export interface MonthSummary {
  plannedKm: number; actualKm: number; runs: number; weeks: number; weeksBehind: number; status: MonthStatus; reasons: Msg[];
  /** Planned up to now, and key sessions: planned in the month, done, and due so far. */
  soFarKm: number; keyPlanned: number; keyDone: number; keySoFar: number;
}

/** Month is judged on volume across its weeks; a single behind week does not make it behind. */
export function summarizeMonth(weeks: WeekSummary[], finished: boolean): MonthSummary {
  const plannedKm = r1(sum(weeks.map((w) => w.targetKm ?? 0)));
  const actualKm = r1(sum(weeks.map((w) => w.actualKm)));
  const runs = sum(weeks.map((w) => w.runs));
  const weeksBehind = weeks.filter((w) => w.status === "behind").length;
  const reasons: Msg[] = [];
  let status: MonthStatus;
  if (!plannedKm) status = "no_plan";
  else {
    const ratio = actualKm / plannedKm;
    reasons.push({ key: "reason.kmOf", params: { actual: actualKm, target: plannedKm, pct: Math.round(ratio * 100) } });
    if (weeksBehind) reasons.push({ key: "reason.weeksBehind", params: { count: weeksBehind } });
    if (ratio > 1 + OVERREACH) status = "overreaching";
    else if (!finished) status = "in_progress";
    else if (ratio >= 1 - TOLERANCE || (ratio >= 0.7 && weeksBehind <= 1)) status = "on_track";
    else status = "behind";
  }
  return {
    plannedKm, actualKm, runs, weeks: weeks.length, weeksBehind, status, reasons,
    soFarKm: r1(sum(weeks.map((w) => w.soFarKm ?? 0))),
    keyPlanned: sum(weeks.map((w) => w.keyPlanned)), keyDone: sum(weeks.map((w) => w.keyDone)), keySoFar: sum(weeks.map((w) => w.keySoFar)),
  };
}

