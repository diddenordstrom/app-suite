import type { Stream } from "./types";

/*
 * Grade-adjusted pace (GAP). Targets and thresholds are flat-ground paces, so a rep up a hill is
 * compared on what it would have been on the flat. Used by the step match (planned vs actual)
 * and the same-session cards, so both show the same number.
 */

/** Distance either side (m) over which the grade of a sample is taken. */
export const GRADE_WINDOW_M = 25;

/** Grade-adjusted speed factor from a grade, shaped like Garmin's (≈ +3 % per 1 % up, a floor near −9 % down). */
export function gradeFactor(grade: number): number {
  const g = Math.max(-0.3, Math.min(0.3, grade));
  return g >= 0 ? 1 + 3 * g : Math.max(0.91, 1 + 1.6 * g);
}

/** Grade-adjusted metres run between two activity seconds, from the stream's speed and altitude. */
export function gapMetres(stream: Stream, from: number, to: number): number | null {
  const { t, speed, alt } = stream;
  if (!t.length || !alt.some((x) => x != null)) return null;
  // Distance along the stream, to take each sample's grade over a fixed distance rather than a fixed time.
  const d: number[] = new Array(t.length).fill(0);
  for (let i = 1; i < t.length; i++) d[i] = d[i - 1] + (speed[i] ?? 0) * Math.max(0, t[i] - t[i - 1]);
  let lo = 0, hi = 0, out = 0, any = false;
  for (let i = 1; i < t.length; i++) {
    if (t[i] <= from || t[i - 1] >= to) continue;
    const dt = Math.min(t[i], to) - Math.max(t[i - 1], from);
    const v = speed[i];
    if (v == null || dt <= 0) continue;
    while (lo < i && d[i] - d[lo] > GRADE_WINDOW_M) lo++;
    if (hi < i) hi = i;
    while (hi < t.length - 1 && d[hi] - d[i] < GRADE_WINDOW_M) hi++;
    const a0 = alt[lo], a1 = alt[hi], run = d[hi] - d[lo];
    const grade = a0 != null && a1 != null && run > 5 ? (a1 - a0) / run : 0;
    out += v * dt * gradeFactor(grade);
    any = true;
  }
  return any ? out : null;
}
