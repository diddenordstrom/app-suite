/**
 * The Statistik page's period picker (docs/decisions/fartlek-period-stats.md): a choice and today
 * become period A (the chosen one) and period B (what it is compared with).
 *
 * Equal length: both sides always cover the same number of days, so a difference is not just a
 * longer period. An ongoing week, month or block is compared with as many days from the start of
 * the one before; full periods of different lengths (months, blocks) compare their first N days,
 * N being the shorter; a custom range or 12 weeks is compared with as many days directly before it.
 */
import { addDays, addMonths, daysBetween, monthEnd, monthStart, weekNumber, weekStartOf, type ISODate, type WeekStart } from "./dates";
import type { Period } from "./periodstats";
import type { Msg } from "./types";

/** The pills of the picker; ‹ › step through earlier ones (`stepChoice`). */
export const PRESETS = ["week", "month", "block", "weeks12", "custom"] as const;
export type Preset = (typeof PRESETS)[number];
/** Presets from before the arrows, still resolved so a choice saved in the browser keeps working. */
export type LegacyPreset = "today" | "lastWeek" | "lastMonth" | "lastBlock";
/** Weeks in the "12 v" preset. */
export const SPAN_WEEKS = 12;

/** What the user picked: a preset pill, a custom range, or a week, month, 12 weeks or block stepped to. */
export type Choice =
  | { kind: "preset"; preset: Exclude<Preset, "custom"> | LegacyPreset }
  | { kind: "custom"; from: ISODate; to: ISODate }
  | { kind: "week"; weekStart: ISODate }
  | { kind: "month"; month: ISODate }
  | { kind: "weeks12"; lastWeek: ISODate }
  | { kind: "block"; id: number };

export interface PeriodBlock { id: number; name: string; startWeek: ISODate; weeks: number }

/** How to name a side; the client renders it in the current language. */
export type PeriodLabel =
  | { kind: "day"; date: ISODate }
  | { kind: "week"; week: number }
  | { kind: "month"; month: ISODate }
  | { kind: "block"; name: string }
  | { kind: "weeks"; from: number; to: number }
  | { kind: "range"; from: ISODate; to: ISODate };

export interface Comparison {
  a: Period;
  b: Period;
  labelA: PeriodLabel;
  labelB: PeriodLabel;
  /** The equal-length rule as it applied to this choice. */
  note: Msg;
  /** Days on each side. */
  days: number;
  /** The block shown, when the choice is one (so the arrows know where they are). */
  blockId?: number;
}

export interface PeriodContext { today: ISODate; weekStart?: WeekStart; blocks?: PeriodBlock[] }

const len = (p: Period) => daysBetween(p.from, p.to) + 1;
const span = (from: ISODate, days: number): Period => ({ from, to: addDays(from, days - 1) });
const blockEndOf = (b: PeriodBlock) => addDays(b.startWeek, b.weeks * 7 - 1);
const msg = (key: string, params?: Msg["params"]): Msg => (params ? { key, params } : { key });

/** The same number of days directly before `a`. */
function before(a: Period): Period {
  const n = len(a);
  return { from: addDays(a.from, -n), to: addDays(a.from, -1) };
}

function week(ws: ISODate, today: ISODate, picked: boolean): Comparison | null {
  if (ws > today) return null;
  const n = Math.min(7, daysBetween(ws, today) + 1);
  const prev = addDays(ws, -7);
  return {
    a: span(ws, n), b: span(prev, n),
    labelA: { kind: "week", week: weekNumber(ws) }, labelB: { kind: "week", week: weekNumber(prev) },
    note: n < 7 ? msg("stats.note.weekOngoing", { week: weekNumber(ws), count: n }) : msg(picked ? "stats.note.pickedWeek" : "stats.note.fullWeeks"),
    days: n,
  };
}

