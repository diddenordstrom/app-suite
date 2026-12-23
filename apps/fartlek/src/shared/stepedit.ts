import { KM_PER_MI, fromUserDist, toUserDist, type Units } from "./format";
import { THRESHOLD_SHARE } from "./distances";
import { stepIntensity } from "./load";
import { thresholdSteps } from "./nextweek";
import { sportIntensity, sportStepS } from "./sportsteps";
import { easyPaceOf, flattenSteps, resolveTarget, stridesRepeat, withStrides, type StepDef, type StepItem, type StepRefs, type StepRole, type StepTarget, type WorkoutSteps } from "./steps";
import type { Discipline, Effort, Threshold, TriSport, WorkoutType } from "./types";

/*
 * Edits for the session builder (docs/decisions/fartlek-session-builder.md): the rows the runner
 * clicks together, as plain functions on WorkoutSteps. The builder writes the result back as step
 * text, so the text and the server keep one grammar.
 */

/* ---------- Amounts ---------- */

/** `dist` is the user's distance unit (km or mi). */
export type AmountUnit = "dist" | "m" | "min" | "s";
export interface Amount { value: number; unit: AmountUnit }

const round = (n: number, d = 3) => Math.round(n * 10 ** d) / 10 ** d;

/** How a step's amount is shown in a row: whole minutes as min, the rest as s; under 1 km as m (metric). */
export function amountOf(def: Pick<StepDef, "km" | "min" | "m" | "s">, units: Units): Amount {
  if (def.m != null) return { value: def.m, unit: "m" };
  if (def.s != null) return { value: def.s, unit: "s" };
  if (def.min != null) {
    const sec = Math.round(def.min * 60);
    return sec % 60 === 0 ? { value: sec / 60, unit: "min" } : { value: sec, unit: "s" };
  }
  const km = def.km ?? 0;
  if (units === "metric" && km > 0 && km < 1) return { value: Math.round(km * 1000), unit: "m" };
  return { value: round(toUserDist(km, units), 2), unit: "dist" };
}

export function withAmount<T extends StepDef>(def: T, a: Amount, units: Units, sport: Discipline = "run"): T {
  const next: T = { ...def };
  delete next.km;
  delete next.min;
  delete next.m;
  delete next.s;
  if (sport !== "run" && a.unit === "s") next.s = Math.round(a.value);
  else if (sport === "swim" && a.unit !== "min") next.m = Math.round(a.unit === "m" ? a.value : fromUserDist(a.value, units) * 1000);
  else if (a.unit === "min") next.min = round(a.value);
  else if (a.unit === "s") next.min = round(a.value / 60);
  else if (a.unit === "m") next.km = round(a.value / 1000);
  else next.km = round(fromUserDist(a.value, units));
  return next;
}

/* ---------- Targets ---------- */

export type TargetChoice = "easy" | "jog" | "threshold" | "sub" | "strides" | "z1" | "z2" | "z3" | "z4" | "z5" | "pct" | "pace" | "hr" | "none" | SportOnlyChoice;
/** Targets only a ride or a swim has; a run's builder never offers them. */
export type SportOnlyChoice = "ftp" | "watts" | "css" | "pace100" | "rest";
export const TARGET_CHOICES: TargetChoice[] = ["easy", "jog", "threshold", "sub", "strides", "z1", "z2", "z3", "z4", "z5", "pct", "pace", "hr", "none"];
/** What a ride's and a swim's steps can aim at, and what can stand between their reps. */
export const SPORT_CHOICES: Record<TriSport, TargetChoice[]> = {
  bike: ["easy", "ftp", "watts", "z1", "z2", "z3", "z4", "z5", "hr", "none"],
  swim: ["easy", "css", "pace100", "z1", "z2", "z3", "z4", "z5", "none"],
};
export const SPORT_REST_CHOICES: Record<TriSport, TargetChoice[]> = { bike: ["easy", "rest", "z1", "z2", "ftp", "watts"], swim: ["rest", "easy"] };
/** Choices that need a number beside them, with what the number starts at. */
export const TARGET_VALUE: Partial<Record<TargetChoice, number>> = { pct: 90, pace: 300, hr: 150 };

