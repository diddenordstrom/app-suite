/**
 * Period stats (docs/decisions/fartlek-period-stats.md): the contract between the server's
 * GET /api/stats and the Statistik page. Running only; gym and other sports are left out.
 */
import type { ISODate } from "./dates";
import type { PaceZoneBounds, PowerZoneBounds } from "./types";
import type { ZoneSecs } from "./zones";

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

/**
 * Seconds in the five pace zones, and in the five power zones when a run had power (null otherwise), beside the heart-rate
 * `zones` (docs/decisions/fartlek-pace-power-zones.md). Zone 1 is the easiest (slowest, lowest watts), zone 5 over threshold.
 * Pace zones follow the threshold pace on each run's date; power zones the critical power of the run's date.
 */
export interface ZoneTimesField {
  paceZoneSecs?: ZoneSecs;
  powerZoneSecs?: ZoneSecs | null;
}

/** The pace and power zone bounds that hold today, with whether they come from the threshold / critical power (automatic) or are the runner's own. */
export interface ZoneBoundsToday {
  /** Upper bounds of pace zones 1–4 in s/km, slowest first; null without a threshold pace and without own bounds. */
  pace: { bounds: PaceZoneBounds; auto: boolean } | null;
  /** Upper bounds of power zones 1–4 in W; null without power or critical power. */
  power: { bounds: PowerZoneBounds; auto: boolean; cp: number | null } | null;
}

/** Inclusive date range. */
export interface Period { from: ISODate; to: ISODate }

export interface PeriodTotals extends BandSecs, ZoneTimesField {
  period: Period;
  runs: number;
  /** Summed elapsed duration of the runs (Garmin's duration), the "Löptid" figure. */
  durationS: number;
  distanceKm: number;
  longestKm: number;
  /** Share of time in zones 1–2, 0–1; null without zone data. */
  easyShare: number | null;
  /** Planned and done for the period, from the plan (workouts). */
  plan: { km: number; doneKm: number; sessions: number; doneSessions: number; key: number; doneKey: number; long: number; doneLong: number;
    /** The plan so far (docs/decisions/fartlek-numbers.md): what was due by today, the same four measures as the whole period. */
    soFar: { km: number; sessions: number; key: number; long: number } };
  /** Fitness, fatigue and form on the period's last day (today while it runs); null without any load. */
  form: { date: ISODate; ctl: number; atl: number; tsb: number; formPct: number } | null;
}

/** A planned session is due once its day has passed, or today once it is done, so a morning never reads as behind. */
export function isDue(date: ISODate, today: ISODate, done: boolean): boolean {
  return date < today || (date === today && done);
}

/**
 * The engine's cap (km, `engineWeekCap` in blockplan.ts) when a planned week's km goes past it, else null. Half a km of slack:
 * the engine rounds weeks to the half km and the weeks before are summed from sessions.
 */
export function overCap(planned: number | null, cap: number | null): number | null {
  return planned && cap != null && planned > cap + 0.5 ? Math.round(cap * 10) / 10 : null;
}

/** One week of the "Km per vecka" chart. */
export interface StatsWeek extends ZoneTimesField {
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
  /** The engine's cap on a planned (current or future) week when its plan goes past it (`overCap`), else null. */
  overCap: number | null;
}

export interface RunRow extends ZoneTimesField {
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
  /** The pace and power zone bounds in use today (the seconds above are judged on each run's own date). */
  zoneBounds?: ZoneBoundsToday;
  /** Runs whose bands are still being computed (the page can say "räknar…" and reload). */
  pending: number;
}
