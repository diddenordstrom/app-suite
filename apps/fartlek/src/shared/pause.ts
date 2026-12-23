import { addDays, daysBetween, type ISODate } from "./dates";
import type { AwayKind, AwayPeriod } from "./away";
import { CHECKIN_PAIN_LEVELS, RUN_WORKOUT_TYPES, type PainEntry, type WorkoutType } from "./types";

/*
 * Sick mode (docs/decisions/fartlek-sick-mode.md): a pause any day, saved as a life-calendar period with a reason, so the race
 * skeleton reads it at once. The days are not known ahead: a pause starts today with a short guess at its end, which the runner
 * stretches ("Fortfarande sjuk") or cuts ("Feberfri", "Avsluta") from Idag. The planned sessions on its days are skipped with the
 * reason `sick` (`injury` for an injury, `tired` for no energy), so nothing is caught up (the block re-plan already reads that) and they come back
 * when the pause ends early. An injury keeps its area in the period's `label` and is ended by the way back (`injuryWay`).
 */

/**
 * sickHead: above the neck (runny or blocked nose, a mild sore throat): walks in place of runs, no key sessions.
 * sickBody: below the neck (fever, aches, chills, a chest cough): rest completely until two days after the fever is gone.
 * injury: something hurts when running: no running while it hurts, other training that doesn't hurt is fine.
 * tired: no energy: the plan's runs go, and only the floor is left (shared/floor.ts).
 */
export const PAUSE_REASONS = ["sickHead", "sickBody", "injury", "tired"] as const;
export type PauseReason = (typeof PAUSE_REASONS)[number];

export const PAUSE = {
  /** The days a new pause covers, today included: a guess, stretched from Idag while still ill. */
  firstDays: { sickHead: 3, sickBody: 4, injury: 7, tired: 4 } as Record<PauseReason, number>,
  /** "Still ill" keeps the pause on to at least this many days from today, today included. */
  stillDays: { sickHead: 2, sickBody: 3, injury: 3, tired: 3 } as Record<PauseReason, number>,
  /** Fever-free days in a row before the first run back (whole-body illness). */
  feverFreeDays: 2,
  /** A pause is at most this long: past it the runner marks a break in the life calendar. */
  maxDays: 42,
  /** Days in a row with pain at `lowPain` or less (answered on Idag) before the test jog: a pain-free day, a walk, two more days. */
  testJogAfter: 3,
  /** "Lite": the most pain the way back allows. */
  lowPain: 3,
} as const;

/** What the engine reads: no running at all with a fever; with a head cold, an injury or no energy no runs, but gym and other sport are fine. */
export const pauseKind = (r: PauseReason): { kind: AwayKind; runs: number | null } =>
  r === "sickBody" ? { kind: "off", runs: null } : { kind: "easy", runs: 0 };

/** Session types a pause skips: every run; with a fever also gym and other sport. Rest days stay. */
export function pausesType(r: PauseReason, type: WorkoutType): boolean {
  if (type === "rest") return false;
  return RUN_WORKOUT_TYPES.includes(type) || r === "sickBody";
}

/** The skip reason a pause's sessions get: the block re-plan and the Monday check-in read both as nothing to catch up. */
export const pauseSkip = (r: PauseReason): "sick" | "injury" | "tired" => (r === "injury" || r === "tired" ? r : "sick");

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

/*
 * Words first, the number behind (docs/decisions/fartlek-sick-mode.md): the one pain scale of the whole app, five steps stored as
 * the levels the engine reads (the pain signal counts from 5, the veto and the injury limit from 8). "Changes how I run" (6) meets
 * the repeat limit, "Can't run" (8) the stop limit.
 */
export const PAIN_WORD_NAMES = ["none", "barely", "running", "changes", "cantRun"] as const;
export type PainWord = (typeof PAIN_WORD_NAMES)[number];
/** The five steps with their stored level: 0 and `CHECKIN_PAIN_LEVELS` (2, 4, 6, 8), the one source of the levels. */
export const PAIN_WORDS: readonly { word: PainWord; level: number }[] = PAIN_WORD_NAMES.map((word, i) => ({ word, level: i === 0 ? 0 : CHECKIN_PAIN_LEVELS[i - 1] }));
/** The word for any stored 0–10 level (old entries were logged as 0, 3, 5, 8 or a typed number): 0, 1–3, 4, 5–7, 8–10. */
export function painWord(level: number): PainWord {
  return level <= 0 ? "none" : level <= 3 ? "barely" : level === 4 ? "running" : level <= 7 ? "changes" : "cantRun";
}

/** The highest pain logged on each day for one area. */
function painByDay(pain: PainEntry[], area: string): Map<ISODate, number> {
  const out = new Map<ISODate, number>();
  for (const p of pain) if (p.area === area) out.set(p.date, Math.max(out.get(p.date) ?? 0, p.level));
  return out;
}

/**
 * The way back from an injury: 1 pain-free in daily life, 2 a pain-free walk, 3 a test jog, then back in the plan. `lowDays` are
 * the days in a row, up to the last day answered (today or yesterday), with the area's pain at `PAUSE.lowPain` or less since the
 * pause began; a day not answered breaks the row. The first low day takes step 1, the next ones step 2, and the test jog is
 * offered after `PAUSE.testJogAfter`.
 */
export function injuryWay(pain: PainEntry[], area: string, from: ISODate, today: ISODate): { step: 1 | 2 | 3; lowDays: number; today: number | null; yesterday: number | null } {
  const by = painByDay(pain.filter((p) => p.date >= from && p.date <= today), area);
  let d = by.has(today) ? today : addDays(today, -1);
  let lowDays = 0;
  while (d >= from && by.has(d) && by.get(d)! <= PAUSE.lowPain) { lowDays++; d = addDays(d, -1); }
  const step = lowDays >= PAUSE.testJogAfter ? 3 : lowDays >= 1 ? 2 : 1;
  return { step, lowDays, today: by.get(today) ?? null, yesterday: by.get(addDays(today, -1)) ?? null };
}

/** The area an injury offer is about: the one with the most days among the pain that counted, the latest first on a tie. */
export function offerArea(pain: PainEntry[], dates: ISODate[]): string | null {
  const counted = pain.filter((p) => dates.includes(p.date));
  const days = new Map<string, Set<ISODate>>();
  for (const p of counted) days.set(p.area, (days.get(p.area) ?? new Set()).add(p.date));
  const last = (a: string) => [...days.get(a)!].sort().at(-1)!;
  return [...days.keys()].sort((a, b) => days.get(b)!.size - days.get(a)!.size || last(b).localeCompare(last(a)))[0] ?? null;
}
