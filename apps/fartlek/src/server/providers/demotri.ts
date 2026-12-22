import { addDays, weekStartOf, type ISODate } from "../../shared/dates";
import { powerStats } from "../../shared/power";
import { zoneSecsFromStream } from "../../shared/zones";
import type { Effort, Lap, LapTrigger, Stream, SwimDetail, SwimLength, SwimStroke, Wellness, ZoneBounds } from "../../shared/types";
import type { Slot } from "../../shared/slot";
import { demoShoes } from "./demo";
import type { Provider, ProviderActivity, ProviderDetail } from "./types";

/**
 * The demo triathlete (development only, DEMO_ATHLETE=tri): fourteen weeks in three sports with everything a watch gives, and the
 * plan they were done against. Everything is made up. Kept apart from demo.ts, so the runner's demo stays exactly as it is.
 */
export const TRI_WEEKS_BACK = 26;
/** The ramp starts this many weeks back; before it the weeks are all alike, so fitness has settled. */
export const RAMP_BACK = 14;
/** This week is the fourth of the build block's eight. */
export const TRI_BUILD_FROM = -3;
const WATCH_ZONES: ZoneBounds = [135, 150, 161, 172];

/** One session: what was planned, and what came of it. `done` null = missed; left out = done about as planned. */
export interface TriSession {
  /** Days from Monday. */
  day: number;
  sport: "swim" | "bike" | "run" | "gym";
  effort: Effort;
  slot?: Slot;
  /** Planned minutes (gym, bike, swim), metres (swim) and km (run). */
  min?: number; m?: number; km?: number;
  /** The run goes straight after the day's ride. */
  brick?: boolean;
  notes?: string;
  /** `watts`: a ride's average. `trainer`: indoors, no distance. `open`: a swim in open water. `test`: 20 minutes all-out. */
  done?: { min?: number; watts?: number; trainer?: boolean; open?: boolean; test?: boolean } | null;
}

const MON = 0, TUE = 1, WED = 2, THU = 3, FRI = 4, SAT = 5, SUN = 6;
const gym: TriSession = { day: MON, sport: "gym", effort: "easy", slot: "am", min: 45, done: { min: 45 } };
type Extra = Omit<TriSession, "day" | "sport" | "effort">;
const swim = (day: number, m: number, min: number, o: Extra & { effort?: Effort } = {}): TriSession => ({ day, sport: "swim", effort: "easy", m, min, ...o });
const bike = (day: number, effort: Effort, min: number, o: Extra = {}): TriSession => ({ day, sport: "bike", effort, min, ...o });
const run = (day: number, effort: Effort, km: number, o: Extra = {}): TriSession => ({ day, sport: "run", effort, km, ...o });

