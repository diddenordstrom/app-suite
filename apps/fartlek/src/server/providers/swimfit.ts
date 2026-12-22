import { SWIM_STROKES, type Lap, type Stream, type SwimDetail, type SwimLength, type SwimStroke } from "../../shared/types";

/*
 * What a FIT file says about a swim beyond its laps: the pool, each length and the time actually swum
 * (docs/decisions/fartlek-triathlon.md). A pool swim's session time includes the rests at the wall while the timer runs.
 * Every field may be missing or of the wrong kind: a number out of range counts as missing, and an unknown enum comes as a number.
 */

export interface LengthMesg {
  startTime?: Date; timestamp?: Date; totalTimerTime?: number; totalElapsedTime?: number; lengthType?: string | number;
  swimStroke?: string | number; totalStrokes?: number; avgSpeed?: number;
}
interface SwimLapMesg { startTime?: Date; totalTimerTime?: number; totalElapsedTime?: number; totalDistance?: number; swimStroke?: string | number }
interface SwimSessionMesg {
  subSport?: string | number; totalTimerTime?: number; totalElapsedTime?: number; totalMovingTime?: number; totalDistance?: number;
  poolLength?: number; poolLengthUnit?: string | number; numActiveLengths?: number;
}

/** A finite number within the range, else null. */
export const numIn = (v: unknown, lo: number, hi: number): number | null => (typeof v === "number" && Number.isFinite(v) && v >= lo && v <= hi ? v : null);
const strokeOf = (v: unknown): SwimStroke | null => ((SWIM_STROKES as readonly unknown[]).includes(v) ? (v as SwimStroke) : null);
const tenth = (v: number) => Math.round(v * 10) / 10;
const isDate = (v: unknown): v is Date => v instanceof Date && Number.isFinite(v.getTime());
const DAY_S = 86400;
const timer = (m: { totalTimerTime?: number; totalElapsedTime?: number }) => numIn(m.totalTimerTime, 0, DAY_S) ?? numIn(m.totalElapsedTime, 0, DAY_S);

export interface SwimExtras { swim: SwimDetail; /** Per lap, in the file's order. */ laps: Pick<Lap, "swimS" | "activeLengths" | "stroke">[]; /** The pool's speed over time from the lengths; null in open water. */ speedAt: ((t: number) => number | null) | null }

const DAY_MS = 864e5;
/**
 * The lengths that can belong to the swim: within a day of its start, or of the middle length's when most of them say the session's date is the wrong one. One wrong date
 * would otherwise move every offset, and make a curve of years at five seconds a sample.
 */
export function sameDay<L extends { startTime?: Date }>(lengths: L[], start: Date | null | undefined): L[] {
  const at = lengths.flatMap((l) => (isDate(l.startTime) ? [l.startTime.getTime()] : [])).sort((a, b) => a - b);
  const near = (ms: number) => at.filter((x) => Math.abs(x - ms) <= DAY_MS).length;
  const from = isDate(start) && near(start.getTime()) * 2 >= at.length ? start.getTime() : at[at.length >> 1];
  return from == null ? lengths : lengths.filter((l) => !isDate(l.startTime) || Math.abs(l.startTime.getTime() - from) <= DAY_MS);
}