export function choiceOf(t: StepTarget | null): TargetChoice {
  if (!t) return "none";
  if (t.kind === "zone") return `z${t.zone}` as TargetChoice;
  return t.kind;
}

/** The number a pct/pace/hr target carries (pace in s per km). */
export function targetValue(t: StepTarget | null): number | null {
  if (t?.kind === "pct") return t.pct;
  if (t?.kind === "pace") return t.secPerKm;
  if (t?.kind === "hr") return t.bpm;
  return null;
}

export function targetFor(choice: TargetChoice, value?: number | null): StepTarget | null {
  switch (choice) {
    case "none": return null;
    case "pct": return { kind: "pct", pct: value ?? TARGET_VALUE.pct! };
    case "pace": return { kind: "pace", secPerKm: value ?? TARGET_VALUE.pace! };
    case "hr": return { kind: "hr", bpm: value ?? TARGET_VALUE.hr! };
    case "ftp": return { kind: "ftp", lo: 95, hi: 100 };
    case "watts": return { kind: "watts", lo: 200, hi: 210 };
    case "css": return { kind: "css", lo: value ?? 0, hi: value ?? 0 };
    case "pace100": return { kind: "pace100", sec: value ?? 120 };
    case "z1": case "z2": case "z3": case "z4": case "z5": return { kind: "zone", zone: Number(choice[1]) };
    default: return { kind: choice };
  }
}

/** A new target keeps the step's "judged on" only if it can still be judged that way (resolveTarget falls back anyway). */
export function withTarget<T extends StepDef>(def: T, choice: TargetChoice, value?: number | null): T {
  const next: T = { ...def, target: targetFor(choice, value) };
  if (choice === "strides" || choice === "jog" || choice === "none" || choice === "rest") delete next.judge;
  return next;
}

/** One end of a ride's range moved: the other end follows when they would cross. */
export function withRange<T extends StepDef>(def: T, end: "lo" | "hi", value: number): T {
  const t = def.target;
  if (t?.kind !== "ftp" && t?.kind !== "watts") return def;
  const next = { ...t, [end]: value };
  if (next.lo > next.hi) next[end === "lo" ? "hi" : "lo"] = value;
  return { ...def, target: next };
}

/** A swim's pace per 100 m as typed (m:ss); null when it can't be read. */
export function readPace100(text: string): number | null {
  const m = text.trim().match(/^(\d{1,2}):([0-5]\d)$/), sec = m ? Number(m[1]) * 60 + Number(m[2]) : 0;
  return sec >= 40 && sec <= 400 ? sec : null;
}

/** Pace typed as m:ss in the user's unit → s per km; null when it can't be read. */
export function readPace(text: string, units: Units): number | null {
  const m = text.trim().match(/^(\d{1,2}):([0-5]\d)$/);
  if (!m) return null;
  const perUnit = Number(m[1]) * 60 + Number(m[2]);
  const sec = Math.round(units === "imperial" ? perUnit / KM_PER_MI : perUnit);
  return sec >= 120 && sec <= 900 ? sec : null;
}
export function paceText(secPerKm: number, units: Units): string {
  const s = Math.round(units === "imperial" ? secPerKm * KM_PER_MI : secPerKm);
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
}

/* ---------- Items ---------- */

export type NewItem = "step" | "repeat" | "strides";

export function newItem(kind: NewItem, sport: Discipline = "run"): StepItem {
  if (sport === "bike") return kind === "repeat" ? { kind: "repeat", times: 4, work: { min: 8, target: { kind: "ftp", lo: 95, hi: 100 } }, rest: { min: 4, target: { kind: "easy" } } } : { kind: "step", step: { min: 15, target: { kind: "easy" } } };
  if (sport === "swim") return kind === "repeat" ? { kind: "repeat", times: 8, work: { m: 100, target: { kind: "css", lo: 0, hi: 0 } }, rest: { s: 20, target: { kind: "rest" } } } : { kind: "step", step: { m: 400, target: { kind: "easy" } } };
  if (kind === "strides") return stridesRepeat();
  if (kind === "repeat") return { kind: "repeat", times: 4, work: { min: 3, target: { kind: "threshold" } }, rest: { min: 1, target: { kind: "jog" } } };
  return { kind: "step", step: { km: 2, target: { kind: "easy" } } };
}

