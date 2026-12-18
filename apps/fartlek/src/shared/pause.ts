import { addDays, daysBetween, type ISODate } from "./dates";
import type { AwayKind, AwayPeriod } from "./away";
import { RUN_WORKOUT_TYPES, type WorkoutType } from "./types";

/*
 * Sick mode (docs/decisions/fartlek-sick-mode.md): a pause any day, saved as a life-calendar period with a reason, so the race
 * skeleton reads it at once. The days are not known ahead: a pause starts today with a short guess at its end, which the runner
 * stretches ("Fortfarande sjuk") or cuts ("Feberfri", "Avsluta") from Idag. The planned sessions on its days are skipped with the
 * reason `sick`, so nothing is caught up (the block re-plan already reads that) and they come back when the pause ends early.
 */

/**
 * sickHead: above the neck (runny or blocked nose, a mild sore throat): walks in place of runs, no key sessions.
 * sickBody: below the neck (fever, aches, chills, a chest cough): rest completely until two days after the fever is gone.
 */
export const PAUSE_REASONS = ["sickHead", "sickBody"] as const;
export type PauseReason = (typeof PAUSE_REASONS)[number];

export const PAUSE = {
  /** The days a new pause covers, today included: a guess, stretched from Idag while still ill. */
  firstDays: { sickHead: 3, sickBody: 4 } as Record<PauseReason, number>,
  /** "Still ill" keeps the pause on to at least this many days from today, today included. */
  stillDays: { sickHead: 2, sickBody: 3 } as Record<PauseReason, number>,
  /** Fever-free days in a row before the first run back (whole-body illness). */
  feverFreeDays: 2,
  /** A pause is at most this long: past it the runner marks a break in the life calendar. */
  maxDays: 42,
} as const;

/** What the engine reads: no running at all with a fever; with a head cold no runs, but gym and other sport are fine. */
export const pauseKind = (r: PauseReason): { kind: AwayKind; runs: number | null } =>
  r === "sickBody" ? { kind: "off", runs: null } : { kind: "easy", runs: 0 };

/** Session types a pause skips: every run; with a fever also gym and other sport. Rest days stay. */
export function pausesType(r: PauseReason, type: WorkoutType): boolean {
  if (type === "rest") return false;
  return RUN_WORKOUT_TYPES.includes(type) || r === "sickBody";
}

/** The pause today falls in (a period with a reason), if any. */
export const pauseOn = (periods: AwayPeriod[], d: ISODate): (AwayPeriod & { reason: PauseReason }) | null =>
  (periods.find((p) => p.reason && p.from <= d && d <= p.to) as (AwayPeriod & { reason: PauseReason }) | undefined) ?? null;

/** A new pause from today. */
export const newPause = (r: PauseReason, today: ISODate): { from: ISODate; to: ISODate } => ({ from: today, to: addDays(today, PAUSE.firstDays[r] - 1) });

export type PauseAction = "still" | "feverFree" | "end";
export const PAUSE_ACTIONS: readonly PauseAction[] = ["still", "feverFree", "end"];

/**
 * The pause's last day after an answer on Idag: still ill stretches it to at least `stillDays` from today (never past `maxDays`
 * from its start); fever-free today leaves `feverFreeDays` - 1 more days (whole-body illness only); end stops it yesterday, so
 * today's sessions come back. null = the pause started today and ends: it is removed.
 */
export function pauseTo(p: { from: ISODate; to: ISODate; reason: PauseReason }, action: PauseAction, today: ISODate): ISODate | null {
  const cap = addDays(p.from, PAUSE.maxDays - 1);
  if (action === "still") {
    const want = addDays(today, PAUSE.stillDays[p.reason] - 1);
    return want > p.to ? (want < cap ? want : cap) : p.to;
  }
  if (action === "feverFree" && p.reason === "sickBody") return addDays(today, PAUSE.feverFreeDays - 1);
  const end = addDays(today, -1);
  return end < p.from ? null : end;
}

/** The pause's day number today (1 = its first day). */
export const pauseDay = (from: ISODate, today: ISODate) => daysBetween(from, today) + 1;
