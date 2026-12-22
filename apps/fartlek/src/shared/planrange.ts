import { bySlot } from "./slot";
import { addDays, daysBetween, weekStartOf, type ISODate, type WeekStart } from "./dates";
import { plannedKmOf } from "./compliance";
import { evaluateBlock, suggestBlock, weekKm, type BlockEval, type BlockSeed, type BlockSuggestion } from "./blockplan";
import { GYM_MIN, type SuggestItem } from "./nextweek";
import type { Workout } from "./types";

/*
 * One way in to the planning engine (docs/decisions/fartlek-adaptive-engine.md): ask for a date range with a few
 * inputs and get the plan for it, whatever the reason for asking. "Suggest a week", "suggest a block", "re-plan the
 * rest", the Monday check-in's pause and a lighter week are the same call with different input, not engines with
 * special cases. The engine itself (blockplan.ts, nextweek.ts) builds whole weeks; this layer turns a range into the
 * weeks that cover it, clips the plan to the range, and compares a plan with the one it would replace
 * (`diffPlans`) so the runner sees what changes and what it does to the block before anything is saved.
 * Pure: the server gathers the seed.
 *
 * A range that starts or ends mid-week is planned as whole weeks and clipped: the days outside it are dropped. A block
 * started from today passes the days already run in that week as `BlockSeed.done`, so their km and load count; other
 * callers (the week button, a re-plan from the running week) still leave them out of the seed, a small inaccuracy.
 */

export interface PlanRequest {
  /** First and last day to plan, inclusive. */
  from: ISODate;
  to: ISODate;
  /** Km to aim for over the range; null = as much as is safe. */
  goalKm?: number | null;
  /** Build the first week lighter (after stress or tiredness). */
  light?: boolean;
}

/** The weeks that cover the range: where the first one starts and how many there are. */
export function rangeWeeks(req: Pick<PlanRequest, "from" | "to">, weekStart: WeekStart = "monday"): { startWeek: ISODate; weeks: number } {
  const startWeek = weekStartOf(req.from, weekStart);
  return { startWeek, weeks: Math.max(1, Math.floor(daysBetween(startWeek, req.to) / 7) + 1) };
}

export interface RangePlan {
  seed: BlockSeed;
  /** What the engine suggested, whole weeks. */
  suggestion: BlockSuggestion;
  /** The range's sessions per week, days outside the range dropped. */
  items: SuggestItem[][];
  /** The clipped plan judged in a chain from the seed. */
  eval: BlockEval;
}

/** Sessions per week from `startWeek`, days outside [from, to] dropped. */
export const clipWeeks = (weeks: SuggestItem[][], from: ISODate, to: ISODate): SuggestItem[][] =>
  weeks.map((items) => items.filter((it) => it.date >= from && it.date <= to));

/** The plan for the range. `seed` was built for `rangeWeeks(req)` (its start week and week count). */
export function planRange(seed: BlockSeed, req: PlanRequest): RangePlan {
  const suggestion = suggestBlock(seed);
  const items = clipWeeks(suggestion.weeks.map((w) => w.items), req.from, req.to);
  return { seed, suggestion, items, eval: evaluateBlock(seed, items) };
}

/* ---------- What a plan replaces ---------- */

/** Planned sessions as the engine's items, grouped by week from `startWeek` (weeks without sessions are empty). */
export function workoutWeeks(workouts: Workout[], startWeek: ISODate, weeks: number): SuggestItem[][] {
  const out: SuggestItem[][] = Array.from({ length: weeks }, () => []);
  for (const w of workouts) {
    if (w.status !== "planned" || w.type === "rest" || w.type === "race") continue;
    const i = Math.floor(daysBetween(startWeek, w.date) / 7);
    if (i < 0 || i >= weeks) continue;
    const slot = w.slot ? { slot: w.slot } : {};
    // Gym is kept with the weeks (docs/decisions/fartlek-gym-cross-days.md): a plan that replaces them writes it back.
    if (w.type === "strength") { out[i].push({ date: w.date, type: "strength", km: 0, durationMin: w.durationMin ?? GYM_MIN, steps: null, ...slot }); continue; }
    const type = w.type === "cross" ? "cross" : w.type === "easy" || w.type === "long" ? w.type : "threshold";
    const sport = w.type === "cross" && w.sport ? { sport: w.sport, ...(w.effort ? { effort: w.effort } : {}) } : {};
    out[i].push({ date: w.date, type, km: type === "cross" ? 0 : plannedKmOf(w), durationMin: w.durationMin, steps: w.steps, ...slot, ...sport, ...(w.blueprint ? { blueprint: w.blueprint } : {}),
      ...(w.focus === "progressive" || w.focus === "fastFinish" || w.focus === "hilly" ? { spice: w.focus } : w.focus ? { focus: w.focus, ...(w.treadmill ? { treadmill: true } : {}) } : w.type === "intervals" ? { vo2: true } : {}) });
  }
  return out.map((items) => items.sort((a, b) => a.date.localeCompare(b.date) || bySlot(a, b)));
}

