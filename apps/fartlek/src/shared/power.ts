/**
 * Running power (docs/decisions/fartlek-pace-power-zones.md): best efforts per duration, normalized power, critical
 * power (CP) and W′ fitted like critical speed, zones at the same shares of CP as the pace zones have of threshold
 * speed, time in power zones and a power-based load. Pure: the server stores what it extracts per run.
 */
import { addDays, type ISODate } from "./dates";
import { EFFORT_DURATIONS, AUTO_WINDOW_DAYS, CS_EFFORT_RANGE } from "./bestefforts";
import { INTENSITY_ZONE_SHARES, sampleSecs, type ZoneSecs } from "./zones";
import type { PowerSettings, PowerZoneBounds, Stream } from "./types";

/** Above this a watt value is a sensor spike, not running. */
export const MAX_POWER = 1500;
/** The same on a bike, where a sprint passes a runner's limit. Given as `max` to the functions below; without it they read a run. */
export const MAX_BIKE_POWER = 2500;
/** A gap between samples longer than this is a pause: it adds no time (as in best efforts). */
const PAUSE_S = 15;
/** Normalized power's rolling window. */
const NP_WINDOW_S = 30;

const validWatts = (v: number | null | undefined, max = MAX_POWER): v is number => v != null && v > 0 && v <= max;

/** Whether a stream carries power for at least some of its samples. */
export const hasPower = (s: Stream | null | undefined, max = MAX_POWER): boolean => !!s?.power?.some((w) => validWatts(w, max));

export interface PowerEffort { durationS: number; watts: number; startS: number }

/**
 * Best average power per duration in one stream, over moving time (pauses add none), each window scaled to exactly its
 * duration like the pace efforts. Empty without power.
 */
export function extractPowerEfforts(stream: Stream | null, durations: readonly number[] = EFFORT_DURATIONS, max = MAX_POWER): PowerEffort[] {
  if (!stream || stream.t.length < 2 || !hasPower(stream, max)) return [];
  const n = stream.t.length;
  const T = new Float64Array(n), E = new Float64Array(n);
  for (let i = 1; i < n; i++) {
    const dt = stream.t[i] - stream.t[i - 1];
    const moving = dt > 0 && dt <= PAUSE_S ? dt : 0;
    T[i] = T[i - 1] + moving;
    const p = stream.power![i - 1];
    E[i] = E[i - 1] + moving * (validWatts(p, max) ? p : 0);
  }
  const out: PowerEffort[] = [];
  for (const w of durations) {
    if (T[n - 1] < w) break;
    let best = 0, bestStart = 0, i = 0;
    for (let j = 1; j < n; j++) {
      while (i + 1 < j && T[j] - T[i + 1] >= w) i++;
      const span = T[j] - T[i];
      if (span < w) continue;
      const watts = (E[j] - E[i]) / span;
      if (watts > best) { best = watts; bestStart = stream.t[i]; }
    }
    if (best > 0) out.push({ durationS: w, watts: Math.round(best * 10) / 10, startS: Math.round(bestStart) });
  }
  return out;
}

export interface PowerStats { /** Average over moving time with power, W. */ avg: number; /** Normalized power, W. */ np: number; /** Seconds the figures rest on. */ secs: number }

/**
 * Average and normalized power of a run: a 30 s rolling mean of the power, to the fourth power, averaged, fourth root
 * (Coggan). Null without power. A run shorter than the window has NP = average.
 */
export function powerStats(stream: Stream | null, max = MAX_POWER): PowerStats | null {
  if (!stream || !hasPower(stream, max)) return null;
  // One value per moving second (a sample stands for the gap to the next one, as everywhere in zones).
  const secs: number[] = [];
  for (let i = 0; i < stream.t.length; i++) {
    const p = stream.power![i];
    if (p == null) continue;
    const dt = i + 1 < stream.t.length ? stream.t[i + 1] - stream.t[i] : 1;
    if (!(dt > 0) || dt > PAUSE_S) continue;
    const w = validWatts(p, max) ? p : 0;
    for (let k = 0; k < Math.max(1, Math.round(dt)); k++) secs.push(w);
  }
  if (!secs.length) return null;
  const avg = secs.reduce((a, b) => a + b, 0) / secs.length;
  if (secs.length < NP_WINDOW_S) return { avg: Math.round(avg), np: Math.round(avg), secs: secs.length };
  let sum = 0, fourth = 0, count = 0;
  for (let i = 0; i < secs.length; i++) {
    sum += secs[i];
    if (i >= NP_WINDOW_S) sum -= secs[i - NP_WINDOW_S];
    if (i >= NP_WINDOW_S - 1) { fourth += (sum / NP_WINDOW_S) ** 4; count++; }
  }
  return { avg: Math.round(avg), np: Math.round((fourth / count) ** 0.25), secs: secs.length };
}

