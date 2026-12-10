import { addDays, daysBetween, type ISODate } from "./dates";
import { exercise, EXERCISES, schemeFor, TEMPLATE_IDS, GYM_TEMPLATES, type OwnExercise, type Pattern, type Scheme, type TemplateId } from "./gym";
import { KEY_TYPES, type Msg, type Race, type Workout } from "./types";
import { r2 } from "./num";
import { TAPER } from "./tuning";

/*
 * The gym module's logic (docs/decisions/fartlek-gym-module.md): what to put in each set from last time,
 * which template suits the day in the run week, and what beat last time. Pure, so the client and the
 * server share it.
 */

/** Warm-up and cool-down sets (and drop sets, from imports) are logged but never count as last time, volume or progress. */
export const SET_KINDS = ["work", "warmup", "cooldown", "drop"] as const;
export type SetKind = (typeof SET_KINDS)[number];

export interface GymSet { kind: SetKind; kg: number | null; reps: number | null; seconds: number | null }
export type SetAmount = Omit<GymSet, "kind">;
/** `note` is the runner's comment on the exercise ("left leg first"); it comes back next time. */
export interface GymEntry { exercise: string; slot: Pattern | null; note?: string | null; sets: GymSet[] }

/** A joint check-in before a session; not asked in the first version, kept so stored sessions can carry it. */
export const JOINT_FEELS = ["none", "some", "pain"] as const;
export type JointFeel = (typeof JOINT_FEELS)[number];

export interface GymSessionInput {
  /** Made on the phone when the session starts, so a resend after a lost connection saves it once. */
  clientId: string;
  date: ISODate;
  startedAt: number | null;
  finishedAt: number | null;
  template: TemplateId | null;
  feel: JointFeel | null;
  workoutId: number | null;
  entries: GymEntry[];
  /** The session as it stood when finished, skipped exercises included; the next session on the template starts from it. */
  layout?: LayoutEntry[] | null;
  /** The runner's own routine it was started from; finishing it makes the layout the routine's. */
  routineId?: number | null;
}

/** What a routine of the runner's own trains: legs ones are flagged the day before a key session. */
export const ROUTINE_TAGS = ["legs", "upper", "full", "other"] as const;
export type RoutineTag = (typeof ROUTINE_TAGS)[number];
export interface GymRoutine { id: number; name: string; tag: RoutineTag; entries: LayoutEntry[]; updatedAt: number }
/** Whether a routine loads the legs, so it is a bad idea the day before a key session. */
export const legsTag = (tag: RoutineTag) => tag === "legs" || tag === "full";

/**
 * One exercise of a session's layout: what it was, in which slot, and how many sets of which range were
 * planned. An exercise in the layout but with nothing ticked was skipped and comes back next time; one
 * removed (or with every set removed) is not in it and stays gone.
 */
export interface LayoutEntry {
  exercise: string; slot: Pattern | null; scheme: Scheme;
  /** Warm-up sets before the work sets and cool-down sets after them, as planned (layouts from before these have none). */
  warmup?: SetAmount[]; cooldown?: SetAmount[];
}

/** The latest finished layout of a template, for the session page. */
export interface TemplateLayout { date: ISODate; entries: LayoutEntry[] }

/** The work sets of the latest session with an exercise. */
export interface LastTime { date: ISODate; sets: GymSet[]; note?: string }

export const workSets = (sets: GymSet[]) => sets.filter((x) => x.kind === "work");

/** One stored set, as the server reads it, for `latestByExercise`. */
export interface SetRow { sessionId: number; date: ISODate; startedAt: number | null; exercise: string; kind: string; kg: number | null; reps: number | null; seconds: number | null; note?: string | null }

/** For each exercise, the work sets of the latest session that had any. Rows in set order. */
export function latestByExercise(rows: SetRow[]): Record<string, LastTime> {
  const best = new Map<string, { date: ISODate; at: number; sessionId: number }>();
  for (const r of rows) {
    if (r.kind !== "work") continue;
    const at = r.startedAt ?? 0;
    const b = best.get(r.exercise);
    if (!b || r.date > b.date || (r.date === b.date && (at > b.at || (at === b.at && r.sessionId > b.sessionId)))) best.set(r.exercise, { date: r.date, at, sessionId: r.sessionId });
  }
  const out: Record<string, LastTime> = {};
  for (const r of rows) {
    const b = best.get(r.exercise);
    if (!b || r.sessionId !== b.sessionId) continue;
    const l = (out[r.exercise] ??= { date: b.date, sets: [] });
    // The note sits on the entry's first set, which may be a warm-up.
    if (r.note) l.note = r.note;
    if (r.kind === "work") l.sets.push({ kind: "work", kg: r.kg, reps: r.reps, seconds: r.seconds });
  }
  return out;
}