/** The build block's weeks as written; the ones before it grow by a rule. */
const BUILD: Record<number, TriSession[]> = {
  [-3]: [gym, swim(MON, 1800, 45, { slot: "pm" }), bike(TUE, "threshold", 70, { done: { min: 74, watts: 208 } }), swim(WED, 2000, 50, { slot: "am" }), run(WED, "easy", 8, { slot: "pm" }),
    bike(THU, "easy", 55, { slot: "am", done: { min: 58, watts: 150, trainer: true } }), run(THU, "threshold", 9, { slot: "pm" }), swim(FRI, 1500, 35, { slot: "noon", done: null }),
    bike(SAT, "long", 170, { done: { min: 180, watts: 166 } }), run(SUN, "long", 14)],
  [-2]: [gym, bike(MON, "threshold", 60, { slot: "pm", notes: "FTP-test, 20 min", done: { min: 61, watts: 196, test: true } }), swim(TUE, 1800, 45), swim(WED, 2200, 55, { slot: "am" }), run(WED, "easy", 8, { slot: "pm" }),
    bike(THU, "easy", 60, { slot: "am", done: { min: 62, watts: 155 } }), run(THU, "threshold", 9, { slot: "pm" }), swim(FRI, 1500, 35, { slot: "noon", notes: "öppet vatten", done: { min: 36, open: true } }),
    bike(SAT, "long", 165, { slot: "am", done: { min: 172, watts: 170 } }), run(SAT, "easy", 4, { brick: true }), run(SUN, "long", 15)],
  [-1]: [gym, swim(MON, 1500, 38, { slot: "pm" }), bike(TUE, "easy", 65, { done: { min: 68, watts: 152 } }), swim(WED, 2000, 50, { slot: "am" }), run(WED, "easy", 7, { slot: "pm" }),
    run(THU, "easy", 6), bike(SAT, "long", 120, { done: { min: 125, watts: 164 } }), run(SUN, "long", 12)],
  0: [gym, swim(MON, 1800, 45, { slot: "pm", done: { min: 45 } }), bike(TUE, "threshold", 75, { done: { min: 78, watts: 212 } }), swim(WED, 2400, 55, { effort: "threshold", slot: "am", done: { min: 52 } }), run(WED, "easy", 9, { slot: "pm", done: null }),
    bike(THU, "easy", 60, { slot: "am", done: { min: 61, watts: 158 } }), run(THU, "threshold", 10, { slot: "pm" }), swim(FRI, 1500, 35, { slot: "noon", notes: "öppet vatten", done: { min: 35, open: true } }),
    bike(SAT, "long", 180, { slot: "am", done: { min: 184, watts: 171 } }), run(SAT, "easy", 5, { brick: true }), run(SUN, "long", 16)],
  1: [gym, swim(MON, 1800, 45, { slot: "pm" }), bike(TUE, "threshold", 80), swim(WED, 2200, 55, { slot: "am" }), run(WED, "easy", 9, { slot: "pm" }),
    bike(THU, "easy", 60, { slot: "am" }), run(THU, "threshold", 10, { slot: "pm" }), swim(FRI, 1500, 35, { slot: "noon" }), bike(SAT, "long", 210), run(SUN, "long", 17)],
  2: [gym, swim(MON, 2000, 50, { slot: "pm" }), bike(TUE, "threshold", 80), swim(WED, 2200, 55, { slot: "am" }), run(WED, "easy", 9, { slot: "pm" }),
    bike(THU, "easy", 60, { slot: "am" }), run(THU, "threshold", 10, { slot: "pm" }), swim(FRI, 1500, 35, { slot: "noon" }), bike(SAT, "long", 210, { slot: "am" }), run(SAT, "easy", 4, { brick: true }), run(SUN, "long", 17)],
  3: [gym, swim(MON, 1500, 38, { slot: "pm" }), bike(TUE, "easy", 60), swim(WED, 2000, 50, { slot: "am" }), run(WED, "easy", 8, { slot: "pm" }), run(THU, "easy", 6), bike(SAT, "long", 170), run(SUN, "long", 13)],
  4: [gym, swim(MON, 2000, 50, { slot: "pm" }), bike(TUE, "threshold", 85), swim(WED, 2400, 60, { slot: "am" }), run(WED, "easy", 9, { slot: "pm" }),
    bike(THU, "easy", 60, { slot: "am" }), run(THU, "threshold", 10, { slot: "pm" }), swim(FRI, 1500, 35, { slot: "noon" }), bike(SAT, "long", 230), run(SUN, "long", 17)],
};

/** Every fourth week is lighter, and so are the third and the seventh of the build block. */
export const isLighterWeek = (w: number) => ((w % 4) + 4) % 4 === 3;
export const TRI_LAST_WEEK = 4;

