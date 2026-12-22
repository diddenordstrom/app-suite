import { KM_PER_MI } from "./format";
import { BIKE_KMH_DEFAULT, SWIM_PACE_DEFAULT } from "./sportweek";
import { EFFORT_IF } from "./sports";
import type { Judge, ResolvedTarget, StepDef, StepLang, StepRefs, StepTarget, StepTotals, WorkoutSteps } from "./steps";
import { flattenSteps } from "./steps";
import type { Msg, PaceZoneBounds, PowerZoneBounds, TriSport } from "./types";

/*
 * What is different about the steps of a ride and a swim (docs/decisions/fartlek-triathlon.md); the grammar around them, repeats
 * and rests, is shared/steps.ts, which calls in here for these two sports and never for a run.
 *   Ride: 15 min easy, 3x12 min @95-100% / 5 min easy, 14 min easy      @ftp, @230-245W, @z2, @150 (bpm)
 *   Swim: 400 m easy, 8x100 m @css / 20 s rest, 200 m easy              @css+3 (s per 100 m), @1:52, @z2
 * A ride's amounts are minutes and seconds (or km), a swim's metres and seconds. `@95%` alone is one share, not a range.
 */

type Words = { sv: string; en: string; read: string[] };
const EASY: Words = { sv: "lugnt", en: "easy", read: ["lugnt", "lugn", "lätt", "latt", "easy"] };
/** Standing still: at the wall, or off the bike. */
const REST: Words = { sv: "vila", en: "rest", read: ["vila", "rest", "stilla", "paus", "pause"] };
const THRESHOLD_WORDS = ["tröskel", "troskel", "threshold", "thr"];
const JUDGE_WORDS: Record<TriSport, Partial<Record<Judge, Words>>> = {
  bike: { power: { sv: "watt", en: "power", read: ["watt", "watts", "effekt", "power"] }, hr: { sv: "puls", en: "hr", read: ["puls", "hr", "heart", "pulse"] } },
  swim: { pace: { sv: "tempo", en: "pace", read: ["tempo", "fart", "pace"] }, hr: { sv: "puls", en: "hr", read: ["puls", "hr", "heart", "pulse"] } },
};

export const SPORT_LIMITS = { pct: [30, 250], watts: [30, 2000], cssOff: 60, pace100: [40, 400], swimM: 30_000 } as const;

