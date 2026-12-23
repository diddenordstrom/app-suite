import { judge, summed, type StepMatchResult, type StepResult } from "./stepmatch";
import { stepMetres, stepSecs } from "./sportsteps";
import { flattenSteps, resolveTarget, type ResolvedTarget, type StepRefs, type WorkoutSteps } from "./steps";
import type { Lap, Stream, SwimDetail } from "./types";

/*
 * A swim against its steps (docs/decisions/fartlek-triathlon.md). Laps alone don't line up with the plan as a run's do: there is a rest
 * at the wall after the warm-up too, and some press lap for every rest, some never. So what was swum is taken in pieces, a new
 * piece after every rest and every lap, and each step takes the pieces that come closest to its metres. The pace is of the time
 * swum. Without lengths or laps that tell the steps apart nothing is judged.
 */

/** Near for a pace per 100 m (s). */
export const NEAR_PACE100 = 3;
/** A piece this much longer than its step holds more than the step. */
const TOO_LONG = 1.5;
/** A piece further than this from the step's metres isn't the step: shown, but not judged. */
const LENGTH_OFF = 0.3;

interface Piece { lap: number | null; startS: number | null; endS: number | null; swimS: number; metres: number; hr: number | null; cadence: number | null }

export const judgeSwim = (pace: number | null, target: ResolvedTarget) => judge(pace, target.pace100 ?? null, NEAR_PACE100, false, target.hrCeiling);

function piecesOf(laps: Lap[], swim: SwimDetail | null): Piece[] {
  const lengths = (swim?.lengths ?? []).filter((l) => l.durationS > 0);
  const active = lengths.filter((l) => l.active);
  // The pool's length, else what the laps say a length was.
  const far = laps.reduce((a, l) => a + l.distanceM, 0), pool = swim?.poolM ?? (active.length && far ? far / active.length : null);
  const out: Piece[] = [];
  const ofLengths = (list: typeof lengths, lap: Lap | null, no: number | null) => {
    let cur: Piece | null = null;
    for (const l of list) {
      if (!l.active) { cur = null; continue; }
      if (!cur) out.push(cur = { lap: no, startS: l.startS, endS: null, swimS: 0, metres: 0, hr: lap?.avgHr ?? null, cadence: lap?.cadence ?? null });
      cur.swimS += l.durationS;
      cur.metres += pool!;
      cur.endS = l.startS + l.durationS;
    }
  };
  if (!laps.length || lengths.some((l) => l.lap == null)) {
    if (pool) ofLengths(lengths, null, null);
    return out;
  }
  laps.forEach((l, i) => {
    const mine = lengths.filter((x) => x.lap === l.index);
    if (pool && mine.some((x) => x.active)) return ofLengths(mine, l, i + 1);
    // A lap with metres but no lengths is a drill the watch didn't count; one without either is a rest.
    const s = l.swimS || l.durationS;
    if (l.distanceM > 0 && s > 0 && l.activeLengths !== 0) out.push({ lap: i + 1, startS: l.startS ?? null, endS: l.startS != null ? l.startS + l.durationS : null, swimS: s, metres: l.distanceM, hr: l.avgHr, cadence: l.cadence ?? null });
  });
  return out;
}

