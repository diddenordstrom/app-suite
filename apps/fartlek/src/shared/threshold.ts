import { daysBetween, type ISODate } from "./dates";
import { gapRatio, gapSpeeds } from "./gap";
import type { Lap, Stream, Threshold } from "./types";

/**
 * Which laps of a threshold session are the work (Garmin leaves lap intensity empty). Work and rest
 * differ a lot in pace (5:10 vs 9:40), so the rule looks for laps that are *trying* to be intervals.
 * Laps are judged on grade-adjusted pace (GAP) when the stream has altitude (`withGap`), else on raw pace,
 * so a rep up a hill is not "too slow" and doesn't drop out of the work.
 * docs/decisions/fartlek-interval-laps.md, docs/decisions/fartlek-structured-workouts.md
 */
export const INTERVAL = {
  /** Shorter laps are rest, strides or warm-up bits. */
  minS: 180,
  /** With an estimate: at most this much slower than threshold pace counts as work (slower than the range shows as "too slow"). */
  overEstimatePct: 10,
  /** Without one: laps within this of the fastest form the work group… */
  nearFastestPct: 10,
  /** …and laps within this of the group's median pace count, so one fast rep doesn't set the bar. */
  nearMedianPct: 5,
} as const;

/** A lap with its grade-adjusted distance (m): null or missing without altitude, then the raw distance is judged. */
export type GapLap = Lap & { gapM?: number | null };

/** The laps with their grade-adjusted metres, from the stream's GAP over each lap (shared/gap.ts). Unchanged without a stream with altitude. */
export function withGap<L extends Lap>(laps: L[], stream: Stream | null): (L & { gapM: number | null })[] {
  const gs = stream ? gapSpeeds(stream) : null;
  return laps.map((l) => {
    const ratio = stream && gs && l.startS != null && l.distanceM > 0 ? gapRatio(stream, l.startS, l.startS + l.durationS, gs) : null;
    return { ...l, gapM: ratio == null ? null : l.distanceM * ratio };
  });
}

export function intervalLaps<L extends GapLap>(laps: L[], estimatePace?: number | null): L[] {
  const long = laps.filter((l) => l.durationS >= INTERVAL.minS && l.distanceM > 0);
  if (!long.length) return [];
  if (estimatePace) {
    const work = long.filter((l) => judgedPace(l) <= estimatePace * (1 + INTERVAL.overEstimatePct / 100));
    // An estimate that's far too fast finds nothing; fall back so the session can still correct it.
    if (work.length) return work;
  }
  const speed = (l: GapLap) => (l.gapM ?? l.distanceM) / l.durationS;
  const fastest = Math.max(...long.map(speed));
  const group = long.map(speed).filter((s) => s >= fastest * (1 - INTERVAL.nearFastestPct / 100)).sort((a, b) => a - b);
  const mid = group.length / 2;
  const median = group.length % 2 ? group[Math.floor(mid)] : (group[mid - 1] + group[mid]) / 2;
  return long.filter((l) => speed(l) >= median * (1 - INTERVAL.nearMedianPct / 100));
}

/** Raw pace (s/km). */
export const lapPace = (l: Lap) => l.durationS / (l.distanceM / 1000);
/** The pace a lap is judged on: grade-adjusted when known, else raw (s/km). */
export const judgedPace = (l: GapLap) => l.durationS / ((l.gapM ?? l.distanceM) / 1000);

/** In range from 15 s faster to 20 s slower than the estimate. */
export type RangeResult = "in" | "above" | "below";
export function rangeCheck(paceSec: number, estimateSec: number): RangeResult {
  const d = paceSec - estimateSec;
  return d < -15 ? "above" : d > 20 ? "below" : "in";
}

/** Latest estimate on or before the date, else the first one (old D41). */
export function thresholdOn(list: Threshold[], date: ISODate): Threshold | null {
  const sorted = list.slice().sort((a, b) => a.effectiveDate.localeCompare(b.effectiveDate));
  return [...sorted].reverse().find((t) => t.effectiveDate <= date) ?? sorted[0] ?? null;
}

export interface ThresholdSession { date: ISODate; laps: GapLap[] }
/** `pace` is grade-adjusted where the laps have it (what the chart and the proposal use); `rawPace` is the plain pace. */
export interface ThresholdPoint { date: ISODate; pace: number; rawPace: number; hr: number | null; intervals: number }

/** `estimatePace`: the threshold estimate on the session's date, used to pick the interval laps. */
export function sessionPoint(s: ThresholdSession, estimatePace?: number | null): ThresholdPoint | null {
  const iv = intervalLaps(s.laps, estimatePace);
  if (!iv.length) return null;
  const dur = iv.reduce((a, l) => a + l.durationS, 0);
  const dist = iv.reduce((a, l) => a + l.distanceM, 0);
  const gapDist = iv.reduce((a, l) => a + (l.gapM ?? l.distanceM), 0);
  const hrs = iv.filter((l) => l.avgHr != null);
  const hr = hrs.length ? hrs.reduce((a, l) => a + l.avgHr! * l.durationS, 0) / hrs.reduce((a, l) => a + l.durationS, 0) : null;
  return { date: s.date, pace: dur / (gapDist / 1000), rawPace: dur / (dist / 1000), hr: hr && Math.round(hr), intervals: iv.length };
}

export interface ThresholdProposal { paceSecPerKm: number; hr: number | null; basedOn: number; current: Threshold | null }

/**
 * Proposal from the last 3 threshold sessions within 6 weeks (D16), on their grade-adjusted pace. Offered only when the
 * pace differs from the current estimate by ≥ 5 s/km; the runner accepts or ignores it.
 */
/** How far back (days) the threshold proposal looks. */
export const PROPOSAL_DAYS = 42;

export function proposeThreshold(points: ThresholdPoint[], current: Threshold | null, today: ISODate): ThresholdProposal | null {
  const recent = points.filter((p) => daysBetween(p.date, today) <= PROPOSAL_DAYS).sort((a, b) => b.date.localeCompare(a.date)).slice(0, 3);
  if (recent.length < 2) return null;
  const pace = Math.round(recent.reduce((a, p) => a + p.pace, 0) / recent.length);
  const hrs = recent.filter((p) => p.hr != null);
  const hr = hrs.length ? Math.round(hrs.reduce((a, p) => a + p.hr!, 0) / hrs.length) : null;
  if (current?.paceSecPerKm && Math.abs(current.paceSecPerKm - pace) < 5) return null;
  return { paceSecPerKm: pace, hr, basedOn: recent.length, current };
}