const of = (items: StepItem[]): WorkoutSteps | null => (items.length ? { v: 1, items } : null);

/** Steps with one more item: strides at the end, a step before a trailing cool-down… kept simple: at the end. */
export function addItem(s: WorkoutSteps | null, kind: NewItem, sport: Discipline = "run"): WorkoutSteps {
  return { v: 1, items: [...(s?.items ?? []), newItem(kind, sport)] };
}
export function setItem(s: WorkoutSteps, i: number, item: StepItem): WorkoutSteps {
  return { v: 1, items: s.items.map((x, k) => (k === i ? item : x)) };
}
export function removeItem(s: WorkoutSteps, i: number): WorkoutSteps | null {
  return of(s.items.filter((_, k) => k !== i));
}
export function moveItem(s: WorkoutSteps, i: number, dir: -1 | 1): WorkoutSteps {
  const j = i + dir;
  if (j < 0 || j >= s.items.length) return s;
  const items = [...s.items];
  [items[i], items[j]] = [items[j], items[i]];
  return { v: 1, items };
}
export function duplicateItem(s: WorkoutSteps, i: number): WorkoutSteps {
  const items = [...s.items];
  items.splice(i + 1, 0, structuredClone(items[i]));
  return { v: 1, items };
}

/* ---------- Templates ---------- */

export type TemplateId = "threshold" | "strides" | "progressive" | "longMp";
export interface Template { id: TemplateId; type: WorkoutType; steps: WorkoutSteps }

/** Marathon pace as a share of threshold speed in the long-run template (`mpFromThreshold`); the runner changes it to their own. */
export const MP_PCT = Math.round(THRESHOLD_SHARE.marathon * 100);

export const TEMPLATES: Template[] = [
  { id: "threshold", type: "threshold", steps: thresholdSteps(3, 8) },
  { id: "strides", type: "easy", steps: withStrides({ km: 8 }) },
  { id: "progressive", type: "threshold", steps: { v: 1, items: [
    { kind: "step", step: { km: 3, target: { kind: "easy" } } },
    { kind: "step", step: { km: 3, target: { kind: "zone", zone: 3 } } },
    { kind: "step", step: { km: 3, target: { kind: "threshold" } } },
    { kind: "step", step: { km: 1, target: { kind: "easy" } } },
  ] } },
  { id: "longMp", type: "long", steps: { v: 1, items: [
    { kind: "step", step: { km: 6, target: { kind: "easy" } } },
    { kind: "repeat", times: 3, work: { km: 3, target: { kind: "pct", pct: MP_PCT } }, rest: { km: 1, target: { kind: "easy" } } },
    { kind: "step", step: { km: 2, target: { kind: "easy" } } },
  ] } },
];

export type SportTemplateId = "bikeEasy" | "bikeLong" | "bikeThreshold" | "bikeIntervals" | "swimEasy" | "swimLong" | "swimThreshold" | "swimIntervals";
export interface SportTemplate { id: SportTemplateId; effort: Effort; steps: WorkoutSteps }
const easy = (d: Pick<StepDef, "min" | "m">): StepItem => ({ kind: "step", step: { ...d, target: { kind: "easy" } } });
const set = (times: number, work: StepDef, rest: StepDef): StepItem => ({ kind: "repeat", times, work, rest });
const wall = (s: number): StepDef => ({ s, target: { kind: "rest" } });
const css = (off: number): StepTarget => ({ kind: "css", lo: off, hi: off });
const spin = (min: number): StepDef => ({ min, target: { kind: "easy" } });

