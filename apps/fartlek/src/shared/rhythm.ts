import { addDays, daysBetween, weekStartOf, type ISODate, type WeekStart } from "./dates";

/*
 * Utveckling's Ramp and Variation i veckan cards (docs/decisions/fartlek-ramp-monotony.md): the weekly change in
 * fitness, and Foster's monotony and strain, both from the series the fitness model already draws.
 */

/** The series points these functions read: what `pmc` gives, nothing more. */
export interface RhythmPoint { date: ISODate; ctl: number; load: number; projected?: boolean }

export interface RampWeek {
  weekStart: ISODate;
  /** Fitness at the end of the week (today's, for the week still running; the forecast's, for a planned one). */
  ctlEnd: number;
  /** `ctlEnd` minus the end of the week before. */
  ramp: number;
  /** A forecast from the plan, not a measured week. */
  planned: boolean;
  /** The week holds today. */
  current: boolean;
  /** The week is over (or ends today): only these count towards the mean. */
  complete: boolean;
}

/** Past weeks the Ramp card shows, and forecast weeks after them. */
export const RAMP = { weeks: 12, ahead: 2, mean: 4 } as const;

/**
 * Fitness at the end of each of the last `weeks` weeks minus the end of the week before, then up to `ahead` coming weeks
 * from the forecast (only whole weeks the forecast reaches). The week holding `today` ends at today's fitness.
 */
export function rampWeeks(series: RhythmPoint[], today: ISODate, weekStart: WeekStart = "monday", weeks = RAMP.weeks, ahead = RAMP.ahead): RampWeek[] {
  const ctlOn = new Map(series.map((p) => [p.date, p.ctl]));
  const thisWeek = weekStartOf(today, weekStart);
  const out: RampWeek[] = [];
  for (let i = -(weeks - 1); i <= ahead; i++) {
    const start = addDays(thisWeek, i * 7), end = addDays(start, 6);
    const planned = i > 0, current = i === 0;
    const endDay = current ? today : end;
    const to = ctlOn.get(endDay), from = ctlOn.get(addDays(start, -1));
    if (to == null || from == null) { if (planned) break; continue; }
    out.push({ weekStart: start, ctlEnd: to, ramp: to - from, planned, current, complete: !planned && end <= today });
  }
  return out;
}

/** Mean ramp of the last `n` finished weeks, with its share of fitness now; null without any. */
export function meanRamp(weeks: RampWeek[], ctlNow: number, n: number = RAMP.mean): { mean: number; pct: number | null } | null {
  const done = weeks.filter((w) => w.complete).slice(-n);
  if (!done.length) return null;
  const mean = done.reduce((s, w) => s + w.ramp, 0) / done.length;
  return { mean, pct: ctlNow > 0 ? (mean / ctlNow) * 100 : null };
}

export interface Monotony {
  /** Days counted (rest days are zeros). */
  days: number;
  total: number;
  mean: number;
  /** Population standard deviation of the daily load. */
  sd: number;
  /** Mean ÷ SD; null when the SD is zero (no load at all, or the same load every day). */
  monotony: number | null;
  /** Total load × monotony. */
  strain: number | null;
}

/** Foster's monotony and strain (1998) of a run of daily loads, rest days as 0. */
export function monotonyOf(daily: number[]): Monotony {
  const n = daily.length;
  const total = daily.reduce((s, v) => s + v, 0);
  const mean = n ? total / n : 0;
  const sd = n ? Math.sqrt(daily.reduce((s, v) => s + (v - mean) ** 2, 0) / n) : 0;
  const monotony = sd > 1e-9 ? mean / sd : null;
  return { days: n, total, mean, sd, monotony, strain: monotony == null ? null : total * monotony };
}

export interface WeekRhythm extends Monotony {
  weekStart: ISODate;
  /** Daily load, one per day of the week; null for days still to come. */
  loads: (number | null)[];
  current: boolean;
  /** The week is over (or ends today). */
  complete: boolean;
}

/** A week still running needs this many days before its monotony means anything (two days say nothing about a week). */
export const MIN_DAYS = 4;

/** The last `weeks` weeks of daily load as monotony and strain; the running week counts the days so far. */
export function weekRhythms(series: RhythmPoint[], today: ISODate, weekStart: WeekStart = "monday", weeks = RAMP.weeks): WeekRhythm[] {
  const loadOn = new Map(series.filter((p) => !p.projected).map((p) => [p.date, p.load]));
  const thisWeek = weekStartOf(today, weekStart);
  const out: WeekRhythm[] = [];
  for (let i = -(weeks - 1); i <= 0; i++) {
    const start = addDays(thisWeek, i * 7);
    const elapsed = Math.min(7, daysBetween(start, today) + 1);
    const loads = Array.from({ length: 7 }, (_, d) => (d < elapsed ? loadOn.get(addDays(start, d)) ?? 0 : null));
    const counted = loads.slice(0, elapsed).map((l) => l ?? 0);
    const m = monotonyOf(counted);
    const enough = elapsed >= MIN_DAYS;
    out.push({ ...m, ...(enough ? {} : { monotony: null, strain: null }), weekStart: start, loads, current: i === 0, complete: elapsed === 7 });
  }
  return out;
}
