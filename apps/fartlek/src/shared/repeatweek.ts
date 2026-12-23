import { addDays, type ISODate } from "./dates";
import { KM_PER_MI, type Units } from "./format";
import { effortOf, isSwimrun, workoutDiscipline } from "./sports";
import type { SportWeek } from "./sportweek";
import { isHardTarget, plannedFromSteps, stepTotals, type StepDef, type StepItem, type StepRefs, type WorkoutSteps } from "./steps";
import type { Discipline, Workout } from "./types";

/*
 * "Kopiera veckan" (docs/decisions/fartlek-repeat-week.md): the week before again, as it was, a little bigger or lighter.
 * It works on the runner's own week and never invents a session, so it does the same for a run week and a triathlon week.
 */

export const REPEAT = {
  /** A build week adds this share per sport, on the easy and long sessions only. */
  build: 0.05,
  /** No session grows by more than this, or by one step when that is more. */
  maxGrowth: 0.1,
  /** A lighter week keeps this share, the same as the engine's (`TUNE.lighter.volume`). */
  light: 0.7,
  /** How much of an easy or long session a lighter week keeps at least and at most, however much the hard ones gave up. */
  lightRange: [0.5, 0.85],
  /** Steps amounts move in. */
  runKm: 0.5, swimM: 100, min: 5,
  /** Weeks looked back through for the latest build week. */
  lookBack: 4,
} as const;

export const REPEAT_PICKS = ["same", "build", "light"] as const;
export type RepeatPick = (typeof REPEAT_PICKS)[number];
export type Amount = Pick<Workout, "distanceKm" | "durationMin" | "steps">;
/** A session of the copy: the source's id (what a brick links by), the new date, and the amount it had. */
export type RepeatItem = Workout & { from: Amount };
export interface RepeatOption { pick: RepeatPick; source: ISODate; items: RepeatItem[]; before: SportWeek; after: SportWeek; stamp: string }
export interface RepeatWeek {
  weekStart: ISODate;
  ok: true;
  /** More than running: said in time and per sport. */
  mixed: boolean;
  options: Record<RepeatPick, RepeatOption>;
  /** Why the build and lighter weeks start from an earlier week than the one before. */
  passed: "light" | "race" | null;
  /** The longest run the week should hold (10 % over the longest of the last 30 days); null without one. */
  longCapKm: number | null;
  replaces: Workout[];
}
export type RepeatWeekRes = RepeatWeek | { weekStart: ISODate; ok: false; reason: "race" | "empty" };

type Unit = "km" | "m" | "min";
export interface RepeatRefs { units: Units; steps: (d: Discipline) => StepRefs; longCapKm: number | null }

const HARD_RUNS = ["threshold", "intervals", "fartlek", "race"];
const isHard = (w: Workout) => HARD_RUNS.includes(w.type) || ["threshold", "intervals"].includes(effortOf(w) ?? "");
/** An easy or long run, ride or swim: what a build week makes longer. */
const canGrow = (w: Workout) => !isHard(w) && (workoutDiscipline(w) === "run" || effortOf(w) != null);

/** What a session is counted in: a ride in minutes, a swim in metres, a run in km, when it has them. */
function unitOf(w: Workout): Unit | null {
  const d = workoutDiscipline(w), km = !!w.distanceKm, min = !!w.durationMin;
  if (d === "swim") return km ? "m" : min ? "min" : null;
  if (d === "run") return km ? "km" : min ? "min" : null;
  return min ? "min" : km ? "km" : null;
}
const valueOf = (w: Workout, u: Unit) => (u === "min" ? w.durationMin! : u === "m" ? w.distanceKm! * 1000 : w.distanceKm!);
const stepOf = (u: Unit, units: Units) => (u === "min" ? REPEAT.min : u === "m" ? REPEAT.swimM : units === "imperial" ? REPEAT.runKm * KM_PER_MI : REPEAT.runKm);
const round = (n: number, by: number) => Math.round(Math.round(n / by) * by * 1000) / 1000;

/**
 * Share out `n` steps so that each session comes as near its ideal (in steps) as whole steps allow: one at a time to the one
 * furthest below it that still has room.
 */