/** The sessions of a week, by its distance from this one. */
export function triWeek(w: number): TriSession[] {
  if (BUILD[w]) return BUILD[w];
  const i = Math.max(8, w + RAMP_BACK), k = isLighterWeek(w) ? 0.75 : 1; // 0 = the first week of the ramp
  const five = (v: number) => Math.round((v * k) / 5) * 5, hundred = (v: number) => Math.round((v * k) / 100) * 100, km = (v: number) => Math.round(v * k);
  return [gym, swim(MON, hundred(1500), five(38), { slot: "pm" }), bike(TUE, "easy", five(50 + i * 1.5), { done: { min: five(50 + i * 1.5) + 2, watts: 146 + (i >> 1) } }),
    swim(WED, hundred(1800), five(45), { slot: "am" }), run(WED, "easy", km(6 + i / 6), { slot: "pm", ...(i === 6 ? { done: null } : {}) }), run(FRI, "easy", km(6 + i / 5), i === 3 ? { done: null } : {}),
    bike(SAT, "long", five(105 + i * 5), { done: { min: five(105 + i * 5) + 3, watts: 152 + i } }), run(SUN, "long", km(10 + i / 3))];
}

type Rand = () => number;
function rng(seed: number): Rand {
  let s = seed % 2147483647 || 1;
  return () => (s = (s * 16807) % 2147483647) / 2147483647;
}

const mean = (xs: number[]) => xs.reduce((a, b) => a + b, 0) / xs.length;
/** Heart rate follows the effort with a delay of a minute or so, and drifts up over a long session. */
function pulse(r: Rand, start: number) {
  let hr = start;
  return (target: number, dt: number) => {
    hr += (target - hr) * (1 - Math.exp(-dt / 45));
    return Math.round(hr + (r() - 0.5) * 3);
  };
}

/** A stretch at one effort. `v` m/s, `press`: the runner pressed lap, else laps come by distance. */
interface Seg { s: number; v: number; hr: number; cad: number; watts?: number; press?: boolean }

/** A run or a ride from its stretches: a sample every 5 s, laps by the button or every `autoM`. */
function moving(r: Rand, segs: Seg[], o: { autoM: number; trainer?: boolean; hill: number }): { stream: Stream; laps: Lap[]; distanceM: number; durationS: number } {
  const power = segs.some((x) => x.watts != null), hrOf = pulse(r, segs[0].hr - 25);
  const stream: Stream = { t: [], hr: [], speed: [], alt: [], cad: [], ...(power ? { power: [] } : {}) };
  const laps: Lap[] = [];
  let t = 0, dist = 0, lap = { t: 0, dist: 0, from: 0 };
  const total = segs.reduce((a, x) => a + x.s, 0);
  const close = (trigger: LapTrigger) => {
    const n = stream.t.length;
    if (n === lap.from) return;
    const at = <T,>(xs: (T | null)[] | undefined) => (xs ?? []).slice(lap.from, n).filter((x): x is T => x != null);
    const alt = at<number>(stream.alt), hr = at<number>(stream.hr), up = alt.reduce((a, x, i) => a + Math.max(0, i ? x - alt[i - 1] : 0), 0);
    const ps = power ? powerStats({ ...stream, t: stream.t.slice(lap.from, n), power: stream.power!.slice(lap.from, n) }) : null;
    laps.push({
      index: laps.length, distanceM: o.trainer ? 0 : Math.round(dist - lap.dist), durationS: Math.round(t - lap.t), avgHr: Math.round(mean(hr)), startS: Math.round(lap.t), trigger,
      maxHr: Math.max(...hr), cadence: Math.round(mean(at<number>(stream.cad))), elevGain: alt.length ? Math.round(up) : null, elevLoss: alt.length ? Math.round(Math.max(0, up - (alt.at(-1)! - alt[0]))) : null,
      ...(ps ? { avgPower: ps.avg, normPower: ps.np, maxPower: Math.max(...at<number>(stream.power)) } : {}),
    });
    lap = { t, dist, from: n };
  };
  segs.forEach((g, i) => {
    if (i && (g.press || segs[i - 1].press)) close("manual");
    for (let x = 0; x < g.s; x += 5) {
      const dt = Math.min(5, g.s - x), v = g.v * (1 + (r() - 0.5) * 0.06);
      stream.t.push(Math.round(t));
      stream.hr.push(hrOf(g.hr + (t / 3600) * 2.5, dt));
      stream.speed.push(o.trainer ? null : Math.round(v * 100) / 100);
      stream.alt.push(o.trainer ? null : Math.round((38 + Math.sin(dist / 1900) * o.hill + Math.sin(dist / 430) * 2) * 10) / 10);
      stream.cad!.push(Math.round(g.cad + (r() - 0.5) * 4));
      if (power) stream.power!.push(Math.max(0, Math.round((g.watts ?? 0) * (1 + (r() - 0.5) * 0.16))));
      t += dt; dist += v * dt;
      if (!g.press && !o.trainer && dist - lap.dist >= o.autoM && total - t > 60) close("distance");
    }
  });
  close("end");
  return { stream, laps, distanceM: o.trainer ? 0 : Math.round(dist), durationS: Math.round(t) };
}