export interface DayChange { date: ISODate; kind: "added" | "removed" | "changed"; before: SuggestItem | null; after: SuggestItem | null }
export interface WeekDiff { weekStart: ISODate; kmBefore: number; kmAfter: number; changes: DayChange[] }
export interface PlanSnapshot {
  km: number;
  /** The biggest week. */
  peak: { weekStart: ISODate; km: number } | null;
  /** The deepest build week's lowest form, in points and as a share of fitness. */
  deepestForm: number | null;
  deepestPct: number | null;
  /** The last day of the plan. */
  endsOn: ISODate;
  /** Fitness at the end. */
  ctl: number;
}
export interface PlanDiff {
  weeks: WeekDiff[];
  /** The plan being replaced, judged the same way; null when nothing was planned there. */
  before: PlanSnapshot | null;
  after: PlanSnapshot;
}

const same = (a: SuggestItem, b: SuggestItem) => a.type === b.type && Math.abs(a.km - b.km) < 0.05 && (a.durationMin ?? 0) === (b.durationMin ?? 0);

/** A day's sessions before and after, paired: unchanged ones first, then the same type, then in order; what is left over was added or removed. */
function dayChanges(date: ISODate, before: SuggestItem[], after: SuggestItem[]): DayChange[] {
  const out: DayChange[] = [];
  const pair = (fits: (b: SuggestItem, a: SuggestItem) => boolean) => {
    before = before.filter((b) => {
      const a = after.find((x) => fits(b, x));
      if (!a) return true;
      after = after.filter((x) => x !== a);
      if (!same(b, a)) out.push({ date, kind: "changed", before: b, after: a });
      return false;
    });
  };
  pair(same);
  pair((b, a) => a.type === b.type);
  pair(() => true);
  for (const it of before) out.push({ date, kind: "removed", before: it, after: null });
  for (const it of after) out.push({ date, kind: "added", before: null, after: it });
  return out;
}

function snapshot(seed: BlockSeed, weeks: SuggestItem[][]): PlanSnapshot {
  const e = evaluateBlock(seed, weeks);
  const peak = e.weeks.reduce<PlanSnapshot["peak"]>((m, w) => (!m || w.km > m.km ? { weekStart: w.weekStart, km: w.km } : m), null);
  return { km: e.km, peak, deepestForm: e.deepest?.form ?? null, deepestPct: e.deepest?.formPct ?? null, endsOn: addDays(seed.startWeek, weeks.length * 7 - 1), ctl: e.ctl };
}

/**
 * What `after` changes against `before`, week by week and for the whole plan: km, the biggest week, the form in the
 * deepest build week, and where the plan ends. Both are the sessions per week from `seed.startWeek`; they may differ in
 * length (a plan that grows by a week).
 */
export function diffPlans(seed: BlockSeed, before: SuggestItem[][], after: SuggestItem[][]): PlanDiff {
  const n = Math.max(before.length, after.length);
  const weeks: WeekDiff[] = Array.from({ length: n }, (_, i) => {
    const b = before[i] ?? [], a = after[i] ?? [];
    const dates = [...new Set([...b, ...a].map((x) => x.date))].sort();
    const changes = dates.flatMap((d) => dayChanges(d, b.filter((x) => x.date === d), a.filter((x) => x.date === d)));
    return { weekStart: addDays(seed.startWeek, i * 7), kmBefore: weekKm(b), kmAfter: weekKm(a), changes };
  });
  const had = before.some((w) => w.length);
  return { weeks, before: had ? snapshot(seed, before) : null, after: snapshot(seed, after) };
}