function share(ideals: number[], room: number[], n: number): number[] {
  const got = ideals.map(() => 0);
  for (let k = 0; k < n; k++) {
    let best = -1;
    ideals.forEach((x, i) => { if (got[i] < room[i] && (best < 0 || x - got[i] > ideals[best] - got[best] + 1e-9)) best = i; });
    if (best < 0) break;
    got[best]++;
  }
  return got;
}

/** The part of a step its amount is written in, changed by `by` (a share of it or an amount of `unit`), never under a small floor. */
function changed(def: StepDef, to: number): StepDef {
  if (def.km != null) return { ...def, km: Math.max(0.5, round(def.km * to, 0.1)) };
  if (def.m != null) return { ...def, m: Math.max(50, round(def.m * to, 50)) };
  if (def.min != null) return { ...def, min: Math.max(1, round(def.min * to, 1)) };
  return def.s != null ? { ...def, s: Math.max(30, round(def.s * to, 30)) } : def;
}

/** Make the steps `delta` longer or shorter in their easy part, so hard reps, strides and rests stay as they are. */
function resize(steps: WorkoutSteps, delta: number, unit: Unit, refs: StepRefs): WorkoutSteps {
  const size = (item: StepItem) => { const x = stepTotals({ v: 1, items: [item] }, refs); return unit === "min" ? x.min : unit === "m" ? x.km * 1000 : x.km; };
  const easy = (item: StepItem) => { const kind = (item.kind === "step" ? item.step : item.work).target; return !isHardTarget(kind) && kind?.kind !== "strides" && kind?.kind !== "rest"; };
  const biggest = (kind: StepItem["kind"]) => steps.items.reduce((m, item, i) => (item.kind === kind && easy(item) && (m < 0 || size(item) > size(steps.items[m])) ? i : m), -1);
  const at = biggest("step") >= 0 ? biggest("step") : biggest("repeat");
  if (at < 0) return steps;
  const item = steps.items[at], now = size(item);
  if (!now) return steps;
  const next: StepItem = item.kind === "step"
    ? { ...item, step: changed(item.step, (now + delta) / now) }
    : { ...item, times: Math.max(1, Math.round((item.times * (now + delta)) / now)) };
  return { ...steps, items: steps.items.map((x, i) => (i === at ? next : x)) };
}

const fromSteps = (w: Workout, steps: WorkoutSteps, refs: RepeatRefs): Workout => {
  const d = workoutDiscipline(w) ?? "run";
  return { ...w, steps, ...plannedFromSteps(steps, refs.steps(d), d) };
};

/** The session at another amount. With steps the easy part changes and the amount follows; else a second amount keeps its proportion. */
function resized(w: Workout, unit: Unit, to: number, refs: RepeatRefs): Workout {
  const now = valueOf(w, unit);
  if (Math.abs(to - now) < 1e-6) return w;
  if (w.steps) return fromSteps(w, resize(w.steps, to - now, unit, refs.steps(workoutDiscipline(w) ?? "run")), refs);
  const k = to / now;
  return {
    ...w,
    distanceKm: w.distanceKm == null ? null : unit === "min" ? round(w.distanceKm * k, 0.1) : Math.round((unit === "m" ? to / 1000 : to) * 1000) / 1000,
    durationMin: w.durationMin == null ? null : unit === "min" ? to : Math.round(w.durationMin * k),
  };
}

/** A hard session in a lighter week: fewer reps at the same effort. Without reps to drop it gets shorter. */
function easedHard(w: Workout, unit: Unit, refs: RepeatRefs): Workout {
  if (!w.steps) return resized(w, unit, Math.max(stepOf(unit, refs.units), round(valueOf(w, unit) * REPEAT.light, stepOf(unit, refs.units))), refs);
  const items = w.steps.items.map((item): StepItem => {
    const def = item.kind === "step" ? item.step : item.work;
    if (!isHardTarget(def.target)) return item;
    if (item.kind === "step") return { ...item, step: changed(def, REPEAT.light) };
    return item.times > 1 ? { ...item, times: Math.max(1, Math.round(item.times * REPEAT.light)) } : { ...item, work: changed(def, REPEAT.light) };
  });
  // A rung of the race phase's ladder is no longer that rung with fewer reps.
  return { ...fromSteps(w, { ...w.steps, items }, refs), blueprint: null };
}

