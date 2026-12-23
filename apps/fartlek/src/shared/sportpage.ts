import type { SwimrunLoad } from "./load";
import type { AutoCp } from "./power";
import type { ISODate } from "./dates";
import type { Lap, Msg, SportThreshold, Stream, SwimDetail, SwimStroke, TriSport, Workout } from "./types";
import type { ZonesIn } from "./zonebounds";
import type { ZoneSecs } from "./zones";

/* What a ride's and a swim's page shows beyond a run's (docs/decisions/fartlek-triathlon.md). */

/** A zone card: the bounds and the time in each; `from` says whose heart-rate zones they are when the sport has none of its own. */
export interface ZoneCard<B = readonly number[]> { bounds: ZonesIn<B>["bounds"] | null; secs: ZoneSecs; from?: "own" | "run" | "watch" }
export interface RideBest { durationS: number; watts: number; startS: number; /** The rider's best at this length: ever, or of the last 90 days. */ best: "all" | "recent" | null }
/** The other half of a brick, with the activity that filled it once it is done. `second`: this activity is the one that came straight after. */
export interface BrickLink { second: boolean; workout: Workout; activity: { id: string; name: string } | null; /** Minutes between the two, when both are done. */ gapMin: number | null }

export interface SportDetail {
  sport: TriSport;
  /** The threshold of the day it was done; null = none set. */
  threshold: SportThreshold | null;
  /** Where the load comes from, in words; empty when it rests on time or how it felt. */
  why: Msg[];
  hr: ZoneCard | null;
  ride?: { power: ZoneCard | null; rpm: number | null; maxPower: number | null; efforts: RideBest[] };
  swim?: { open: boolean; poolM: number | null; unit: "m" | "yd" | null; sets: SwimSet[]; lengths: SwimLengthRow[]; swolf: number | null; strokes: number | null; pace: ZoneCard | null; bands: { easyFrom: number; fastUnder: number } | null };
}

/** Average rpm while pedalling: coasting doesn't pull it down. */
export function rideRpm(s: Pick<Stream, "cad"> | null): number | null {
  const xs = (s?.cad ?? []).filter((c): c is number => c != null && c > 0);
  return xs.length ? Math.round(xs.reduce((a, b) => a + b, 0) / xs.length) : null;
}

/** What was swum between two rests at the wall. `restS`: the rest after it, null after the last one. */
export interface SwimSet { startS: number | null; metres: number; swimS: number; pace100: number | null; restS: number | null; drill: boolean; stroke: SwimStroke | null; hr: number | null }
export interface SwimLengthRow { n: number; pace100: number; drill: boolean; /** The first length after a rest. */ rested: boolean; strokes: number | null }

const pace = (s: number, m: number) => (m > 0 && s > 0 ? Math.round((s / m) * 100) : null);
const meanHr = (s: Stream | null, from: number | null, to: number): number | null => {
  if (!s || from == null) return null;
  const xs = s.hr.filter((h, i): h is number => h != null && s.t[i] >= from && s.t[i] < to);
  return xs.length ? Math.round(xs.reduce((a, b) => a + b, 0) / xs.length) : null;
};

/**
 * A swim in the pieces a swimmer thinks in: a new one after every rest, every lap press and when drills start or stop. A lap with metres
 * the watch saw no lengths in is a drill. Without lengths the laps are the pieces.
 */
export function swimSets(laps: Lap[], swim: SwimDetail | null, stream: Stream | null = null): SwimSet[] {
  const lengths = (swim?.lengths ?? []).filter((l) => l.durationS > 0).sort((a, b) => a.startS - b.startS);
  const active = lengths.filter((l) => l.active);
  const far = laps.reduce((a, l) => a + l.distanceM, 0), pool = swim?.poolM ?? (active.length && far ? far / active.length : null);
  type Piece = SwimSet & { endS: number | null; lap: number | null };
  const out: Piece[] = [];
  if (pool) {
    let cur: Piece | null = null;
    for (const l of lengths) {
      if (!l.active) { cur = null; continue; }
      const drill = l.stroke === "drill";
      if (!cur || cur.lap !== l.lap || cur.drill !== drill) out.push(cur = { startS: l.startS, endS: null, lap: l.lap, metres: 0, swimS: 0, pace100: null, restS: null, drill, stroke: l.stroke, hr: null });
      cur.metres += pool;
      cur.swimS += l.durationS;
      cur.endS = l.startS + l.durationS;
      if (l.stroke !== cur.stroke) cur.stroke = "mixed";
    }
  }
  const counted = new Set(pool ? active.map((l) => l.lap) : []);
  for (const l of laps) {
    if (!(l.distanceM > 0) || counted.has(l.index) || (pool && counted.has(null))) continue;
    const swimS = l.swimS || l.durationS, startS = l.startS ?? null;
    if (swimS > 0) out.push({ startS, endS: startS == null ? null : startS + l.durationS, lap: l.index, metres: l.distanceM, swimS, pace100: null, restS: null, drill: active.length > 0 || l.stroke === "drill", stroke: l.stroke ?? null, hr: l.avgHr });
  }
  out.sort((a, b) => (a.startS ?? 0) - (b.startS ?? 0));
  return out.map((p, i) => {
    const next = out[i + 1]?.startS, { endS } = p;
    return {
      startS: p.startS, drill: p.drill, stroke: p.stroke, metres: Math.round(p.metres), swimS: Math.round(p.swimS), pace100: pace(p.swimS, p.metres), hr: (endS != null ? meanHr(stream, p.startS, endS) : null) ?? p.hr,
      restS: next != null && endS != null ? Math.max(0, Math.round(next - endS)) : null,
    };
  });
}