export type Change = "up" | "same" | "new";
export interface Suggestion { sets: GymSet[]; change: Change }


/**
 * Double progression: when every work set last time reached the top of the range, go up one step
 * (back to the bottom of the range); otherwise repeat last time's numbers. Body-weight exercises without
 * added weight go up a rep, held exercises five seconds. Nothing last time: the bottom of the range and no weight.
 */
export function suggestSets(id: string, scheme: Scheme = schemeFor(id), last: LastTime | null | undefined = null): Suggestion {
  const e = exercise(id);
  const work = last ? workSets(last.sets) : [];
  const n = scheme.sets;
  const make = (f: (i: number) => Omit<GymSet, "kind">): GymSet[] => Array.from({ length: n }, (_, i) => ({ kind: "work", ...f(i) }));
  if (!work.length) return { change: "new", sets: make(() => ({ kg: null, reps: e.load === "time" ? null : scheme.low, seconds: e.load === "time" ? scheme.low : null })) };
  const at = (i: number) => work[Math.min(i, work.length - 1)];
  if (e.load === "time") {
    const top = work.length >= n && work.every((x) => (x.seconds ?? 0) >= scheme.high);
    const most = Math.max(...work.map((x) => x.seconds ?? 0));
    return top ? { change: "up", sets: make(() => ({ kg: null, reps: null, seconds: most + 5 })) } : { change: "same", sets: make((i) => ({ kg: null, reps: null, seconds: at(i).seconds ?? scheme.low })) };
  }
  const topKg = Math.max(...work.map((x) => x.kg ?? 0));
  const kg = topKg > 0 ? topKg : null;
  const allTop = work.length >= n && work.every((x) => (x.reps ?? 0) >= scheme.high);
  if (allTop) {
    if (kg == null || e.load === "bw" && e.step === 0) return { change: "up", sets: make((i) => ({ kg, reps: (at(i).reps ?? scheme.low) + 1, seconds: null })) };
    return { change: "up", sets: make(() => ({ kg: r2(kg + e.step), reps: scheme.low, seconds: null })) };
  }
  return { change: "same", sets: make((i) => ({ kg, reps: at(i).kg === topKg || kg == null ? at(i).reps ?? scheme.low : scheme.low, seconds: null })) };
}

export interface TemplateChoice { id: TemplateId; why: Msg }

/** A race close enough that the gym spares the legs for it. */
export interface TaperRace { name: string; date: ISODate; priority: "A" | "B" }

/** How many days before a race the legs are spared: the taper before an A race, the last week before a B race. C races change nothing. */
export const TAPER_DAYS = { A: TAPER.weeks * 7, B: 7 } as const;

/** The nearest A or B race whose taper window (`TAPER_DAYS`, race day included) holds `date`, if any. */
export function taperRace(date: ISODate, races: Pick<Race, "name" | "date" | "priority">[]): TaperRace | null {
  const near = races
    .filter((r): r is Pick<Race, "name" | "date"> & { priority: "A" | "B" } => (r.priority === "A" || r.priority === "B") && r.date >= date && daysBetween(date, r.date) <= TAPER_DAYS[r.priority])
    .sort((a, b) => a.date.localeCompare(b.date))[0];
  return near ? { name: near.name, date: near.date, priority: near.priority } : null;
}

/**
 * Which template suits `date` in the run week (C, the gentle one, is only chosen by hand): upper body in the
 * taper before a race (`taper`, from `taperRace`), so the legs are saved for it, whatever else holds; full body when the
 * week has one planned gym session (`perWeek`) and none is done yet (`doneThisWeek`, days with a session before
 * `date`), so the legs get their turn every week; upper body the day before a key session (threshold, intervals,
 * long run, race), so the legs are fresh for it; otherwise A and B take turns, with legs first, and full body
 * counts as legs, so an extra session after the week's full body is upper body.
 */