/** The week's sessions a little longer, or shorter, sport by sport. The days, the number of sessions and their order never change. */
export function scaleWeek(week: Workout[], pick: RepeatPick, refs: RepeatRefs): Workout[] {
  if (pick === "same") return week;
  const out = new Map(week.map((w) => [w.id, w]));
  // Each sport by itself, and by what it is counted in: km and minutes don't add up.
  const groups = new Map<string, { unit: Unit; all: Workout[] }>();
  for (const w of week) {
    const unit = unitOf(w), d = workoutDiscipline(w);
    if (!unit || w.type === "rest" || isSwimrun(w)) continue;
    // Gym and other sports: the same in a build week, shorter in a lighter one.
    if (!d || (!isHard(w) && !canGrow(w))) {
      const step = stepOf(unit, refs.units);
      if (pick === "light") out.set(w.id, resized(w, unit, Math.max(step, round(valueOf(w, unit) * REPEAT.light, step)), refs));
      continue;
    }
    const key = `${d} ${unit}`, g = groups.get(key) ?? { unit, all: [] };
    g.all.push(w);
    groups.set(key, g);
  }
  for (const { unit, all } of groups.values()) {
    const step = stepOf(unit, refs.units), free = all.filter(canGrow), hard = all.filter((w) => !canGrow(w));
    const size = (ws: Workout[]) => ws.reduce((s, w) => s + valueOf(w, unit), 0);
    const total = size(all), easy = size(free), values = free.map((w) => valueOf(w, unit));
    if (pick === "build") {
      if (!free.length) continue;
      const add = total * REPEAT.build;
      const room = free.map((w, i) => {
        const own = Math.max(1, Math.floor((values[i] * REPEAT.maxGrowth) / step + 1e-6));
        const cap = workoutDiscipline(w) === "run" && unit === "km" && refs.longCapKm != null ? Math.floor((refs.longCapKm - values[i]) / step + 1e-6) : own;
        return Math.max(0, Math.min(own, cap));
      });
      const got = share(values.map((v) => (add * v) / easy / step), room, Math.max(1, Math.round(add / step)));
      free.forEach((w, i) => out.set(w.id, resized(w, unit, Math.round((values[i] + got[i] * step) * 1000) / 1000, refs)));
      continue;
    }
    const eased = hard.map((w) => easedHard(w, unit, refs));
    eased.forEach((w) => out.set(w.id, w));
    if (!free.length) continue;
    const [least, most] = REPEAT.lightRange;
    const keep = Math.min(most, Math.max(least, (total * REPEAT.light - size(eased)) / easy));
    const got = share(values.map((v) => (v * keep) / step), values.map((v) => Math.floor(v / step + 1e-6)), Math.round((easy * keep) / step));
    free.forEach((w, i) => out.set(w.id, resized(w, unit, Math.min(values[i], Math.round(Math.max(1, got[i]) * step * 1000) / 1000), refs)));
  }
  return week.map((w) => out.get(w.id)!);
}

/** The week's sessions as a copy starting at `to`: planned again, with what they were done as, skipped for or moved by left behind. */
export function repeatItems(week: Workout[], source: ISODate, to: ISODate, pick: RepeatPick, refs: RepeatRefs): RepeatItem[] {
  const shift = Math.round((Date.parse(to) - Date.parse(source)) / 864e5);
  return scaleWeek(week, pick, refs).map((w, i) => ({
    ...w, date: addDays(w.date, shift), status: "planned", skipReason: null, manualActivityId: null, manualUnlinked: false,
    from: { distanceKm: week[i].distanceKm, durationMin: week[i].durationMin, steps: week[i].steps },
  }));
}

export interface PastWeekInfo { weekStart: ISODate; sessions: number; light: boolean; race: boolean }
/**
 * The week a build or lighter week starts from: the latest that wasn't itself lighter and had no race, so a build after a lighter
 * week goes on from the load before it. `weeks` is newest first; without such a week it is the one before.
 */
export function baseWeek(weeks: PastWeekInfo[]): { source: ISODate; passed: "light" | "race" | null } {
  const [last] = weeks;
  const base = weeks.find((w) => w.sessions > 0 && !w.light && !w.race);
  if (!base || base === last) return { source: last.weekStart, passed: null };
  return { source: base.weekStart, passed: last.light ? "light" : "race" };
}