/** Sets of the same length after each other as one row: "8 × 100 m". */
export interface SwimSetGroup { sets: SwimSet[]; metres: number; drill: boolean; stroke: SwimStroke | null; pace100: number | null; restS: number | null; hr: number | null }
export function groupSets(sets: SwimSet[]): SwimSetGroup[] {
  const groups: SwimSet[][] = [];
  for (const s of sets) {
    const last = groups.at(-1);
    if (last && last[0].metres === s.metres && last[0].drill === s.drill && last[0].stroke === s.stroke) last.push(s);
    else groups.push([s]);
  }
  const avg = (xs: (number | null)[]) => { const v = xs.filter((x): x is number => x != null); return v.length ? Math.round(v.reduce((a, b) => a + b, 0) / v.length) : null; };
  return groups.map((g) => ({
    sets: g, metres: g[0].metres, drill: g[0].drill, stroke: g[0].stroke, hr: avg(g.map((s) => s.hr)), pace100: pace(g.reduce((a, s) => a + s.swimS, 0), g.reduce((a, s) => a + s.metres, 0)),
    // The rests between the reps; a lone set has the one after it.
    restS: avg((g.length > 1 ? g.slice(0, -1) : g).map((s) => s.restS)),
  }));
}

export type SwimBand = "easy" | "threshold" | "fast";
/** Which of the three bands around CSS a pace is in; a drill is in none. */
export const swimBandOf = (pace100: number | null, b: { easyFrom: number; fastUnder: number } | null): SwimBand | null =>
  (pace100 == null || !b ? null : pace100 >= b.easyFrom ? "easy" : pace100 < b.fastUnder ? "fast" : "threshold");

/** Every length swum, in order; none in open water. */
export function lengthRows(swim: SwimDetail | null): SwimLengthRow[] {
  if (!swim?.poolM) return [];
  let rested = false, n = 0;
  return [...swim.lengths].sort((a, b) => a.startS - b.startS).flatMap((l) => {
    if (!(l.durationS > 0)) return [];
    if (!l.active) { rested = true; return []; }
    const row = { n: ++n, pace100: Math.round((l.durationS / swim.poolM!) * 100), drill: l.stroke === "drill", rested: rested && n > 1, strokes: l.strokes || null };
    rested = false;
    return [row];
  });
}

/** Strokes and SWOLF (seconds + strokes) for an average length, over the lengths whose strokes were counted; null when none were. */
export function swolfOf(swim: SwimDetail | null): { strokes: number; swolf: number } | null {
  const xs = (swim?.lengths ?? []).filter((l) => l.active && l.strokes && l.durationS > 0);
  if (!xs.length) return null;
  const mean = (f: (l: (typeof xs)[number]) => number) => xs.reduce((a, l) => a + f(l), 0) / xs.length;
  return { strokes: Math.round(mean((l) => l.strokes!)), swolf: Math.round(mean((l) => l.durationS + l.strokes!)) };
}

/** What a rider can plausibly spend above critical power, J. Outside it the short or the long efforts weren't all-out. */
export const W_PRIME_RANGE: [number, number] = [5000, 40000];
/** Efforts this far apart in length (times) before a line through them says anything. */
const SPREAD = 2;
export type CpCheck = { ok: true } | { ok: false; reason: "few" | "flat" | "steep" };

/**
 * Whether the bike's critical power can be shown. The best 3 and 12 minutes of an even ride are nearly the same watts, and the line through
 * them gives a critical power that is only that ride's average, so a sane W′ is asked for too.
 */
export function believableCp(cp: Pick<AutoCp, "wPrimeJ" | "r2"> & { efforts: { durationS: number }[] } | null): CpCheck {
  const ds = cp?.efforts.map((e) => e.durationS) ?? [];
  if (!cp || ds.length < 3 || Math.max(...ds) < SPREAD * Math.min(...ds)) return { ok: false, reason: "few" };
  if (cp.wPrimeJ < W_PRIME_RANGE[0]) return { ok: false, reason: "flat" };
  if (cp.wPrimeJ > W_PRIME_RANGE[1] || (cp.r2 != null && cp.r2 < 0.95)) return { ok: false, reason: "steep" };
  return { ok: true };
}

export interface PowerCurveSide { from: ISODate | null; curve: { activityId: string; date: ISODate; durationS: number; watts: number; wPerKg: number | null }[]; cp: { cp: number; wPrimeJ: number; r2: number | null; efforts: { durationS: number; watts: number }[]; wPerKg: number | null } | null }
export interface BikeCurveData { rides: number; pending: number; kg: number | null; ftp: number | null; ftpPerKg: number | null; recent: PowerCurveSide; allTime: PowerCurveSide }

/** What a swimrun's page shows beyond the activity; `load` null when its stretches couldn't be read, so it is counted whole. */
export interface SwimrunPage { load: SwimrunLoad | null }