const mmss = (sec: number) => { const s = Math.round(sec); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`; };
const within = (n: number, [lo, hi]: readonly [number, number]) => n >= lo && n <= hi;
const sorted = (a: number, b: number): [number, number] => (a <= b ? [a, b] : [b, a]);

/* ---------- Text ---------- */

/** `@1:52/100m`: the unit says nothing new, and its slash would read as the rest of a repeat. A rest of 100 m has its target after it. */
export const stripPer100 = (text: string) => text.replace(/(\d:[0-5]\d)\/100 ?m\b(?!\s*[a-zåäö@])/gi, "$1");

export function parseSportTarget(raw: string, sport: TriSport): { target: StepTarget | null; judge?: Judge } | Msg {
  let s = raw.trim().toLowerCase();
  const bad: Msg = { key: "steps.badTarget", params: { text: raw.trim() } };
  let judge: Judge | undefined;
  const jm = s.match(/:\s*([a-zåäö]+)$/);
  if (jm) {
    judge = (Object.keys(JUDGE_WORDS[sport]) as Judge[]).find((k) => JUDGE_WORDS[sport][k]!.read.includes(jm[1]));
    if (!judge) return { key: `tri.sessions.err.${sport}Judge`, params: { text: jm[1] } };
    s = s.slice(0, jm.index).trim();
  }
  s = s.replace(/^@\s*/, "").replace(/[–—−]/g, "-");
  const out = (target: StepTarget | null) => ({ target, ...(judge && judge !== sportJudge(target, sport) ? { judge } : {}) });
  if (!s) return out(null);
  if (EASY.read.includes(s)) return out({ kind: "easy" });
  if (REST.read.includes(s)) return { target: { kind: "rest" } };
  let m = s.match(/^(?:z|zon|zone)\s*([1-5])$/);
  if (m) return out({ kind: "zone", zone: Number(m[1]) });
  if (sport === "bike") {
    if (s === "ftp" || THRESHOLD_WORDS.includes(s)) return out({ kind: "ftp", lo: 100, hi: 100 });
    m = s.match(/^(\d{2,3})\s*(?:%\s*)?(?:-\s*(\d{2,3})\s*)?%(?:\s*(?:av|of)?\s*ftp)?$/);
    if (m) {
      const [lo, hi] = sorted(Number(m[1]), Number(m[2] ?? m[1]));
      return within(lo, SPORT_LIMITS.pct) && within(hi, SPORT_LIMITS.pct) ? out({ kind: "ftp", lo, hi }) : bad;
    }
    m = s.match(/^(\d{2,4})\s*w?\s*(?:-\s*(\d{2,4})\s*)?w(?:att|atts)?$/);
    if (m) {
      const [lo, hi] = sorted(Number(m[1]), Number(m[2] ?? m[1]));
      return within(lo, SPORT_LIMITS.watts) && within(hi, SPORT_LIMITS.watts) ? out({ kind: "watts", lo, hi }) : bad;
    }
  } else {
    if (THRESHOLD_WORDS.includes(s)) return out({ kind: "css", lo: 0, hi: 0 });
    m = s.match(/^css(?:\s*([+-])\s*(\d{1,3})(?:\s*(?:\.\.|-)\s*([+-]?\d{1,3}))?)?\s*s?$/);
    if (m) {
      const a = m[2] ? Number(`${m[1]}${m[2]}`) : 0;
      const [lo, hi] = sorted(a, m[3] != null ? Number(m[3]) : a);
      return Math.max(Math.abs(lo), Math.abs(hi)) <= SPORT_LIMITS.cssOff ? out({ kind: "css", lo, hi }) : bad;
    }
    m = s.match(/^(\d{1,2}):([0-5]\d)$/);
    if (m) {
      const sec = Number(m[1]) * 60 + Number(m[2]);
      return within(sec, SPORT_LIMITS.pace100) ? out({ kind: "pace100", sec }) : bad;
    }
  }
  m = s.match(/^(\d{2,3})(?:\s*(?:bpm|slag))?$/);
  if (m) return within(Number(m[1]), [60, 230]) ? out({ kind: "hr", bpm: Number(m[1]) }) : bad;
  return { key: `tri.sessions.err.${sport}Target`, params: { text: s } };
}

const UNIT: [string, RegExp][] = [["km", /^(km|k)$/], ["mi", /^mi$/], ["m", /^(m|mtr|meter|meters|metre|metres)$/], ["min", /^(min|mins|minuter|minut|minutes|minute)$/], ["s", /^(s|sek|sec|sekunder|seconds)$/]];

/** One step: `<amount> [target]`. A bare number is what the sport is counted in: minutes on the bike, metres in the water. */
export function parseSportStep(raw: string, sport: TriSport, rest: boolean): StepDef | Msg {
  const text = raw.trim();
  const m = text.match(/^(\d+(?:[.,]\d+)?)\s*([a-zåäö]+)?(?![\wåäö:])\s*(.*)$/i);
  if (!m) return { key: "steps.cantRead", params: { text } };
  const n = Number(m[1].replace(",", ".")), word = (m[2] ?? "").toLowerCase();
  let unit = UNIT.find(([, re]) => re.test(word))?.[0], tail = m[3];
  if (!unit) { unit = sport === "bike" ? "min" : "m"; tail = `${m[2] ?? ""} ${m[3]}`; }
  const def: StepDef = { target: null };
  const round = (x: number) => Math.round(x * 1000) / 1000;
  const metres = unit === "m" ? n : unit === "km" ? n * 1000 : unit === "mi" ? n * KM_PER_MI * 1000 : null;
  if (unit === "min") def.min = round(n);
  else if (unit === "s") def.s = Math.round(n);
  else if (sport === "swim") def.m = Math.round(metres!);
  else def.km = round(metres! / 1000);
  const far = def.m ?? (def.km ?? 0) * 1000;
  if (!(Math.round(n * 1000) > 0) || def.s === 0 || def.m === 0 || far > (sport === "swim" ? SPORT_LIMITS.swimM : 500_000) || stepSecs(def)! > 600 * 60) return { key: "steps.badAmount", params: { text } };
  const t = parseSportTarget(tail, sport);
  if ("key" in t) return t;
  def.target = t.target;
  if (t.judge) def.judge = t.judge;
  if (stepSecs(def) == null && t.target?.kind === "rest") return { key: "tri.sessions.err.restTime", params: { text } };
  // A rest that says nothing more is what a rest is in the sport: easy spinning, or the wall.
  if (rest && !def.target) def.target = sport === "swim" && stepSecs(def) != null ? { kind: "rest" } : { kind: "easy" };
  return def;
}

const signed = (n: number) => `${n < 0 ? "-" : "+"}${Math.abs(n)}`;
/** The targets only these sports have, as text that reads back to the same target. */
export function sportTargetText(t: Extract<StepTarget, { kind: "ftp" | "watts" | "css" | "pace100" | "rest" }>, lang: StepLang): string {
  switch (t.kind) {
    case "ftp": return t.lo !== t.hi ? `@${t.lo}-${t.hi}%` : t.lo === 100 ? "@ftp" : `@${t.lo}%`;
    case "watts": return `@${t.lo === t.hi ? t.lo : `${t.lo}-${t.hi}`}W`;
    case "css": return t.lo !== t.hi ? `@css${signed(t.lo)}..${signed(t.hi)}` : t.lo === 0 ? "@css" : `@css${signed(t.lo)}`;
    case "pace100": return `@${mmss(t.sec)}`;
    case "rest": return REST[lang];
  }
}
export const sportJudgeText = (j: Judge, sport: TriSport, lang: StepLang) => JUDGE_WORDS[sport][j]?.[lang] ?? "";

/* ---------- Amounts ---------- */

/** A step's length in seconds, or in metres; null when it is given the other way. */
export const stepSecs = (d: StepDef): number | null => (d.s != null ? d.s : d.min != null ? d.min * 60 : null);
export const stepMetres = (d: StepDef): number | null => (d.m != null ? d.m : d.km != null ? d.km * 1000 : null);

/* ---------- Targets against the runner's numbers ---------- */

/** Zone bounds as shares: of FTP, and of CSS pace (slowest first). */
export const BIKE_POWER_SHARES = [0.55, 0.75, 0.9, 1.05] as const;
export const SWIM_PACE_SHARES = [1.15, 1.07, 1.02, 0.98] as const;
export const powerBounds = (r: StepRefs): PowerZoneBounds | null => r.powerZones ?? (r.ftp ? BIKE_POWER_SHARES.map((p) => Math.round(r.ftp! * p)) as PowerZoneBounds : null);
export const swimBounds = (r: StepRefs): PaceZoneBounds | null => r.swimZones ?? (r.css ? SWIM_PACE_SHARES.map((p) => Math.round(r.css! * p)) as PaceZoneBounds : null);

/** Room around a target that is one number: a share of the watts, and seconds per 100 m. */
const WATT_ROOM = 0.03;
const PACE_ROOM = 2;

export const sportJudge = (t: StepTarget | null, sport: TriSport): Judge | null =>
  !t || t.kind === "rest" ? null : t.kind === "hr" ? "hr" : sport === "bike" ? "power" : "pace";

/** The power zone (1–5) a share of FTP falls in. */
const zoneOfShare = (share: number) => { const i = BIKE_POWER_SHARES.findIndex((p) => share <= p); return i < 0 ? 5 : i + 1; };

/** Watts a ride's target means; null without an FTP, unless they were typed. */
export function wattsOf(t: StepTarget | null, refs: StepRefs): [number, number] | null {
  const room = (lo: number, hi: number): [number, number] => (lo === hi ? [Math.round(lo * (1 - WATT_ROOM)), Math.round(hi * (1 + WATT_ROOM))] : [Math.round(lo), Math.round(hi)]);
  if (t?.kind === "watts") return room(t.lo, t.hi);
  if (t?.kind === "ftp") return refs.ftp ? room((refs.ftp * t.lo) / 100, (refs.ftp * t.hi) / 100) : null;
  const z = powerBounds(refs);
  if (!z) return null;
  if (t?.kind === "easy") return [z[0], z[1]];
  // The outer zones have one bound: the other end is only so a watch has a range to show.
  if (t?.kind === "zone") return t.zone === 1 ? [Math.round(z[0] * 0.7), z[0]] : t.zone === 5 ? [z[3], Math.round(z[3] * 1.2)] : [z[t.zone - 2], z[t.zone - 1]];
  return null;
}

/** Seconds per 100 m a swim's target means, fast end first; null without a CSS, unless the pace was typed. */
export function pace100Of(t: StepTarget | null, refs: StepRefs): [number, number] | null {
  const room = (fast: number, slow: number): [number, number] => (fast === slow ? [Math.round(fast) - PACE_ROOM, Math.round(slow) + PACE_ROOM] : [Math.round(fast), Math.round(slow)]);
  if (t?.kind === "pace100") return room(t.sec, t.sec);
  if (t?.kind === "css") return refs.css ? room(refs.css + t.lo, refs.css + t.hi) : null;
  const z = swimBounds(refs);
  if (!z) return null;
  if (t?.kind === "easy") return [z[1], z[0]];
  if (t?.kind === "zone") return t.zone === 1 ? [z[0], Math.round(z[0] * 1.15)] : t.zone === 5 ? [Math.round(z[3] * 0.9), z[3]] : [z[t.zone - 1], z[t.zone - 2]];
  return null;
}

function hrOf(t: StepTarget | null, refs: StepRefs): [number, number] | null {
  if (t?.kind === "hr") return [t.bpm - 3, t.bpm + 3];
  const z = refs.zones;
  if (!z) return null;
  if (t?.kind === "easy") return [z[0] + 1, z[1]];
  // A share of FTP without an FTP: the heart-rate zone at the same place. Not above threshold, where the heart lags behind the reps.
  const zone = t?.kind === "zone" ? t.zone : t?.kind === "ftp" ? zoneOfShare((t.lo + t.hi) / 200) : 0;
  if (!zone || (zone === 5 && t?.kind === "ftp")) return null;
  return zone === 1 ? [z[0] - 30, z[0]] : zone === 5 ? [z[3] + 1, 230] : [z[zone - 2] + 1, z[zone - 1]];
}

/** `resolveTarget` for a ride or a swim: `watts` or `pace100` instead of a run's pace. Easy can't be too easy, in any unit. */
export function resolveSportTarget(def: StepDef, refs: StepRefs, sport: TriSport): ResolvedTarget {
  const t = def.target, main = sport === "bike" ? wattsOf(t, refs) : pace100Of(t, refs), hr = hrOf(t, refs);
  let judge = def.judge ?? sportJudge(t, sport);
  if (judge === "hr" && !hr) judge = main ? (sport === "bike" ? "power" : "pace") : null;
  // A wrist's heart rate in water is too poor to stand in for a pace nobody has set.
  else if (judge && judge !== "hr" && !main) judge = hr && sport === "bike" ? "hr" : null;
  return { pace: null, hr, hrRef: null, hrCeiling: t?.kind === "easy" || (t?.kind === "zone" && t.zone === 1), judge, ...(sport === "bike" ? { watts: main } : { pace100: main }) };
}

/** Whether a target is what a session is about, so the easy steps round it are warm-up and cool-down. */
export function isSportHard(t: StepTarget): boolean {
  switch (t.kind) {
    case "ftp": return (t.lo + t.hi) / 2 > 75;
    case "css": return (t.lo + t.hi) / 2 < 7;
    case "watts": case "pace100": return true;
    default: return false;
  }
}

/** Share of threshold (power, or swim speed) a target is at, for the profile's height and a row's colour. */
export function sportIntensity(t: StepTarget | null, refs: StepRefs, sport: TriSport): number {
  const css = refs.css ?? 120;
  switch (t?.kind) {
    case "rest": return 0;
    case "ftp": return (t.lo + t.hi) / 200;
    case "watts": return refs.ftp ? (t.lo + t.hi) / 2 / refs.ftp : 0.95;
    case "css": return css / (css + (t.lo + t.hi) / 2);
    case "pace100": return refs.css ? refs.css / t.sec : 1;
    case "zone": return (sport === "bike" ? [0.5, 0.65, 0.83, 0.97, 1.15] : [0.85, 0.9, 0.955, 1, 1.05])[t.zone - 1];
    case "hr": return refs.zones ? sportIntensity({ kind: "zone", zone: refs.zones.filter((b) => t.bpm > b).length + 1 }, refs, sport) : 0.83;
    default: return EFFORT_IF[sport].easy;
  }
}

/* ---------- Totals ---------- */

/** Pace a swim step is timed with: its target, else easy. Without a CSS the one that puts an easy swim at the usual guess. */
function estPace100(t: StepTarget | null, refs: StepRefs): number {
  const known = refs.css ? refs : { ...refs, css: SWIM_PACE_DEFAULT * EFFORT_IF.swim.easy };
  const p = pace100Of(t, known) ?? pace100Of({ kind: "easy" }, known)!;
  return (p[0] + p[1]) / 2;
}

/** Seconds a step takes, its own or worked out from its distance. */
export function sportStepS(def: StepDef, refs: StepRefs, sport: TriSport): number {
  const s = stepSecs(def), m = stepMetres(def) ?? 0;
  return s ?? (sport === "bike" ? (m / 1000 / BIKE_KMH_DEFAULT) * 3600 : (m / 100) * estPace100(def.target, refs));
}

interface SportTotals { /** All of it, rests included. */ secs: number; restS: number; /** Metres; on the bike only what was given in distance. */ metres: number; allTime: boolean; allDistance: boolean }
function sportTotals(steps: WorkoutSteps, refs: StepRefs, sport: TriSport): SportTotals {
  const o: SportTotals = { secs: 0, restS: 0, metres: 0, allTime: true, allDistance: true };
  for (const f of flattenSteps(steps)) {
    const s = sportStepS(f.def, refs, sport), m = stepMetres(f.def);
    o.secs += s;
    if (f.def.target?.kind === "rest") { o.restS += s; continue; }
    if (m == null) o.allDistance = false; else o.allTime = false;
    o.metres += m ?? (sport === "swim" ? (s / estPace100(f.def.target, refs)) * 100 : 0);
  }
  return o;
}

export function sportStepTotals(steps: WorkoutSteps, refs: StepRefs, sport: TriSport): StepTotals {
  const o = sportTotals(steps, refs, sport);
  return { km: o.metres / 1000, min: o.secs / 60, allTime: o.allTime, allDistance: o.allDistance };
}

/**
 * The planned amount from the steps. A ride is minutes, unless every step is a distance: then it stays km and its time an estimate.
 * A swim is its metres and the minutes of the whole session, rests at the wall included (`swimSecs` has the time swum).
 */
export function plannedFromSportSteps(steps: WorkoutSteps, refs: StepRefs, sport: TriSport): { distanceKm: number | null; durationMin: number | null } {
  const o = sportTotals(steps, refs, sport);
  if (sport === "bike") return o.allDistance && o.metres ? { distanceKm: Math.round(o.metres / 100) / 10, durationMin: null } : { distanceKm: null, durationMin: Math.round(o.secs / 60) };
  // Metres swum by time are a guess, so they are rounded like one.
  const m = o.allDistance ? o.metres : Math.round(o.metres / 50) * 50;
  return { distanceKm: Math.round(m) / 1000, durationMin: Math.round(o.secs / 60) };
}

/** Seconds of a planned swim that are swum: rest in the pool is not swim time, so load must not count it. */
export function swimSecs(steps: WorkoutSteps, refs: StepRefs): number {
  const o = sportTotals(steps, refs, "swim");
  return Math.round(o.secs - o.restS);
}
