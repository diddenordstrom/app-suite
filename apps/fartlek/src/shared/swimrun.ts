import { KM_PER_MI, type Units } from "./format";
import type { Course, CourseLeg, CoursePart, CourseSport, Msg, Segment } from "./types";

/*
 * Swimrun (docs/decisions/fartlek-swimrun.md): a run and a swim in turns, as many times as the course has them. Here are the
 * legs as typed and their sums; what they are worth in load is in shared/load.ts, each leg by its own sport's formula.
 */

export const COURSE_LIMITS = { times: 50, legs: 200, m: 200_000, name: 40 } as const;
/** More stretches than this is a file that can't be trusted: it is then counted as one whole. */
export const MAX_SEGMENTS = 500;

/** The legs in the order they are done, laps written out. */
export const courseLegs = (c: Course): CourseLeg[] => c.parts.flatMap((p) => Array.from({ length: p.times }, () => p.legs).flat());

export function courseTotals(c: Course | null | undefined): { runM: number; swimM: number; legs: number } {
  const t = { runM: 0, swimM: 0, legs: 0 };
  for (const p of c?.parts ?? []) {
    for (const l of p.legs) t[l.sport === "run" ? "runM" : "swimM"] += l.m * p.times;
    t.legs += p.legs.length * p.times;
  }
  return t;
}

/** Only the totals of a course: no order, so the legs are two sums. Null when both are nothing. */
export function totalsCourse(runM: number, swimM: number): Course | null {
  const legs: CourseLeg[] = [];
  if (runM > 0) legs.push({ sport: "run", m: Math.round(runM) });
  if (swimM > 0) legs.push({ sport: "swim", m: Math.round(swimM) });
  return legs.length ? { v: 1, parts: [{ times: 1, legs }], totals: true } : null;
}

const WORDS: Record<CourseSport, { sv: string; en: string; read: string[] }> = {
  run: { sv: "löpning", en: "run", read: ["löpning", "löp", "lop", "lopning", "spring", "run", "running"] },
  swim: { sv: "sim", en: "swim", read: ["sim", "simning", "swim", "swimming"] },
};
const sportOfWord = (w: string): CourseSport | null => (Object.keys(WORDS) as CourseSport[]).find((s) => WORDS[s].read.includes(w)) ?? null;

/**
 * The legs as text. `5 x (2 km löpning + 400 m sim)`, `5 varv: 2 km run + 400 m swim`, `800 m löpning, 3x(400 m sim + 1,5 km löpning)`.
 * Commas and lines part what is done in turn; a lap count takes everything up to the next one. Words after a leg are its name.
 */
export function parseCourse(text: string, units: Units = "metric"): { course: Course | null; errors: Msg[] } {
  const errors: Msg[] = [], parts: CoursePart[] = [];
  let count = 0;
  // A comma between two digits is a decimal one.
  for (const raw of text.split(/;|\n|(?<!\d),|,(?!\d)/).map((x) => x.trim()).filter(Boolean)) {
    const lap = raw.match(/^(\d+)\s*(?:(?:x|×|\*)\s*|(?:varv|laps?|rounds?)\b\s*:?\s*)(.*)$/i);
    const times = lap ? Number(lap[1]) : 1;
    const inner = (lap ? lap[2] : raw).trim().replace(/^\((.*)\)$/, "$1");
    const legs: CourseLeg[] = [];
    for (const piece of inner.split("+").map((x) => x.trim()).filter(Boolean)) {
      const m = piece.match(/^(\d+(?:[.,]\d+)?)\s*(km|mi|m)?\s+([a-zåäö]+)\s*(.*)$/i) ?? piece.match(/^(\d+(?:[.,]\d+)?)(km|mi|m)\s*([a-zåäö]+)\s*(.*)$/i);
      const sport = m && sportOfWord(m[3].toLowerCase());
      if (!m || !sport) { errors.push({ key: "swimrun.err.leg", params: { text: piece } }); continue; }
      const n = Number(m[1].replace(",", ".")), unit = (m[2] ?? (sport === "run" ? (units === "imperial" ? "mi" : "km") : "m")).toLowerCase();
      const metres = Math.round(n * (unit === "km" ? 1000 : unit === "mi" ? KM_PER_MI * 1000 : 1));
      if (!(metres >= 1 && metres <= COURSE_LIMITS.m)) { errors.push({ key: "swimrun.err.amount", params: { text: piece } }); continue; }
      const name = m[4].trim().slice(0, COURSE_LIMITS.name);
      legs.push({ sport, m: metres, ...(name ? { name } : {}) });
    }
    if (!(times >= 1 && times <= COURSE_LIMITS.times)) { errors.push({ key: "swimrun.err.times", params: { max: COURSE_LIMITS.times } }); continue; }
    if (!legs.length) continue;
    count += times * legs.length;
    parts.push({ times, legs });
  }
  if (count > COURSE_LIMITS.legs) errors.push({ key: "swimrun.err.tooMany", params: { max: COURSE_LIMITS.legs } });
  return errors.length || !parts.length ? { course: null, errors } : { course: { v: 1, parts }, errors };
}