export function chooseTemplate(date: ISODate, workouts: Workout[], lastTemplate: TemplateId | null, perWeek = 0, doneThisWeek = 0, taper: TaperRace | null = null): TemplateChoice {
  if (taper) return { id: "B", why: taper.name.trim() ? { key: "gym.why.taper", params: { race: taper.name.trim() } } : { key: "gym.why.taperGeneric" } };
  if (perWeek === 1 && doneThisWeek === 0) return { id: "F", why: { key: "gym.why.oncePerWeek" } };
  const ahead = workouts.filter((w) => w.status === "planned" && KEY_TYPES.includes(w.type) && w.date > date && w.date <= addDays(date, 7)).sort((a, b) => a.date.localeCompare(b.date));
  const next = ahead[0];
  if (next && daysBetween(date, next.date) === 1) return { id: "B", why: { key: "gym.why.keyTomorrow", params: { type: next.type } } };
  if (lastTemplate === "A") return { id: "B", why: { key: "gym.why.alternate" } };
  if (lastTemplate === "F") return { id: "B", why: { key: "gym.why.afterFull" } };
  if (next) return { id: "A", why: { key: "gym.why.legsBefore", params: { type: next.type, days: daysBetween(date, next.date) } } };
  return { id: "A", why: { key: "gym.why.legs" } };
}

/**
 * What a runner's gym week should not miss (docs/decisions/fartlek-gym-module.md, "Gaps"), most important first:
 * calves, hip abductors, hamstrings, single-leg knee work, core and shins. Upper body is not tracked.
 */
export const GAP_PATTERNS: readonly Pattern[] = ["calf", "hip_abd", "hamstring", "knee_single", "core", "shin"];
/** The gap patterns that don't load the legs, so they are still offered the day before a key session or in a taper. */
const GAP_LEG_FREE: readonly Pattern[] = ["core"];
/** A missed pattern and the exercise offered for it. */
export interface GymGap { pattern: Pattern; exercise: string }
/** One work set, as `gymGaps` reads it. */
export interface WorkSetRef { date: ISODate; exercise: string; slot: Pattern | null }

/** The exercise a template offers first for a pattern, else the first in the catalogue. */
function defaultExercise(p: Pattern): string | null {
  for (const id of ["A", "F", "B", "C"] as const) {
    const slot = GYM_TEMPLATES[id].slots.find((x) => x.pattern === p);
    if (slot) return slot.choices[0];
  }
  return EXERCISES.find((e) => e.pattern === p)?.id ?? null;
}

/**
 * The gap patterns with no work set in the rolling 7 days up to `date` and not in the session about to start
 * (`covered`), at most `max`, each with the exercise last used for it (else the template's first choice), so
 * "last time" works. With `legsOk` false (the day before a key session, or a taper) only core is offered.
 */
export function gymGaps(date: ISODate, sets: WorkSetRef[], covered: Pattern[], legsOk: boolean, patternOf: (id: string) => Pattern | null, max = 2): GymGap[] {
  const from = addDays(date, -6);
  const of = (r: WorkSetRef) => r.slot ?? patternOf(r.exercise);
  const trained = new Set(sets.filter((r) => r.date >= from && r.date <= date).map(of));
  const out: GymGap[] = [];
  for (const p of GAP_PATTERNS) {
    if (out.length >= max) break;
    if (trained.has(p) || covered.includes(p) || (!legsOk && !GAP_LEG_FREE.includes(p))) continue;
    const latest = sets.filter((r) => of(r) === p).reduce<WorkSetRef | null>((m, r) => (!m || r.date > m.date ? r : m), null);
    const id = latest?.exercise ?? defaultExercise(p);
    if (id) out.push({ pattern: p, exercise: id });
  }
  return out;
}

/** The first choice of each slot in a template, with its scheme. */
export function templateEntries(id: TemplateId): { exercise: string; slot: Pattern; scheme: Scheme }[] {
  return GYM_TEMPLATES[id].slots.map((s) => ({ exercise: s.choices[0], slot: s.pattern, scheme: s.scheme }));
}

/**
 * Where a session on a template starts: the runner's own version (the layout of the last finished session on
 * it) when there is one, else the template as suggested. `own` says which, for "Your A" and the reset button.
 */
export function startEntries(id: TemplateId, layouts: Partial<Record<TemplateId, TemplateLayout>> | undefined, fresh = false): { own: TemplateLayout | null; entries: LayoutEntry[] } {
  const own = fresh ? null : layouts?.[id] ?? null;
  return own?.entries.length ? { own, entries: own.entries } : { own: null, entries: templateEntries(id) };
}

/** A set's weight times reps, the usual measure of volume; held and body-weight sets count nothing. */
const volumeOf = (x: GymSet) => (x.kg ?? 0) * (x.reps ?? 0);
export function volume(entries: GymEntry[]): number {
  return entries.reduce((sum, e) => sum + workSets(e.sets).reduce((a, x) => a + volumeOf(x), 0), 0);
}
export const workSetCount = (entries: GymEntry[]) => entries.reduce((n, e) => n + workSets(e.sets).length, 0);