const rideSpeed = (watts: number) => 7.9 * (watts / 158) ** 0.42;
/** A ride that averages `watts`: threshold as 3 × 12 min, a test with its 20 minutes at 258 W, else steady with some life in it. */
function buildRide(r: Rand, effort: Effort, min: number, watts: number, o: { trainer?: boolean; test?: boolean }) {
  const total = min * 60, seg = (s: number, w: number, hr: number, cad: number, press = false): Seg => ({ s, v: rideSpeed(w), hr, cad, watts: w, press });
  let segs: Seg[];
  if (o.test || effort === "threshold") {
    const work = o.test ? { n: 1, s: 1200, w: 258, hr: 166 } : { n: 3, s: 720, w: 240, hr: 160 };
    const rest = 300, easyS = total - work.n * work.s;
    const easyW = Math.round((watts * total - work.n * work.s * work.w) / easyS); // what the rest has to be for the average to land
    const warm = 900, cool = easyS - warm - (work.n - 1) * rest;
    segs = [seg(warm, easyW, 132, 88)];
    for (let i = 0; i < work.n; i++) { segs.push(seg(work.s, work.w, work.hr + i, 91, true)); if (i < work.n - 1) segs.push(seg(rest, easyW, 135, 86)); }
    segs.push(seg(cool, easyW, 138, 87));
  } else {
    const hr = effort === "long" ? 134 : 128, part = total / 6;
    segs = [0.94, 1.02, 1.05, 0.97, 1.05, 0.97].map((k) => seg(part, watts * k, hr + (k - 1) * 60, 87));
  }
  const out = moving(r, segs, { autoM: 10_000, trainer: o.trainer, hill: 24 });
  // Noise moves the mean a watt or so: put it back where the plan's text says it was.
  const off = watts - mean(out.stream.power!.map((x) => x ?? 0));
  out.stream.power = out.stream.power!.map((x) => Math.max(0, Math.round(x! + off)));
  return out;
}

/** A run: threshold is 2 km easy, 3 × 8 min and the rest easy, a lap press per rep; everything else is even. */
function buildRunning(r: Rand, effort: Effort, km: number, brick: boolean) {
  const seg = (s: number, pace: number, hr: number, press = false): Seg => ({ s: Math.round(s), v: 1000 / pace, hr, cad: 164 + (350 - pace) / 7, press });
  const easy = 345 + (r() - 0.5) * 8;
  if (effort !== "threshold") return moving(r, [seg(km * (effort === "long" ? easy + 6 : easy - (brick ? 8 : 0)), effort === "long" ? easy + 6 : easy - (brick ? 8 : 0), effort === "long" ? 145 : 141)], { autoM: 1000, hill: 9 });
  const thr = 287 + (r() - 0.5) * 6, segs = [seg(2 * easy, easy, 139)];
  for (let i = 0; i < 3; i++) { segs.push(seg(480, thr, 167 + i, true)); if (i < 2) segs.push(seg(120, 400, 148, true)); }
  const used = 2 + (3 * 480) / thr + (2 * 120) / 400;
  segs.push(seg(Math.max(0.8, km - used) * easy, easy, 146));
  return moving(r, segs, { autoM: 1000, hill: 6 });
}