function month(ms: ISODate, today: ISODate): Comparison | null {
  if (ms > today) return null;
  const end = monthEnd(ms);
  const ongoing = end > today;
  const n = daysBetween(ms, ongoing ? today : end) + 1;
  const prev = addMonths(ms, -1);
  const m = Math.min(n, daysBetween(prev, monthEnd(prev)) + 1);
  const note = ongoing ? msg("stats.note.monthOngoing", { count: m })
    : m === n && n === daysBetween(prev, monthEnd(prev)) + 1 ? msg("stats.note.fullMonths", { count: m })
    : msg("stats.note.unevenMonths", { count: m });
  return { a: span(ms, m), b: span(prev, m), labelA: { kind: "month", month: ms }, labelB: { kind: "month", month: prev }, note, days: m };
}

function sortedBlocks(ctx: PeriodContext) {
  return [...(ctx.blocks ?? [])].sort((x, y) => x.startWeek.localeCompare(y.startWeek));
}
/** The block before `b` (the latest that ends before it starts). */
function prevBlock(b: PeriodBlock, blocks: PeriodBlock[]) {
  return blocks.filter((x) => blockEndOf(x) < b.startWeek).at(-1) ?? null;
}
function currentBlock(ctx: PeriodContext) {
  return sortedBlocks(ctx).find((b) => b.startWeek <= ctx.today && blockEndOf(b) >= ctx.today) ?? null;
}
function lastBlock(ctx: PeriodContext) {
  const blocks = sortedBlocks(ctx);
  const cur = currentBlock(ctx);
  return cur ? prevBlock(cur, blocks) : blocks.filter((b) => blockEndOf(b) < ctx.today).at(-1) ?? null;
}

function block(blk: PeriodBlock, ctx: PeriodContext): Comparison | null {
  const { today } = ctx;
  if (blk.startWeek > today) return null;
  const total = blk.weeks * 7;
  const ongoing = blockEndOf(blk) > today;
  const n = ongoing ? daysBetween(blk.startWeek, today) + 1 : total;
  const prev = prevBlock(blk, sortedBlocks(ctx));
  if (!prev) {
    const a = span(blk.startWeek, n);
    return { a, b: before(a), labelA: { kind: "block", name: blk.name }, labelB: { kind: "range", ...before(a) }, note: msg("stats.note.blockNoPrev"), days: n, blockId: blk.id };
  }
  const m = Math.min(n, prev.weeks * 7);
  const note = ongoing ? msg("stats.note.blockOngoing", { name: blk.name, day: n, total, count: m, prev: prev.name })
    : m === n && m === prev.weeks * 7 ? msg("stats.note.fullBlocks", { count: m })
    : msg("stats.note.unevenBlocks", { count: m });
  return { a: span(blk.startWeek, m), b: span(prev.startWeek, m), labelA: { kind: "block", name: blk.name }, labelB: { kind: "block", name: prev.name }, note, days: m, blockId: blk.id };
}

/** Twelve weeks up to and including the week starting `lastWs` (cut at today), against as many days from the start of the twelve before. */
function weeks12(lastWs: ISODate, today: ISODate): Comparison | null {
  if (lastWs > today) return null;
  const from = addDays(lastWs, -7 * (SPAN_WEEKS - 1));
  const end = addDays(lastWs, 6);
  const a = { from, to: end > today ? today : end };
  const b = span(addDays(from, -7 * SPAN_WEEKS), len(a));
  return {
    a, b, labelA: { kind: "weeks", from: weekNumber(from), to: weekNumber(lastWs) }, labelB: { kind: "weeks", from: weekNumber(addDays(from, -7 * SPAN_WEEKS)), to: weekNumber(addDays(from, -7)) },
    note: end > today ? msg("stats.note.weeksOngoing", { count: len(a) }) : msg("stats.note.weeksFull"), days: len(a),
  };
}

/** The block the "Block" pill shows: the ongoing one, else the last one that ended. */
function blockPreset(ctx: PeriodContext) {
  return currentBlock(ctx) ?? lastBlock(ctx);
}

/** Which pill a choice belongs to, so stepping keeps it lit. */
export function presetOf(choice: Choice): Preset {
  switch (choice.kind) {
    case "custom": return "custom";
    case "week": return "week";
    case "month": return "month";
    case "weeks12": return "weeks12";
    case "block": return "block";
    case "preset":
      switch (choice.preset) {
        case "today": return "custom";
        case "lastWeek": return "week";
        case "lastMonth": return "month";
        case "lastBlock": return "block";
        default: return choice.preset;
      }
  }
}