/* Critical power: work = CP × time + W′ (the same line as distance = CS × time + D′). */
export interface PowerFit { cp: number; wPrimeJ: number; r2: number | null }
export interface PowerFitEffort { watts: number; durationS: number }

const CP_RANGE: [number, number] = [60, 700];
const MAX_W_PRIME = 80000;
const MIN_SPREAD_S = 60;

const plausible = (cp: number, w: number) => Number.isFinite(cp) && Number.isFinite(w) && cp >= CP_RANGE[0] && cp <= CP_RANGE[1] && w >= 0 && w <= MAX_W_PRIME;

/**
 * Least-squares line of work (watts × seconds) against time through two or more maximal efforts. Null when the efforts are too
 * alike in length, out of range, or give a negative W′ (an effort was not all-out).
 */
export function fitCriticalPower(efforts: PowerFitEffort[]): PowerFit | null {
  if (efforts.length < 2) return null;
  if (efforts.some((e) => !(e.watts > 0) || e.durationS < 120 || e.durationS > 1800)) return null;
  const ts = efforts.map((e) => e.durationS);
  if (Math.max(...ts) - Math.min(...ts) < MIN_SPREAD_S) return null;
  const n = efforts.length;
  const mt = ts.reduce((a, b) => a + b, 0) / n;
  const work = efforts.map((e) => e.watts * e.durationS);
  const mw = work.reduce((a, b) => a + b, 0) / n;
  const sxx = efforts.reduce((a, e) => a + (e.durationS - mt) ** 2, 0);
  const sxy = efforts.reduce((a, e, i) => a + (e.durationS - mt) * (work[i] - mw), 0);
  const cp = sxy / sxx, w = mw - cp * mt;
  if (!plausible(cp, w)) return null;
  let r2: number | null = null;
  if (n >= 3) {
    const ssTot = work.reduce((a, x) => a + (x - mw) ** 2, 0);
    const ssRes = efforts.reduce((a, e, i) => a + (work[i] - (cp * e.durationS + w)) ** 2, 0);
    r2 = ssTot > 0 ? Math.round((1 - ssRes / ssTot) * 1000) / 1000 : null;
  }
  return { cp: Math.round(cp), wPrimeJ: Math.round(w), r2 };
}

export const THREE_MIN_S = 180;
/** 3-minute all-out test: CP is the average power over the last 30 s, W′ what the first minutes gave above it. */
export function powerFromThreeMinute(avg3minW: number, last30W: number): PowerFit | null {
  if (!(avg3minW > 0) || !(last30W > 0)) return null;
  const wPrime = (avg3minW - last30W) * THREE_MIN_S;
  return plausible(last30W, wPrime) ? { cp: Math.round(last30W), wPrimeJ: Math.round(wPrime), r2: null } : null;
}

/** A stored best power effort with the run it came from. */
export interface DatedPowerEffort extends PowerEffort { activityId: string; date: ISODate }

/** The best effort per duration among efforts dated within [from, to]. */
export function bestPowerCurve(efforts: DatedPowerEffort[], from: ISODate | null, to: ISODate): DatedPowerEffort[] {
  const best = new Map<number, DatedPowerEffort>();
  for (const e of efforts) {
    if ((from && e.date < from) || e.date > to) continue;
    const b = best.get(e.durationS);
    if (!b || e.watts > b.watts) best.set(e.durationS, e);
  }
  return [...best.values()].sort((a, b) => a.durationS - b.durationS);
}

export interface AutoCp extends PowerFit {
  /** The efforts the fit used, one per duration (3–12 min), each linking to its run. */
  efforts: DatedPowerEffort[];
  newest: ISODate;
}