interface SwimSet { m: number; /** Metres swum without a rest. */ rep: number; pace: number; hr: number; stroke: SwimStroke }
/** A pool swim that takes `min` minutes with its rests: warm-up, a drill set, the main set and an easy end. */
function buildPool(r: Rand, effort: Effort, m: number, min: number): { stream: Stream; laps: Lap[]; swim: SwimDetail; distanceM: number; durationS: number } {
  const POOL = 25, main = m - (effort === "threshold" ? 700 : 500);
  const sets: SwimSet[] = effort === "threshold"
    ? [{ m: 300, rep: 300, pace: 128, hr: 126, stroke: "freestyle" }, { m: 200, rep: 50, pace: 142, hr: 128, stroke: "drill" }, { m: main, rep: 100, pace: 114, hr: 152, stroke: "freestyle" }, { m: 200, rep: 200, pace: 130, hr: 134, stroke: "backstroke" }]
    : [{ m: 300, rep: 300, pace: 130, hr: 124, stroke: "freestyle" }, { m: 100, rep: 50, pace: 145, hr: 124, stroke: "drill" }, { m: main, rep: main % 200 ? 100 : 200, pace: 126, hr: 133, stroke: "freestyle" }, { m: 100, rep: 100, pace: 134, hr: 126, stroke: "breaststroke" }];
  const reps = sets.flatMap((s) => Array.from({ length: Math.round(s.m / s.rep) }, () => s));
  const lengths: SwimLength[] = [], laps: Lap[] = [], hrOf = pulse(r, 100), hrAt: { until: number; hr: number }[] = [];
  const swum = reps.reduce((a, s) => a + (s.rep / 100) * s.pace, 0), rest = Math.max(8, (min * 60 - swum) / (reps.length - 1));
  let t = 0;
  const lapOf = (from: number, distanceM: number, active: number, stroke: SwimStroke | null) => laps.push({
    index: laps.length, distanceM, durationS: Math.round(t - from), avgHr: null, startS: Math.round(from), trigger: "manual", maxHr: null, cadence: active && stroke !== "drill" ? Math.round(24 + r() * 3) : null,
    elevGain: null, elevLoss: null, swimS: active ? Math.round(t - from) : 0, activeLengths: active, ...(stroke ? { stroke } : {}),
  });
  reps.forEach((s, i) => {
    const from = t, n = s.rep / POOL;
    for (let k = 0; k < n; k++) {
      const d = Math.round((s.pace / 100) * POOL * (1 + (r() - 0.5) * 0.05) * 10) / 10;
      // Drills have no stroke count: the watch only takes the time.
      lengths.push({ startS: Math.round(t * 10) / 10, durationS: d, active: true, lap: laps.length, stroke: s.stroke, strokes: s.stroke === "drill" ? null : Math.round(9 + r() * 2) });
      t += d;
    }
    hrAt.push({ until: t, hr: s.hr });
    lapOf(from, s.rep, n, s.stroke);
    if (i === reps.length - 1) return;
    const at = t;
    lengths.push({ startS: Math.round(t * 10) / 10, durationS: Math.round(rest * 10) / 10, active: false, lap: laps.length, stroke: null, strokes: null });
    t += rest;
    hrAt.push({ until: t, hr: s.hr - 22 });
    lapOf(at, 0, 0, null);
  });
  const stream: Stream = { t: [], hr: [], speed: [], alt: [], cad: [] };
  let li = 0, hi = 0;
  for (let x = 0; x < t; x += 5) {
    while (li < lengths.length - 1 && lengths[li + 1].startS <= x) li++;
    while (hi < hrAt.length - 1 && hrAt[hi].until <= x) hi++;
    const l = lengths[li];
    stream.t.push(x);
    stream.hr.push(hrOf(hrAt[hi].hr, 5));
    stream.speed.push(l.active ? Math.round((POOL / l.durationS) * 100) / 100 : 0);
    stream.alt.push(null);
    stream.cad!.push(l.active && l.strokes ? Math.round((l.strokes / l.durationS) * 60) : null);
  }
  for (const l of laps) {
    const hr = stream.hr.filter((h, i): h is number => h != null && stream.t[i] >= l.startS! && stream.t[i] < l.startS! + l.durationS);
    if (hr.length) { l.avgHr = Math.round(mean(hr)); l.maxHr = Math.max(...hr); }
  }
  laps.at(-1)!.trigger = "end";
  const swimS = Math.round(lengths.filter((l) => l.active).reduce((a, l) => a + l.durationS, 0));
  return { stream, laps, swim: { poolM: POOL, unit: "m", swimS, lengths }, distanceM: m, durationS: Math.round(t) };
}