/** A course posted as JSON, as stored; null when it isn't one. */
export function readCourse(input: unknown): Course | null {
  const c = input as Partial<Course> | null;
  if (!c || typeof c !== "object" || !Array.isArray(c.parts) || !c.parts.length) return null;
  let count = 0;
  const parts: CoursePart[] = [];
  for (const p of c.parts as Partial<CoursePart>[]) {
    if (!p || !Number.isInteger(p.times) || p.times! < 1 || p.times! > COURSE_LIMITS.times || !Array.isArray(p.legs) || !p.legs.length) return null;
    count += p.times! * p.legs.length;
    if (count > COURSE_LIMITS.legs) return null;
    const legs: CourseLeg[] = [];
    for (const l of p.legs as Partial<CourseLeg>[]) {
      if (!l || (l.sport !== "run" && l.sport !== "swim") || !Number.isFinite(l.m) || Math.round(l.m!) < 1 || l.m! > COURSE_LIMITS.m) return null;
      const name = typeof l.name === "string" ? l.name.trim().slice(0, COURSE_LIMITS.name) : "";
      legs.push({ sport: l.sport, m: Math.round(l.m!), ...(name ? { name } : {}) });
    }
    parts.push({ times: p.times!, legs });
  }
  return { v: 1, parts, ...(c.totals ? { totals: true as const } : {}) };
}

/** A leg's distance as written: the run in km from a kilometre on, the water always in metres. */
export function legDistance(l: Pick<CourseLeg, "sport" | "m">, units: Units, locale: string): string {
  const num = (x: number) => x.toLocaleString(locale, { maximumFractionDigits: 2, useGrouping: false });
  if (l.sport === "run" && units === "imperial") return `${num(l.m / 1000 / KM_PER_MI)} mi`;
  return l.sport === "run" && l.m >= 1000 ? `${num(l.m / 1000)} km` : `${num(l.m)} m`;
}

/** The course as text that reads back to the same legs. */
export function courseText(c: Course, units: Units, lang: "sv" | "en"): string {
  const locale = lang === "sv" ? "sv-SE" : "en-GB";
  const leg = (l: CourseLeg) => `${legDistance(l, units, locale)} ${WORDS[l.sport][lang]}${l.name ? ` ${l.name}` : ""}`;
  return c.parts.map((p) => (p.times > 1 ? `${p.times} x (${p.legs.map(leg).join(" + ")})` : p.legs.map(leg).join(" + "))).join(", ");
}

export interface SegmentSums { runS: number; swimS: number; transitionS: number; runM: number; swimM: number }
/** A done swimrun's time and metres per sport. `wholeS` is the activity's own time: what no leg has is the change overs'. */
export function segmentSums(segments: readonly Segment[], wholeS = 0): SegmentSums {
  const t: SegmentSums = { runS: 0, swimS: 0, transitionS: 0, runM: 0, swimM: 0 };
  for (const s of segments) {
    if (s.sport === "transition") { t.transitionS += s.durationS; continue; }
    t[`${s.sport}S`] += s.durationS;
    t[`${s.sport}M`] += s.distanceM;
  }
  t.transitionS = Math.max(t.transitionS, wholeS - t.runS - t.swimS);
  return t;
}