/** One ordinary session per effort, to start from. */
export const SPORT_TEMPLATES: Record<TriSport, SportTemplate[]> = {
  bike: [
    { id: "bikeEasy", effort: "easy", steps: { v: 1, items: [easy({ min: 60 })] } },
    { id: "bikeLong", effort: "long", steps: { v: 1, items: [easy({ min: 60 }), { kind: "step", step: { min: 60, target: { kind: "zone", zone: 3 } } }, easy({ min: 30 })] } },
    { id: "bikeThreshold", effort: "threshold", steps: { v: 1, items: [easy({ min: 15 }), set(3, { min: 12, target: { kind: "ftp", lo: 95, hi: 100 } }, spin(5)), easy({ min: 14 })] } },
    { id: "bikeIntervals", effort: "intervals", steps: { v: 1, items: [easy({ min: 15 }), set(5, { min: 3, target: { kind: "ftp", lo: 110, hi: 115 } }, spin(3)), easy({ min: 15 })] } },
  ],
  swim: [
    { id: "swimEasy", effort: "easy", steps: { v: 1, items: [easy({ m: 400 }), set(4, { m: 200, target: { kind: "easy" } }, wall(20)), easy({ m: 200 })] } },
    { id: "swimLong", effort: "long", steps: { v: 1, items: [easy({ m: 400 }), set(4, { m: 500, target: css(6) }, wall(30)), easy({ m: 200 })] } },
    { id: "swimThreshold", effort: "threshold", steps: { v: 1, items: [easy({ m: 400 }), set(8, { m: 100, target: css(0) }, wall(20)), easy({ m: 200 })] } },
    { id: "swimIntervals", effort: "intervals", steps: { v: 1, items: [easy({ m: 400 }), set(10, { m: 50, target: css(-4) }, wall(30)), easy({ m: 200 })] } },
  ],
};

/* ---------- Profile and totals ---------- */

export interface Segment { min: number; intensity: number; role: StepRole; target: StepTarget | null }

/** Rough minutes for a step: its time, or its distance at its target pace (easy pace without one). */
function minutesOf(def: StepDef, refs: StepRefs): number {
  if (def.min != null) return def.min;
  const r = resolveTarget(def, refs);
  const easy = easyPaceOf(refs);
  const pace = r.pace ? (r.pace[0] + r.pace[1]) / 2 : def.target?.kind === "jog" ? easy + 20 : easy;
  return ((def.km ?? 0) * pace) / 60;
}

export const refsThreshold = (refs: StepRefs): Threshold | null =>
  refs.thresholdPace || refs.thresholdHr ? { id: 0, effectiveDate: "", paceSecPerKm: refs.thresholdPace, hr: refs.thresholdHr } : null;

/** The session's shape for the profile bar: every step in order, width by time, height by intensity. */
export function profile(s: WorkoutSteps, refs: StepRefs): Segment[] {
  const sport = refs.sport;
  if (sport === "bike" || sport === "swim") return flattenSteps(s).map((f) => ({ min: sportStepS(f.def, refs, sport) / 60, intensity: sportIntensity(f.def.target, refs, sport), role: f.role, target: f.def.target }));
  const t = refsThreshold(refs);
  return flattenSteps(s).map((f) => ({ min: minutesOf(f.def, refs), intensity: stepIntensity(f.def.target, t), role: f.role, target: f.def.target }));
}

/** Minutes at threshold or harder, strides left out (they are seconds, not a session). */
export function qualityMin(segments: Segment[]): number {
  return segments.filter((x) => x.intensity >= 0.95 && x.target?.kind !== "strides").reduce((a, x) => a + x.min, 0);
}

/** The colour band of an intensity, for the profile and the row badges. */
export type Band = "jog" | "easy" | "steady" | "hard" | "fast";
/** Where the bands change on the bike and in the water: their zone bounds, as running's sit near its own. */
const SPORT_BANDS: Record<TriSport, [number, number, number, number]> = { bike: [0.55, 0.75, 0.9, 1.05], swim: [0.87, 0.94, 0.98, 1.02] };
export function bandOf(intensity: number, target: StepTarget | null, sport: Discipline = "run"): Band {
  if (sport !== "run") {
    const i = SPORT_BANDS[sport].findIndex((b) => intensity <= b);
    return (["jog", "easy", "steady", "hard", "fast"] as const)[i < 0 ? 4 : i];
  }
  if (target?.kind === "strides") return "fast";
  if (target?.kind === "jog" || intensity < 0.7) return "jog";
  if (intensity < 0.8) return "easy";
  if (intensity < 0.93) return "steady";
  return intensity <= 1.02 ? "hard" : "fast";
}
