import { gapSpeeds } from "./gap";
import { hasPower } from "./power";
import type { Stream } from "./types";

/**
 * How much of the reserve above critical speed (D′, metres) or critical power (W′, joules) is left through a run
 * (docs/decisions/fartlek-reserve-and-hr-curve.md). Above the critical value it is spent one for one; below it, it comes back,
 * faster the emptier it is and the slower one goes: Skiba's differential W′ balance, used the same way for speed.
 */

/** A gap between samples longer than this is a pause in the recording: standing still, so the reserve only comes back. */
const PAUSE_S = 15;
/** Faster than this (m/s) is a GPS spike; the sample is skipped. */
const MAX_SPEED = 8;
/** Spending this share more than the reserve holds is past what noise in the speed explains. */
const OVERDRAWN_SHARE = 0.05;
/** Below this the fitted reserve is too small to believe: the efforts were not all-out (as `LOW_D_PRIME_M` for critical speed). */
export const LOW_W_PRIME_J = 5000;
/** A run whose reserve never fell below this share (%) has nothing to show: the line would lie flat at the top. */
export const RESERVE_SHOWN_BELOW = 90;

export interface ReserveLimit {
  kind: "speed" | "power";
  /** Critical speed (m/s) or power (W). */
  critical: number;
  /** D′ (m) or W′ (J). */
  full: number;
}

export interface Reserve {
  /** Share left (%), 0–100, at each sample of the stream. */
  pct: number[];
  /** The lowest share and when (s into the run). */
  low: { pct: number; t: number };
  /** More was spent than the reserve holds, so the critical value is set too low. */
  overdrawn: boolean;
}

/** The reserve through a series of values (speed or power) at times `t`; null values are skipped. */
export function reserveThrough(t: number[], values: (number | null)[], { critical, full }: Pick<ReserveLimit, "critical" | "full">): Reserve | null {
  if (t.length < 2 || !(critical > 0) || !(full > 0)) return null;
  let left = full, lowest = full, at = t[0], over = 0;
  const pct = [100];
  for (let i = 1; i < t.length; i++) {
    const dt = t[i] - t[i - 1];
    // A sample stands for the time to the next one, as in the best efforts.
    const v = dt > PAUSE_S ? 0 : values[i - 1];
    if (dt > 0 && v != null) {
      if (v >= critical) left -= (v - critical) * dt;
      else left = full - (full - left) * Math.exp((-(critical - v) * dt) / full);
      // Empty is empty: what is run beyond it isn't owed back, it says the critical value is too low.
      if (left < 0) { over -= left; left = 0; }
      if (left < lowest) { lowest = left; at = t[i]; }
    }
    pct.push(Math.round((left / full) * 1000) / 10);
  }
  return { pct, low: { pct: Math.round((lowest / full) * 100), t: Math.round(at) }, overdrawn: over > full * OVERDRAWN_SHARE };
}

/** A run's reserve against `limit`: grade-adjusted speed (raw without altitude) or power. Null when the run has no such data or barely touched it. */
export function runReserve(s: Stream | null, limit: ReserveLimit): Reserve | null {
  if (!s) return null;
  let values: (number | null)[];
  if (limit.kind === "power") {
    if (!hasPower(s)) return null;
    values = s.power!;
  } else {
    const gap = gapSpeeds(s);
    values = s.speed.map((v, i) => { const x = gap?.[i] ?? v; return x != null && x <= MAX_SPEED ? x : null; });
  }
  const r = reserveThrough(s.t, values, limit);
  return r && r.low.pct < RESERVE_SHOWN_BELOW ? r : null;
}