/** Open water: a line on the map and no lengths; the speed is as jumpy as a watch under water has it. */
function buildOpen(r: Rand, m: number, min: number) {
  const s = min * 60, v = m / s, hrOf = pulse(r, 105), stream: Stream = { t: [], hr: [], speed: [], alt: [], cad: [] };
  for (let x = 0; x < s; x += 5) {
    stream.t.push(x); stream.hr.push(hrOf(136, 5)); stream.alt.push(null); stream.cad!.push(Math.round(27 + r() * 3));
    stream.speed.push(Math.round(v * (1 + (r() - 0.5) * 0.5) * 100) / 100);
  }
  const n = Math.max(1, Math.round(m / 500));
  const laps: Lap[] = Array.from({ length: n }, (_, i) => ({
    index: i, distanceM: Math.round(m / n), durationS: Math.round(s / n), avgHr: Math.round(mean(stream.hr.slice(Math.floor((i * stream.t.length) / n), Math.floor(((i + 1) * stream.t.length) / n)) as number[])),
    startS: Math.round((i * s) / n), trigger: i === n - 1 ? "end" : "distance", maxHr: 142, cadence: 28, elevGain: null, elevLoss: null, swimS: Math.round(s / n), stroke: "freestyle",
  }));
  return { stream, laps, swim: { poolM: null, unit: null, swimS: s, lengths: [] } as SwimDetail, distanceM: m, durationS: s };
}

export interface TriActivity { a: ProviderActivity; detail: ProviderDetail; /** Which session of which week it was. */ w: number; session: TriSession }

const NAMES: Record<string, string> = {
  "swim:easy": "Simning, lugnt", "swim:threshold": "Simning, tröskel", "bike:easy": "Cykling, lugnt", "bike:threshold": "Cykling, 3 × 12 min", "bike:long": "Cykling, långpass",
  "run:easy": "Lugn löpning", "run:long": "Långpass", "run:threshold": "Tröskel 3 × 8 min",
};
const clock = (min: number) => `${String(Math.floor(min / 60)).padStart(2, "0")}:${String(min % 60).padStart(2, "0")}:00`;

/** Whether a session has been done by now: the days before today, and today the morning's. */
const happened = (date: ISODate, s: TriSession, today: ISODate) => date < today || (date === today && s.slot === "am");

