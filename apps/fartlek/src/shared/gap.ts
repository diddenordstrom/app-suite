import type { Stream } from "./types";

/*
 * Grade-adjusted pace (GAP). Targets and thresholds are flat-ground paces, so a rep up a hill is
 * compared on what it would have been on the flat. Used by the step match (planned vs actual),
 * the same-session cards, the threshold laps, rTSS and the easy pace at easy HR, so all show the same number.
 * Garmin's own grade-adjusted speed is used where the stream has it (the 1 s parse of a kept FIT
 * file); otherwise it is estimated from the altitude. Without either, callers fall back to raw pace.
 */

/** Distance either side (m) over which the grade of a sample is taken. */
export const GRADE_WINDOW_M = 25;

/** Grade-adjusted speed factor from a grade, shaped like Garmin's (≈ +3 % per 1 % up, a floor near −9 % down). */
export function gradeFactor(grade: number): number {
  const g = Math.max(-0.3, Math.min(0.3, grade));
  return g >= 0 ? 1 + 3 * g : Math.max(0.91, 1 + 1.6 * g);
}

/**
 * Grade-adjusted speed (m/s) of every sample, parallel to `stream.speed`: Garmin's where the stream
 * has it, else the speed times the grade factor of the grade over ±GRADE_WINDOW_M. Null when the
 * stream has neither altitude nor Garmin's GAP.
 */
export function gapSpeeds(stream: Stream): (number | null)[] | null {
  const { t, speed, alt } = stream;
  if (!t.length || !(alt.some((x) => x != null) || stream.gap?.some((x) => x != null))) return null;
  // Distance along the stream, to take each sample's grade over a fixed distance rather than a fixed time.
  const d: number[] = new Array(t.length).fill(0);
  for (let i = 1; i < t.length; i++) d[i] = d[i - 1] + (speed[i] ?? 0) * Math.max(0, t[i] - t[i - 1]);
  const out: (number | null)[] = new Array(t.length).fill(null);
  let lo = 0, hi = 0;
  for (let i = 0; i < t.length; i++) {
    const v = speed[i];
    if (v == null) continue;
    const own = stream.gap?.[i];
    if (own != null) { out[i] = own; continue; }
    while (lo < i && d[i] - d[lo] > GRADE_WINDOW_M) lo++;
    if (hi < i) hi = i;
    while (hi < t.length - 1 && d[hi] - d[i] < GRADE_WINDOW_M) hi++;
    const a0 = alt[lo], a1 = alt[hi], run = d[hi] - d[lo];
    const grade = a0 != null && a1 != null && run > 5 ? (a1 - a0) / run : 0;
    out[i] = v * gradeFactor(grade);
  }
  return out;
}

/** Raw and grade-adjusted metres between two activity seconds (each sample covers the time since the one before). */
function metres(stream: Stream, gs: (number | null)[], from: number, to: number): { raw: number; gap: number } | null {
  const { t, speed } = stream;
  let raw = 0, gap = 0, any = false;
  for (let i = 1; i < t.length; i++) {
    if (t[i] <= from || t[i - 1] >= to) continue;
    const dt = Math.min(t[i], to) - Math.max(t[i - 1], from);
    const v = speed[i], g = gs[i];
    if (v == null || g == null || dt <= 0) continue;
    raw += v * dt;
    gap += g * dt;
    any = true;
  }
  return any ? { raw, gap } : null;
}

/** Grade-adjusted metres run between two activity seconds, from the stream's speed and altitude (or Garmin's GAP). */
export function gapMetres(stream: Stream, from: number, to: number): number | null {
  const gs = gapSpeeds(stream);
  return gs ? metres(stream, gs, from, to)?.gap ?? null : null;
}

/** A whole run's GAP ratio is believed within these bounds (outside them is a bad altitude trace, and raw pace stands). */
export const GAP_RATIO = { min: 0.8, max: 1.6 } as const;

/** A run's stored GAP ratio when it can be believed, else null (then raw pace stands). */
export const trustedRatio = (r: number | null | undefined): number | null => (r != null && r >= GAP_RATIO.min && r <= GAP_RATIO.max ? r : null);

/**
 * Grade-adjusted metres per metre run between two activity seconds (the whole stream by default):
 * above 1 when the hills made it harder, 1 on the flat. Multiply a distance by it, or divide a pace,
 * to get the grade-adjusted one. Null without altitude or Garmin's GAP, then raw pace stands.
 * `gs` saves recomputing the grade-adjusted speeds when one stream is split many times.
 */
export function gapRatio(stream: Stream, from = -Infinity, to = Infinity, gs = gapSpeeds(stream)): number | null {
  if (!gs) return null;
  const m = metres(stream, gs, from, to);
  return m && m.raw > 0 && m.gap > 0 ? m.gap / m.raw : null;
}