/** Critical power fitted through the best 3–12 min efforts of the 84 days up to `to`; null with fewer than three durations or an implausible fit. */
export function autoCriticalPower(efforts: DatedPowerEffort[], to: ISODate, windowDays = AUTO_WINDOW_DAYS): AutoCp | null {
  const pts = bestPowerCurve(efforts, addDays(to, -(windowDays - 1)), to).filter((p) => p.durationS >= CS_EFFORT_RANGE[0] && p.durationS <= CS_EFFORT_RANGE[1]);
  if (pts.length < 3) return null;
  const fit = fitCriticalPower(pts.map((p) => ({ watts: p.watts, durationS: p.durationS })));
  return fit ? { ...fit, efforts: pts, newest: pts.reduce((a, p) => (p.date > a ? p.date : a), pts[0].date) } : null;
}

export interface CpTestLike { date: ISODate; cp: number; wPrimeJ: number }

export interface ResolvedCp {
  source: PowerSettings["source"];
  cp: number;
  /** J; null for an own value given without W′. */
  wPrimeJ: number | null;
  r2: number | null;
  /** The test's date. */
  date: ISODate | null;
  /** The efforts an automatic value came from. */
  efforts: DatedPowerEffort[];
}

/**
 * Critical power in force on `date` by the runner's chosen source: fitted from the runs, the newest test on or before the date,
 * or the own value. Null when the chosen source has no value yet (the page then says so).
 */
export function resolveCp(settings: PowerSettings, efforts: DatedPowerEffort[], tests: CpTestLike[], date: ISODate): ResolvedCp | null {
  if (settings.source === "manual") {
    return settings.manualCp ? { source: "manual", cp: settings.manualCp, wPrimeJ: settings.manualWPrime, r2: null, date: null, efforts: [] } : null;
  }
  if (settings.source === "test") {
    const test = tests.filter((x) => x.date <= date).sort((a, b) => a.date.localeCompare(b.date)).at(-1);
    return test ? { source: "test", cp: test.cp, wPrimeJ: test.wPrimeJ, r2: null, date: test.date, efforts: [] } : null;
  }
  const auto = autoCriticalPower(efforts, date);
  return auto ? { source: "auto", cp: auto.cp, wPrimeJ: auto.wPrimeJ, r2: auto.r2, date: auto.newest, efforts: auto.efforts } : null;
}

/** Power zone bounds at 78 / 88 / 95 / 102 % of CP: threshold power lands in zone 4, as threshold pace and HR do. */
export function powerZonesFromCp(cp: number): PowerZoneBounds {
  return INTENSITY_ZONE_SHARES.map((p) => Math.round(cp * p)) as PowerZoneBounds;
}

/** The bounds in use: the runner's own, else from CP; null with neither. `auto` is true when from CP. */
export function powerZonesIn(own: PowerZoneBounds | null, cp: number | null): { bounds: PowerZoneBounds; auto: boolean } | null {
  if (own) return { bounds: own, auto: false };
  return cp ? { bounds: powerZonesFromCp(cp), auto: true } : null;
}

export function powerZoneOf(watts: number, b: PowerZoneBounds): number {
  return watts <= b[0] ? 0 : watts <= b[1] ? 1 : watts <= b[2] ? 2 : watts <= b[3] ? 3 : 4;
}

/** Seconds in each power zone of one run; samples without power, or with none flowing (0 W), count in no zone. */
export function powerZoneSecs(s: Stream, b: PowerZoneBounds, max = MAX_POWER): ZoneSecs {
  const out: ZoneSecs = [0, 0, 0, 0, 0];
  if (!s.power) return out;
  s.t.forEach((_, i) => {
    const p = s.power![i];
    if (!validWatts(p, max)) return;
    out[powerZoneOf(p, b)] += sampleSecs(s.t, i);
  });
  return out;
}

/**
 * Load of a run from its power, on the scale of rTSS: 100 for an hour at CP, (hours × (NP ÷ CP)²) × 100, with the intensity
 * held to 1.2 like the other loads. NP is normalized power, else the average.
 */
export function powerLoad(durationS: number, power: number, cp: number): number {
  const intensity = Math.min(power / cp, 1.2);
  return Math.round((durationS / 3600) * intensity ** 2 * 100);
}

/** Watts per kilo to one decimal; null without a weight. */
export const wattsPerKg = (watts: number, kg: number | null): number | null => (kg && kg > 0 ? Math.round((watts / kg) * 100) / 100 : null);