export function generateTri(seed: number, today: ISODate): { list: TriActivity[]; wellness: Wellness[] } {
  const thisWeek = weekStartOf(today, "monday"), list: TriActivity[] = [];
  for (let w = -TRI_WEEKS_BACK; w <= 0; w++) {
    triWeek(w).forEach((s, i) => {
      const date = addDays(thisWeek, w * 7 + s.day);
      if (s.done === null || !happened(date, s, today)) return;
      const r = rng(seed * 7919 + (w + 50) * 1009 + i * 31 + 7), d = s.done ?? {}, off = Math.floor(r() * 12);
      const ride = s.brick ? list.find((x) => x.w === w && x.session.day === s.day && x.session.sport === "bike") : null;
      // A brick's run starts three minutes after the ride ends.
      const start = ride ? Math.round((Number(ride.a.startTimeLocal.slice(11, 13)) * 60 + Number(ride.a.startTimeLocal.slice(14, 16))) + ride.a.durationS / 60) + 3
        : (s.slot === "am" ? 6 * 60 + 20 : s.slot === "noon" ? 11 * 60 + 40 : s.day >= SAT ? 9 * 60 : 17 * 60 + 15) + off;
      const base = { id: `demo:${date}-${s.sport}${ride ? "-brick" : ""}`, startTimeLocal: `${date} ${clock(start)}`, eventType: "training" };
      if (s.sport === "gym") {
        list.push({ w, session: s, a: { ...base, name: "Styrka", typeKey: "strength_training", distanceM: 0, durationS: (d.min ?? s.min!) * 60, avgHr: 104, maxHr: 131, elevationGain: null, zoneSecs: null }, detail: { laps: [], stream: null } });
        return;
      }
      const built = s.sport === "bike" ? buildRide(r, s.effort, d.min ?? s.min!, d.watts ?? 155, d)
        : s.sport === "run" ? buildRunning(r, s.effort, s.km!, !!s.brick)
        : d.open ? buildOpen(r, s.m!, d.min ?? s.min!) : buildPool(r, s.effort, s.m!, d.min ?? s.min! + Math.round((r() - 0.5) * 4));
      const hr = built.stream.hr.filter((h): h is number => h != null);
      const typeKey = s.sport === "bike" ? (d.trainer ? "indoor_cycling" : "road_biking") : s.sport === "run" ? "running" : d.open ? "open_water_swimming" : "lap_swimming";
      const { stream, laps } = built, swim = "swim" in built ? (built.swim as SwimDetail) : null;
      list.push({
        w, session: s,
        a: {
          ...base, name: d.test ? "FTP-test, 20 min" : d.open ? "Simning, öppet vatten" : d.trainer ? "Cykling på trainer" : NAMES[`${s.sport}:${s.effort}`], typeKey, distanceM: built.distanceM, durationS: built.durationS,
          avgHr: Math.round(mean(hr)), maxHr: Math.max(...hr), elevationGain: s.sport === "swim" || d.trainer ? null : laps.reduce((a, l) => a + (l.elevGain ?? 0), 0), zoneSecs: zoneSecsFromStream(stream, WATCH_ZONES),
        },
        detail: { laps, stream, swim },
      });
    });
  }
  list.sort((x, y) => y.a.startTimeLocal.localeCompare(x.a.startTimeLocal));
  const r = rng(seed * 104729 + 3);
  const wellness: Wellness[] = Array.from({ length: 35 }, (_, i) => ({
    date: addDays(today, -i), hrvWeeklyAvg: Math.round(63 + r() * 5), hrvLastNight: Math.round(57 + r() * 16), hrvBaselineLow: 56,
    restingHr: Math.round(47 + r() * 4), bodyBatteryMax: Math.round(66 + r() * 28), sleepScore: Math.round(66 + r() * 26),
  }));
  return { list, wellness };
}

export function createTriDemoProvider(seed: number, today: ISODate): Provider {
  const { list, wellness } = generateTri(seed, today);
  const byId = new Map(list.map((g) => [g.a.id, g])), PAGE = 45;
  return {
    name: "demo",
    pageSize: PAGE,
    async activities(page) { return list.slice(page * PAGE, (page + 1) * PAGE).map((g) => g.a); },
    async detail(id) {
      const g = byId.get(id);
      if (!g) throw new Error("unknown demo activity");
      return g.detail;
    },
    async wellness(dates) { return wellness.filter((w) => dates.includes(w.date)); },
    async vo2max(from, to) {
      const out: { date: ISODate; value: number }[] = [];
      for (let d = from; d <= to; d = addDays(d, 1)) {
        const ago = Math.round((Date.parse(today) - Date.parse(d)) / 86400000);
        if (ago >= 0 && ago % 4 === 0) out.push({ date: d, value: Math.round((53 - (ago / 365) * 2.5) * 10) / 10 });
      }
      return out;
    },
    async shoes() { return demoShoes(today); },
  };
}
