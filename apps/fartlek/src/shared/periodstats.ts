/**
 * Period stats (docs/decisions/fartlek-period-stats.md): the contract between the server's
 * GET /api/stats and the Statistik page. Running only; gym and other sports are left out.
 */
import type { ISODate } from "./dates";

/** Half-width of the "at threshold" and "at target pace" bands, as a share of the pace (±3.5 %). */
export const BAND_SHARE = 0.035;
/** Bars the weekly chart shows at least, and planned weeks ahead it adds when the period reaches this week. */
export const MIN_WEEKS = 8;
export const AHEAD_WEEKS = 4;

/** Seconds a run spent in each measure. Pace bands are judged on GAP, pace when the stream has none. */
export interface BandSecs {
  /** Moving seconds with a usable sample (the base for shares). */
  totalS: number;
  /** HR zones 1–5 (the runner's zones from the stream, else Garmin's). */
  zones: [number, number, number, number, number];
  /** Slower than the threshold band, inside it, faster than it. Zero when no threshold held on the run's date. */
  belowS: number;
  atS: number;
  overS: number;
  /** Inside today's target-pace band. Zero when there is no target. */
  targetS: number;
}

/** Inclusive date range. */
export interface Period { from: ISODate; to: ISODate }

export interface PeriodTotals extends BandSecs {
  period: Period;
  runs: number;
  /** Summed elapsed duration of the runs (Garmin's duration), the "Löptid" figure. */
  durationS: number;
  distanceKm: number;
  longestKm: number;
  /** Share of time in zones 1–2, 0–1; null without zone data. */
  easyShare: number | null;
  /** Planned and done for the period, from the plan (workouts). */
  plan: { km: number; doneKm: number; sessions: number; doneSessions: number; key: number; doneKey: number; long: number; doneLong: number };
  /** Fitness, fatigue and form on the period's last day (today while it runs); null without any load. */
  form: { date: ISODate; ctl: number; atl: number; tsb: number; formPct: number } | null;
}

/** A planned week may grow at most this share over the larger of the two weeks before it (the old Trends rule). */
export const RAMP_LIMIT = 0.1;

/** How much a planned week grows over the larger plan of the two weeks before, when that is over `RAMP_LIMIT`; else null. */
export function rampOver(planned: number | null, prev: (number | null)[]): number | null {
  const base = Math.max(0, ...prev.map((p) => p ?? 0));
  if (!planned || base <= 0) return null;
  const grow = planned / base - 1;
  return grow > RAMP_LIMIT + 1e-9 ? Math.round(grow * 100) / 100 : null;
}

/** One week of the "Km per vecka" chart. */
export interface StatsWeek {
  weekStart: ISODate;
  week: number;
  /** Run km done (so far, for the current week; 0 ahead). */
  km: number;
  /** The week's plan: its km target, else the planned sessions' km; null without a plan. */
  plannedKm: number | null;
  current: boolean;
  future: boolean;
  longestKm: number;
  /** Seconds in zones 1–2, 3 and 4–5 over the week's runs. */
  intensity: { low: number; mid: number; high: number };
  /** Growth over the two weeks before when a planned (current or future) week breaks `RAMP_LIMIT`, else null. */
  ramp: number | null;
}

export interface RunRow {
  id: string;
  date: ISODate;
  name: string;
  distanceKm: number;
  durationS: number;
  /** Planned session kind when the run matched a workout ("threshold", "intervals", "long", "easy"…), else null. */
  kind: string | null;
  bands: BandSecs;
}

export interface PaceBand { pace: number; low: number; high: number }

export interface StatsResponse {
  a: PeriodTotals;
  b: PeriodTotals;
  /** Threshold that holds today (past runs are judged against the one on their date); null without one. */
  threshold: PaceBand | null;
  /** Today's target pace: the next A race with a goal or race pace. Null hides the target rows. */
  target: (PaceBand & { raceName: string; distanceKm: number; goalSeconds: number | null }) | null;
  /** Runs in period A, newest first. */
  runs: RunRow[];
  /** Runs in period B, newest first (for "Dag mot dag" and the B ribbon). */
  runsB: RunRow[];
  /**
   * The weeks of the "Km per vecka" chart, oldest first: from period A's first week, padded back to at
   * least `MIN_WEEKS`; when A reaches this week, the planned weeks ahead (to the block's end with
   * `ahead=block`, else `AHEAD_WEEKS`), as far as a plan exists.
   */
  weeks: StatsWeek[];
  /** Blocks overlapping those weeks. */
  blocks: { id: number; name: string; startWeek: ISODate; weeks: number }[];
  /** Runs whose bands are still being computed (the page can say "räknar…" and reload). */
  pending: number;
}