export function swimExtras(lengthMesgs: LengthMesg[], lapMesgs: SwimLapMesg[], session: SwimSessionMesg | null, t0: number | null): SwimExtras {
  const openWater = session?.subSport === "openWater";
  const secs = (d: Date) => (d.getTime() - (t0 ?? d.getTime())) / 1000;

  // Laps by start time; the index is the file's, which is the stored lap's.
  const starts = lapMesgs.map((l, i) => ({ i, at: isDate(l.startTime) ? l.startTime.getTime() : null })).filter((x): x is { i: number; at: number } => x.at != null).sort((a, b) => a.at - b.at);
  const lapAt = (ms: number) => starts.findLast((x) => x.at <= ms)?.i ?? (lapMesgs.length === 1 ? 0 : null);

  const timed = lengthMesgs.filter((l) => isDate(l.startTime)).sort((a, b) => a.startTime!.getTime() - b.startTime!.getTime());
  const rows: (SwimLength & { speed: number | null })[] = [];
  timed.forEach((l, i) => {
    const next = timed[i + 1]?.startTime;
    const d = timer(l) ?? (next ? (next.getTime() - l.startTime!.getTime()) / 1000 : 0);
    if (!(d > 0)) return;
    const stroke = strokeOf(l.swimStroke), counted = numIn(l.totalStrokes, 1, 500);
    // Without a type, a length with a stroke or a speed was swum.
    const active = l.lengthType === "active" || (l.lengthType !== "idle" && (l.swimStroke != null || counted != null || (numIn(l.avgSpeed, 0, 5) ?? 0) > 0));
    rows.push({
      startS: tenth(secs(l.startTime!)), durationS: tenth(d), active, lap: lapAt(l.startTime!.getTime()),
      stroke: active ? stroke : null, strokes: active && stroke !== "drill" ? counted : null, speed: numIn(l.avgSpeed, 0.05, 5),
    });
  });

  const activeCount = rows.filter((r) => r.active).length;
  const total = numIn(session?.totalDistance, 0, 100_000);
  const count = numIn(session?.numActiveLengths, 1, 10_000) ?? (activeCount || null);
  const guess = !openWater && rows.length && total && count ? numIn(Math.round((total / count) * 100) / 100, 10, 100) : null;
  const stated = openWater ? null : numIn(session?.poolLength, 10, 100);
  const poolM = stated ?? guess;
  const unit = stated == null ? null : session?.poolLengthUnit === "metric" ? "m" : session?.poolLengthUnit === "statute" ? "yd" : null;

  // Time swum per lap: its active lengths, plus what a drill lap swam without the watch seeing any lengths.
  const laps: SwimExtras["laps"] = lapMesgs.map((l, i) => {
    const mine = rows.filter((r) => r.lap === i), act = mine.filter((r) => r.active);
    const lapS = timer(l) ?? 0, dist = numIn(l.totalDistance, 0, 100_000) ?? 0;
    const inLengths = act.reduce((a, r) => a + r.durationS, 0);
    const unseen = act.length ? poolM != null && dist > (act.length + 0.5) * poolM : dist > 0;
    const swimS = openWater ? lapS : inLengths + (unseen ? Math.max(0, lapS - mine.reduce((a, r) => a + r.durationS, 0)) : 0);
    const strokes = [...new Set(act.map((r) => r.stroke).filter((s) => s != null))];
    const stroke = strokeOf(l.swimStroke) ?? (strokes.length === 1 ? strokes[0] : strokes.length ? "mixed" : null);
    return { swimS: tenth(swimS), ...(!openWater && (act.length || !unseen) ? { activeLengths: act.length } : {}), ...(stroke ? { stroke } : {}) };
  });

  const sessionS = session ? timer(session) : null;
  let swimS: number | null = null;
  // Without a session the file was cut short: a sum would be too low, and the caller falls back to the whole time.
  if (sessionS) {
    const loose = rows.filter((r) => r.active && r.lap == null).reduce((a, r) => a + r.durationS, 0); // lengths in no lap
    const summed = laps.reduce((a, l) => a + (l.swimS ?? 0), 0) + loose;
    const moving = numIn(session!.totalMovingTime, 0.1, sessionS);
    swimS = tenth(Math.min(sessionS, openWater ? sessionS : summed > 0 ? summed : moving ?? sessionS));
  }

  const speedAt = rows.length ? (t: number) => {
    const r = rows.findLast((x) => x.startS <= t);
    if (!r || t >= r.startS + r.durationS + 1) return null; // a second's grace: lengths are timed to the tenth, starts to the second
    return !r.active ? 0 : poolM != null ? Math.round((poolM / r.durationS) * 100) / 100 : r.speed;
  } : null;
  return { swim: { poolM, unit, swimS, lengths: rows.map((r) => ({ startS: r.startS, durationS: r.durationS, active: r.active, lap: r.lap, stroke: r.stroke, strokes: r.strokes })) }, laps, speedAt };
}

/** A pool swim whose records are missing or carry no heart rate still gets a curve: the lengths' speed on an even clock. */
export function streamFromLengths(x: SwimExtras, bucket: number): Stream | null {
  const last = x.swim.lengths.at(-1);
  if (!x.speedAt || !last || last.startS + last.durationS > 2 * 86_400) return null;
  const n = Math.ceil((last.startS + last.durationS) / bucket);
  const t = Array.from({ length: n }, (_, i) => i * bucket), none = t.map(() => null);
  return { t, hr: none, speed: t.map(x.speedAt), alt: none, cad: none };
}