export function matchSwim(steps: WorkoutSteps, laps: Lap[], stream: Stream | null, refs: StepRefs, swim: SwimDetail | null): StepMatchResult {
  const flat = flattenSteps(steps), pieces = piecesOf(laps, swim), lengthM = swim?.poolM ?? null;
  if (!pieces.length) return { ok: false, reason: "noLaps" };
  const swims = flat.filter((f) => f.def.target?.kind !== "rest");
  // Reps swum without a stop, or a watch without lengths: one piece says nothing about the steps in it.
  if (pieces.length === 1 && swims.length > 1 && !(lengthM && pieces[0].metres > lengthM)) return { ok: false, reason: "noManualLaps" };

  const near = (p: Piece, want: number | null) => want != null && Math.abs(p.metres - want) <= want * LENGTH_OFF;
  /** Takes a step's pieces off the front; a longer one is cut at the wall nearest the step's end when the lengths allow it. */
  let left = swims.length; // steps still to be swum, this one included
  const take = (want: number, of: (p: Piece) => number): { pieces: Piece[]; whole: boolean } => {
    const got = [pieces.shift()!];
    let sum = of(got[0]);
    if (sum > want * TOO_LONG) {
      left--;
      const p = got[0], n = lengthM ? Math.max(1, Math.round((p.metres * (want / sum)) / lengthM)) * lengthM : 0;
      if (!n || n >= p.metres) return { pieces: got, whole: false };
      const share = n / p.metres, cut = p.startS != null && p.endS != null ? p.startS + (p.endS - p.startS) * share : null;
      pieces.unshift({ ...p, startS: cut, swimS: p.swimS * (1 - share), metres: p.metres - n });
      return { pieces: [{ ...p, endS: cut, swimS: p.swimS * share, metres: n }], whole: true };
    }
    left--;
    // As many pieces as steps left: each has its own, even if this one ran short.
    while (pieces.length && pieces.length !== left && Math.abs(sum + of(pieces[0]) - want) < Math.abs(sum - want)) { sum += of(pieces[0]); got.push(pieces.shift()!); }
    return { pieces: got, whole: Math.abs(sum - want) <= want * LENGTH_OFF };
  };

  const results: StepResult[] = flat.map((f): StepResult => {
    const target = resolveTarget(f.def, refs);
    const none = { flat: f, laps: [], startS: null, endS: null, durationS: null, distanceM: null, pace: null, gapPace: null, hr: null, hrTrimmed: false, cadence: null, target, judge: target.judge, delta: null, merged: null, pace100: null };
    if (f.def.target?.kind === "rest") return { ...none, status: "unjudged" };
    if (!pieces.length) return { ...none, status: "missing" };
    const metres = stepMetres(f.def);
    // Cut short: what is left to match is just what the last steps ask for, so this one was not swum.
    if (pieces.length < left && metres != null && !near(pieces[0], metres) && pieces.every((p, i) => near(p, stepMetres(swims[swims.length - pieces.length + i].def)))) { left--; return { ...none, status: "missing" }; }
    const { pieces: got, whole } = metres != null ? take(metres, (p) => p.metres) : take(stepSecs(f.def) ?? 0, (p) => p.swimS);
    const sum = (k: "swimS" | "metres") => got.reduce((a, p) => a + p[k], 0);
    const startS = got[0].startS, endS = got.at(-1)!.endS;
    const pace100 = sum("metres") > 0 ? Math.round((sum("swimS") / sum("metres")) * 100) : null;
    const beats = stream && startS != null && endS != null ? stream.hr.filter((h, i): h is number => h != null && stream.t[i] >= startS && stream.t[i] < endS) : [];
    const hr = beats.length ? beats.reduce((a, b) => a + b, 0) / beats.length : got[0].hr;
    const res = !whole || !target.judge || f.role === "recovery" ? { status: "unjudged" as const, delta: null } : target.judge === "hr" ? judge(hr, target.hr, 5, target.hrCeiling) : judgeSwim(pace100, target);
    return {
      ...none, laps: [...new Set(got.flatMap((p) => p.lap ?? []))], startS: startS == null ? null : Math.round(startS), endS: endS == null ? null : Math.round(endS),
      durationS: Math.round(sum("swimS")), distanceM: Math.round(sum("metres")), hr: hr == null ? null : Math.round(hr), cadence: got[0].cadence, pace100, ...res,
    };
  });
  // The rests are what lies between the swims round them.
  results.forEach((r, i) => {
    const from = results[i - 1]?.endS, to = results[i + 1]?.startS;
    if (r.flat.def.target?.kind === "rest" && from != null && to != null && to >= from) Object.assign(r, { startS: from, endS: to, durationS: to - from, distanceM: 0 });
  });
  if (results.every((r) => r.status === "unjudged" || r.status === "missing") && results.some((r) => r.status === "missing")) return { ok: false, reason: "noManualLaps" };
  return summed(results, { lapCount: laps.length, autoMerged: 0, extraLaps: pieces.length, splits: [] });
}
