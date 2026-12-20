/*
 * The pace calculator (docs/decisions/fartlek-calculators.md): time ↔ pace over a distance, a negative split
 * and the splits along the way. Pure and client-side, so the public calculator page needs no server.
 */

/** How the faster second half is run: two even halves, or a pace that quickens steadily from start to finish. */
export type SplitMode = "halves" | "progressive";

export interface PacePlan {
  /** Total time (s), distance (km) and the mean pace (s/km). */
  totalS: number;
  km: number;
  paceS: number;
  /** The two halves: time (s) and pace (s/km). */
  half1S: number;
  half2S: number;
  half1PaceS: number;
  half2PaceS: number;
  /** The pace at the start and at the finish (s/km); equal to the halves' paces with even halves. */
  startPaceS: number;
  endPaceS: number;
  /** Elapsed time (s) at `km` from the start. */
  at: (km: number) => number;
}

/**
 * A race of `km` in `totalS` seconds with the second half `neg` (0.02 = 2 %) faster than the first.
 * "halves": each half at its own even pace. "progressive": the pace quickens linearly, p(x) = a − b·x, with
 * the halves in the same ratio, so the same `neg` gives the same half times in both modes.
 *
 * For the line, with u = b·D/a: half 1 = a·D/2 − b·D²/8, half 2 = a·D/2 − 3b·D²/8, and half 2 = (1 − n)·half 1
 * gives u = 4n / (2 + n); the total a·D·(1 − u/2) = T then gives a.
 */
export function pacePlan(totalS: number, km: number, neg = 0, mode: SplitMode = "halves"): PacePlan {
  const n = Math.max(0, Math.min(0.5, neg));
  const half1S = totalS / (2 - n);
  const half2S = totalS - half1S;
  const half = km / 2;
  const base = { totalS, km, paceS: totalS / km, half1S, half2S, half1PaceS: half1S / half, half2PaceS: half2S / half };
  if (mode === "halves" || n === 0) {
    const p1 = half1S / half, p2 = half2S / half;
    return { ...base, startPaceS: p1, endPaceS: p2, at: (x) => (x <= half ? x * p1 : half1S + (x - half) * p2) };
  }
  const u = (4 * n) / (2 + n);
  const a = totalS / (km * (1 - u / 2));
  const b = (u * a) / km;
  return { ...base, startPaceS: a, endPaceS: a - b * km, at: (x) => a * x - (b * x * x) / 2 };
}

export interface Split { km: number; elapsedS: number; paceS: number; kind: "split" | "half" | "finish" }

/** The split distances for a race: every km up to 10 km, every 5 km beyond; the half is marked when the halves differ. */
export function splitMarks(km: number, withHalf: boolean): number[] {
  const step = km > 10.5 ? 5 : 1;
  const marks: number[] = [];
  for (let d = step; d < km - 0.05; d += step) marks.push(d);
  const half = km / 2;
  if (withHalf && !marks.some((d) => Math.abs(d - half) < 0.01)) marks.push(half);
  return [...marks.sort((x, y) => x - y), km];
}

/** Each split's elapsed time and the mean pace of the stretch since the previous one. */
export function splits(plan: PacePlan, withHalf: boolean): Split[] {
  let prev = 0;
  return splitMarks(plan.km, withHalf).map((d) => {
    const paceS = (plan.at(d) - plan.at(prev)) / (d - prev);
    prev = d;
    const kind = d === plan.km ? "finish" : Math.abs(d - plan.km / 2) < 0.01 ? "half" : "split";
    return { km: d, elapsedS: plan.at(d), paceS, kind };
  });
}

/** `3:00:00` or `42:30`, rounded to the second. */
export function clock(s: number): string {
  const r = Math.round(s);
  const h = Math.floor(r / 3600), m = Math.floor((r % 3600) / 60), sec = r % 60;
  const pad = (v: number) => String(v).padStart(2, "0");
  return h > 0 ? `${h}:${pad(m)}:${pad(sec)}` : `${m}:${pad(sec)}`;
}
