import type { ISODate } from "./dates";
import { EFFORT_DURATIONS } from "./bestefforts";
import type { Stream } from "./types";

/**
 * The heart-rate curve: the highest average heart rate held for each duration (docs/decisions/fartlek-reserve-and-hr-curve.md).
 * It shows whether the threshold and max heart rate in the settings fit what the runner has actually held.
 */
export interface HrEffort { durationS: number; bpm: number; startS: number }
export interface DatedHrEffort extends HrEffort { activityId: string; date: ISODate }

/** Outside this a heart rate is a sensor fault. */
const HR_RANGE: [number, number] = [40, 230];
/** A gap between samples longer than this is a pause: it adds no time. */
const PAUSE_S = 15;

/** The highest average heart rate per duration in one stream; time without a heart rate adds none. */
export function extractHrEfforts(s: Stream | null, durations: readonly number[] = EFFORT_DURATIONS): HrEffort[] {
  if (!s || s.t.length < 2) return [];
  const n = s.t.length;
  const T = new Float64Array(n), B = new Float64Array(n);
  for (let i = 1; i < n; i++) {
    const dt = s.t[i] - s.t[i - 1], hr = s.hr[i - 1];
    const secs = dt > 0 && dt <= PAUSE_S && hr != null && hr >= HR_RANGE[0] && hr <= HR_RANGE[1] ? dt : 0;
    T[i] = T[i - 1] + secs;
    B[i] = B[i - 1] + secs * (secs ? hr! : 0);
  }
  const out: HrEffort[] = [];
  for (const w of durations) {
    if (T[n - 1] < w) break;
    let best = 0, start = 0;
    for (let j = 1, i = 0; j < n; j++) {
      while (i + 1 < j && T[j] - T[i + 1] >= w) i++;
      const span = T[j] - T[i];
      if (span < w) continue;
      const bpm = (B[j] - B[i]) / span;
      if (bpm > best) { best = bpm; start = s.t[i]; }
    }
    if (best > 0) out.push({ durationS: w, bpm: Math.round(best * 10) / 10, startS: Math.round(start) });
  }
  return out;
}

/** The highest per duration among efforts dated within [from, to]. */
export function bestHrCurve(efforts: DatedHrEffort[], from: ISODate | null, to: ISODate): DatedHrEffort[] {
  const best = new Map<number, DatedHrEffort>();
  for (const e of efforts) {
    if ((from && e.date < from) || e.date > to) continue;
    const b = best.get(e.durationS);
    if (!b || e.bpm > b.bpm) best.set(e.durationS, e);
  }
  return [...best.values()].sort((a, b) => a.durationS - b.durationS);
}

/** Beats a held heart rate has to be over the setting before the card says so. */
const MARGIN = 3;
/** Threshold heart rate is about what can be held for an hour; held this long well above it, the setting is likely low. */
const THRESHOLD_CHECK_S = 2700;

export type HrCheck = { kind: "threshold" | "max"; durationS: number; bpm: number; setting: number };

/** What the curve says about the settings: a max heart rate or a threshold set lower than the runner has held. Null when they fit. */
export function hrCheck(recent: DatedHrEffort[], thresholdHr: number | null, maxHr: number | null): HrCheck | null {
  const minute = recent[0];
  if (maxHr && minute && minute.bpm > maxHr) return { kind: "max", durationS: minute.durationS, bpm: Math.round(minute.bpm), setting: maxHr };
  const long = recent.find((e) => e.durationS >= THRESHOLD_CHECK_S && thresholdHr != null && e.bpm >= thresholdHr + MARGIN);
  return long && thresholdHr ? { kind: "threshold", durationS: long.durationS, bpm: Math.round(long.bpm), setting: thresholdHr } : null;
}