/**
 * The period before (‹, `dir` −1) or after (›, +1) the one a choice shows, of the same kind; null at the
 * ends (nothing before the first block, never past the current period).
 */
export function stepChoice(choice: Choice, dir: -1 | 1, ctx: PeriodContext): Choice | null {
  const cmp = comparePeriods(choice, ctx);
  if (!cmp) return null;
  const { today } = ctx;
  const weekOf = (d: ISODate) => weekStartOf(d, ctx.weekStart ?? "monday");
  const thisWeek = weekOf(today);
  switch (presetOf(choice)) {
    case "week": {
      const ws = addDays(weekOf(cmp.a.from), 7 * dir);
      return ws > thisWeek ? null : { kind: "week", weekStart: ws };
    }
    case "month": {
      const m = monthStart(addMonths(monthStart(cmp.a.from), dir));
      return m > today ? null : { kind: "month", month: m };
    }
    case "weeks12": {
      const last = addDays(weekOf(cmp.a.to), 7 * SPAN_WEEKS * dir);
      return last > thisWeek ? null : { kind: "weeks12", lastWeek: last };
    }
    case "block": {
      const started = sortedBlocks(ctx).filter((b) => b.startWeek <= today);
      const i = started.findIndex((b) => b.id === cmp.blockId);
      const next = i < 0 ? null : started[i + dir];
      return next ? { kind: "block", id: next.id } : null;
    }
    case "custom": {
      const n = len(cmp.a);
      const from = addDays(cmp.a.from, n * dir);
      if (from > today) return null;
      const to = addDays(from, n - 1);
      return { kind: "custom", from, to: to > today ? today : to };
    }
  }
}

/** Whether a preset pill can be chosen today (the block presets need a block). */
export function presetAvailable(preset: Preset | LegacyPreset, ctx: PeriodContext): boolean {
  if (preset === "block") return !!blockPreset(ctx);
  if (preset === "lastBlock") return !!lastBlock(ctx);
  return true;
}

/** Periods A and B for a choice; null when the choice does not resolve (a block that is gone, a future week). */
export function comparePeriods(choice: Choice, ctx: PeriodContext): Comparison | null {
  const { today } = ctx;
  const ws = weekStartOf(today, ctx.weekStart ?? "monday");
  switch (choice.kind) {
    case "custom": {
      const [from, to] = choice.from <= choice.to ? [choice.from, choice.to] : [choice.to, choice.from];
      const a = { from, to };
      return { a, b: before(a), labelA: { kind: "range", from, to }, labelB: { kind: "range", ...before(a) }, note: msg("stats.note.custom", { count: len(a) }), days: len(a) };
    }
    case "week": return week(choice.weekStart, today, true);
    case "month": return month(monthStart(choice.month), today);
    case "weeks12": return weeks12(weekStartOf(choice.lastWeek, ctx.weekStart ?? "monday"), today);
    case "block": {
      const b = (ctx.blocks ?? []).find((x) => x.id === choice.id);
      return b ? block(b, ctx) : null;
    }
    case "preset":
      switch (choice.preset) {
        case "today": {
          const b = addDays(today, -7);
          return { a: { from: today, to: today }, b: { from: b, to: b }, labelA: { kind: "day", date: today }, labelB: { kind: "day", date: b }, note: msg("stats.note.today"), days: 1 };
        }
        case "week": return week(ws, today, false);
        case "lastWeek": return week(addDays(ws, -7), today, false);
        case "month": return month(monthStart(today), today);
        case "lastMonth": return month(addMonths(today, -1), today);
        case "weeks12": return weeks12(ws, today);
        case "block": {
          const cur = blockPreset(ctx);
          return cur ? block(cur, ctx) : null;
        }
        case "lastBlock": {
          const last = lastBlock(ctx);
          return last ? block(last, ctx) : null;
        }
      }
  }
}