/** The best work set: heaviest, then most reps (or longest hold). */
export function bestSet(sets: GymSet[]): GymSet | null {
  return workSets(sets).reduce<GymSet | null>((b, x) => {
    if (!b) return x;
    const kx = x.kg ?? 0, kb = b.kg ?? 0;
    if (kx !== kb) return kx > kb ? x : b;
    return (x.reps ?? x.seconds ?? 0) > (b.reps ?? b.seconds ?? 0) ? x : b;
  }, null);
}

export interface Improvement { exercise: string; best: GymSet; kg: number; reps: number; seconds: number }

/** Exercises whose best set beat last time's: more weight, or the same weight for more reps or a longer hold. */
export function improvements(entries: GymEntry[], last: Record<string, LastTime>): Improvement[] {
  return entries.flatMap((e) => {
    const now = bestSet(e.sets);
    const prev = last[e.exercise] ? bestSet(last[e.exercise].sets) : null;
    if (!now || !prev) return [];
    const kg = r2((now.kg ?? 0) - (prev.kg ?? 0));
    const reps = (now.reps ?? 0) - (prev.reps ?? 0);
    const seconds = (now.seconds ?? 0) - (prev.seconds ?? 0);
    const better = kg > 0 || (kg === 0 && (reps > 0 || seconds > 0));
    return better ? [{ exercise: e.exercise, best: now, kg, reps: kg > 0 ? 0 : reps, seconds: kg > 0 ? 0 : seconds }] : [];
  });
}

const okNum = (v: unknown, max: number) => v == null || (typeof v === "number" && Number.isFinite(v) && v >= 0 && v <= max);

/** Checks a layout (a session's or a routine's); returns what is wrong. */
export function checkLayout(layout: unknown): string[] {
  const okInt = (v: unknown, max: number) => Number.isInteger(v) && (v as number) >= 0 && (v as number) <= max;
  if (!Array.isArray(layout) || layout.length > 40) return ["layout must be a list of at most 40"];
  const errs: string[] = [];
  layout.forEach((e, i) => {
    const en = e as Record<string, unknown>, sc = en?.scheme as Record<string, unknown> | undefined;
    if (typeof en?.exercise !== "string" || !en.exercise.trim() || en.exercise.length > 80 || (en.slot != null && typeof en.slot !== "string")
      || !sc || !okInt(sc.sets, 30) || !okInt(sc.low, 36000) || !okInt(sc.high, 36000)
      || [en.warmup, en.cooldown].some((xs) => xs != null && (!Array.isArray(xs) || xs.length > 10 || (xs as Record<string, unknown>[]).some((st) => !okNum(st?.kg, 1000) || !okNum(st?.reps, 1000) || !okNum(st?.seconds, 36000))))) errs.push(`layout ${i + 1} is invalid`);
  });
  return errs;
}

/** Checks a routine sent by the client (name, tag and, when given, its layout). */
export function checkRoutine(x: unknown, needLayout: boolean): string[] {
  const o = x as Record<string, unknown> | null;
  if (!o || typeof o !== "object") return ["routine must be an object"];
  const errs: string[] = [];
  if (o.name !== undefined || needLayout) if (typeof o.name !== "string" || !o.name.trim() || o.name.length > 60) errs.push("name is required (at most 60 characters)");
  if (o.tag !== undefined && !ROUTINE_TAGS.includes(o.tag as RoutineTag)) errs.push("tag must be legs, upper, full or other");
  if (o.entries !== undefined || needLayout) errs.push(...checkLayout(o.entries));
  return errs;
}

/** Checks a session sent by the client; returns what is wrong (empty when fine). */
export function checkSession(s: unknown): string[] {
  const errs: string[] = [];
  if (!s || typeof s !== "object") return ["session must be an object"];
  const x = s as Record<string, unknown>;
  if (typeof x.clientId !== "string" || !/^[A-Za-z0-9:_-]{6,80}$/.test(x.clientId)) errs.push("clientId is required");
  if (typeof x.date !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(x.date)) errs.push("date must be YYYY-MM-DD");
  if (x.template != null && !TEMPLATE_IDS.includes(x.template as TemplateId)) errs.push("template must be A, B, C or F");
  if (x.feel != null && !JOINT_FEELS.includes(x.feel as JointFeel)) errs.push("feel must be none, some or pain");
  for (const k of ["startedAt", "finishedAt", "workoutId", "routineId"] as const) if (x[k] != null && (typeof x[k] !== "number" || !Number.isFinite(x[k]))) errs.push(`${k} must be a number`);
  if (!Array.isArray(x.entries) || x.entries.length > 40) return [...errs, "entries must be a list of at most 40"];
  if (x.layout != null) errs.push(...checkLayout(x.layout));
  x.entries.forEach((e, i) => {
    const en = e as Record<string, unknown>;
    if (typeof en?.exercise !== "string" || !en.exercise.trim() || en.exercise.length > 80) errs.push(`entry ${i + 1}: exercise is required`);
    if (en?.note != null && (typeof en.note !== "string" || en.note.length > 300)) errs.push(`entry ${i + 1}: note must be text of at most 300 characters`);
    if (!Array.isArray(en?.sets) || en.sets.length > 30) { errs.push(`entry ${i + 1}: sets must be a list of at most 30`); return; }
    (en.sets as Record<string, unknown>[]).forEach((st, j) => {
      if (!SET_KINDS.includes(st?.kind as SetKind) || !okNum(st.kg, 1000) || !okNum(st.reps, 1000) || !okNum(st.seconds, 36000)) errs.push(`entry ${i + 1}, set ${j + 1} is invalid`);
    });
  });
  return errs;
}

/** What the server hands the gym page for a day (GET /api/gym). */
export interface GymDay {
  date: ISODate;
  /** A planned gym session on that day, to start from. */
  planned: Workout | null;
  suggested: TemplateChoice;
  last: Record<string, LastTime>;
  /** The runner's own version of each template: the layout of the last finished session on it. */
  layouts: Partial<Record<TemplateId, TemplateLayout>>;
  /** Sessions already logged that day. */
  logged: GymSummary[];
  /** Gym sessions done and planned in the last four weeks, for "7 of 8". */
  recent: { done: number; planned: number };
  /** The runner's own routines, newest first. */
  routines: GymRoutine[];
  /** How the runner described their own exercises. */
  own: OwnExercise[];
  /** The key session tomorrow, if any: a routine for the legs is flagged then. */
  keyTomorrow: Workout["type"] | null;
  /** The race whose taper the day is in, if any: upper body is suggested and a routine for the legs is flagged. */
  taper: TaperRace | null;
  /** Garmin gym activities that day with no session logged in Fartlek (shared/gymlink.ts): done, but what was trained is unknown. */
  garmin: { id: string; name: string; durationS: number }[];
  /** Patterns missed in the last 7 days that the suggested session doesn't cover, offered as extras. */
  gaps: GymGap[];
}

export interface GymSummary {
  id: number; date: ISODate; template: TemplateId | null; name: string | null; source: string; exercises: string[]; sets: number; volume: number;
  /** The Garmin gym activity that is the same session (shared/gymlink.ts); not filled for the sessions of a day. */
  activityId?: string | null;
  /** The runner's own routine it was started from, and its name. */
  routineId?: number | null; routineName?: string | null;
}
export interface GymSessionFull extends GymSummary { feel: JointFeel | null; startedAt: number | null; finishedAt: number | null; entries: GymEntry[]; layout: LayoutEntry[] | null }

const amount = (x: GymSet): SetAmount => ({ kg: x.kg, reps: x.reps, seconds: x.seconds });

/**
 * "Run again" from the history: the session's exercises in order, the number of work sets each had, and its
 * warm-up and cool-down sets as they were. The layout is used when the session has one, so skipped
 * exercises and the rep ranges come back too; an imported session is rebuilt from its sets.
 */
export function repeatEntries(s: Pick<GymSessionFull, "entries" | "layout">): LayoutEntry[] {
  const extras = (exercise: string) => {
    const sets = s.entries.find((e) => e.exercise === exercise)?.sets ?? [];
    return { warmup: sets.filter((x) => x.kind === "warmup").map(amount), cooldown: sets.filter((x) => x.kind === "cooldown").map(amount) };
  };
  if (s.layout?.length) return s.layout.map((e) => (e.warmup || e.cooldown ? e : { ...e, ...extras(e.exercise) }));
  return s.entries.flatMap((e) => {
    const n = workSets(e.sets).length;
    const own = schemeFor(e.exercise);
    const x = extras(e.exercise);
    return n ? [{ exercise: e.exercise, slot: e.slot, scheme: { ...own, sets: n }, ...x }] : [];
  });
}
