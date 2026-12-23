import { addDays, type ISODate } from "./dates";
import type { WeekSummary } from "./compliance";
import { sportWeek, type PlanRefs, type SportKey, type SportWeek } from "./sportweek";
import type { Activity, Block, BlockKind, Discipline } from "./types";

/*
 * A block in time (docs/decisions/fartlek-triathlon.md): what it holds of each sport, and what a goal in hours asks of each week.
 * The weeks' shares are worked out when shown and never saved, so the runner's own minutes for a week are the only ones stored.
 */

export type GoalSports = Partial<Record<Discipline, number>>;
export const GOAL_SPORTS = ["swim", "bike", "run"] as const satisfies readonly Discipline[];

/** A block's goal in minutes, summed when it is set per sport; null without a goal in time. */
export function goalMinutes(b: Pick<Block, "goalMin" | "goalSports">): number | null {
  if (b.goalMin != null) return b.goalMin;
  const sum = b.goalSports ? GOAL_SPORTS.reduce((s, k) => s + (b.goalSports![k] ?? 0), 0) : 0;
  return sum || null;
}

/**
 * Whether the latest block that says what kind it is was planned by hand, in time. A goal in km, or key runs without anything else,
 * is a run block; one with neither goal nor sessions says nothing, so the one before it answers.
 */
export function lastByHand(blocks: (Pick<Block, "startWeek" | "goalKm"> & { summary: { time?: unknown; key: { total: number }; volume: { totalKm: number } } })[]): boolean {
  for (const b of blocks.slice().sort((x, y) => y.startWeek.localeCompare(x.startWeek))) {
    if (b.summary.time) return true;
    if (b.goalKm != null || b.summary.key.total || b.summary.volume.totalKm) return false;
  }
  return false;
}

/* ---------- The goal shared out over the weeks ---------- */

export interface WeekShareInput { /** The runner's own minutes for the week. */ set: number | null; /** The runner marked it as lighter. */ lighter: boolean; /** The week is over. */ past?: boolean }
export interface WeekShare { min: number | null; set: boolean; lighter: boolean }

/** A lighter week's share of the week before it, and how much bigger each week of a build is than the first. */
const LIGHTER = 2 / 3, RAMP = 0.03;
/** A week set this far under the build week before it is a lighter one, whoever planned it. */
const READS_LIGHTER = 0.8;

/**
 * Which weeks are lighter: those the runner marked, and else one after every `buildWeeks` (0 = none by rhythm). A marked week starts
 * the count over, and the rhythm never puts a lighter week right before one.
 */
function lighterWeeks(weeks: WeekShareInput[], kind: BlockKind, buildWeeks: number): boolean[] {
  // Tapering and recovering are light all through; a lighter week inside them says nothing.
  const rhythm = kind === "taper" || kind === "recovery" ? 0 : buildWeeks;
  let built = 0;
  return weeks.map((w, i) => {
    const light = w.lighter || (rhythm > 0 && built >= rhythm && w.set == null && !weeks[i + 1]?.lighter);
    built = light ? 0 : built + 1;
    return light;
  });
}

/**
 * What a goal asks of each week, in minutes that add up to it. Weeks the runner set keep their minutes and the rest share what is
 * left: a gentle ramp, a lighter week at about two thirds, and falling weeks in a taper. Whole half hours, or five minutes in a small block.
 */
export function shareGoal(goalMin: number | null, weeks: WeekShareInput[], kind: BlockKind, buildWeeks: number): WeekShare[] {
  const light = lighterWeeks(weeks, kind, buildWeeks);
  const weight = (i: number) => (kind === "taper" ? Math.max(0.5, 1 - 0.2 * i) : kind === "recovery" ? 1 : 1 + RAMP * i) * (light[i] ? LIGHTER : 1);
  // Minutes set for a week ahead only move what is ahead of it too: what a week that is over was asked for stays as it was.
  const ahead = weeks.some((w) => w.set != null && !w.past) && weeks.some((w) => w.set == null && w.past)
    ? shareGoal(goalMin, weeks.map((w) => (w.past ? w : { ...w, set: null })), kind, buildWeeks).map((w, i) => (weeks[i].past ? w.min : weeks[i].set)) : weeks.map((w) => w.set);
  const open = ahead.flatMap((m, i) => (m == null ? [i] : []));
  const mins: (number | null)[] = ahead.slice();
  const left = goalMin == null ? 0 : Math.round(goalMin - ahead.reduce<number>((s, m) => s + (m ?? 0), 0));
  if (open.length && left > 0) {
    const all = open.reduce((s, i) => s + weight(i), 0);
    const exact = open.map((i) => ({ i, min: (left * weight(i)) / all }));
    const unit = left / open.length >= 120 ? 30 : 5;
    let rest = left;
    for (const x of exact) { mins[x.i] = Math.floor(x.min / unit) * unit; rest -= mins[x.i]!; }
    // What the rounding left over goes where most was cut, and minutes under a whole unit to the biggest week.
    const byCut = exact.slice().sort((a, b) => (b.min % unit) - (a.min % unit) || b.min - a.min);
    for (const x of byCut) { if (rest < unit) break; mins[x.i]! += unit; rest -= unit; }
    if (rest > 0) mins[exact.reduce((a, b) => (b.min > a.min ? b : a)).i]! += rest;
  }
  let build: number | null = null;
  return weeks.map((w, i) => {
    const min = mins[i];
    const lighter = light[i] || (w.set != null && build != null && w.set < build * READS_LIGHTER);
    if (!lighter && min != null) build = min;
    return { min, set: w.set != null, lighter };
  });
}

/* ---------- The block's numbers ---------- */

export interface BlockTimeWeek {
  weekStart: ISODate; doneS: number; targetMin: number | null;
  /** The runner set these minutes; else they are the week's share of the goal. */
  set: boolean;
  lighter: boolean;
  sports: { sport: SportKey; s: number }[];
}
export interface BlockTime {
  goalMin: number | null;
  doneS: number;
  /** What the weeks' targets ask for up to now; null without a goal. */
  soFarS: number | null;
  /** Done so far per sport, with the goal where the goal is per sport; a sport with a goal is there from the start. */
  rows: { sport: SportKey; doneS: number; goalMin: number | null; load: number }[];
  weeks: BlockTimeWeek[];
}

const ORDER: SportKey[] = ["swim", "bike", "run", "gym", "other"];

/** How much of the running week's target is due: as much as its plan has come to, or its days when nothing is planned. */
function dueShare(w: SportWeek, weekStart: ISODate, today: ISODate): number {
  if (today > addDays(weekStart, 6)) return 1;
  if (today < weekStart) return 0;
  if (w.weekS > 0) return w.soFarS / w.weekS;
  let days = 0;
  for (let d = weekStart; d < today; d = addDays(d, 1)) days++;
  return days / 7;
}

export function summarizeBlockTime(
  block: Pick<Block, "kind" | "startWeek" | "weeks" | "goalMin" | "goalSports">,
  weeks: WeekSummary[],
  today: ISODate,
  o: {
    refsOn: (d: ISODate) => PlanRefs; buildWeeks: number;
    /** Minutes the runner set for a week. */
    minutesOf: (weekStart: ISODate) => number | null;
    /** The load of what was done, in the sport's own measure, and which row it stands in. */
    loadOf: (a: Activity) => { sport: SportKey; load: number } | { sport: SportKey; load: number }[] | null;
  },
): BlockTime {
  const end = addDays(block.startWeek, block.weeks * 7 - 1);
  const inBlock = weeks.filter((w) => w.weekStart >= block.startWeek && w.weekStart <= end);
  const goal = goalMinutes(block);
  const shares = shareGoal(goal, inBlock.map((w) => ({ set: o.minutesOf(w.weekStart), lighter: w.backoff, past: addDays(w.weekStart, 6) < today })), block.kind, o.buildWeeks);
  const done = new Map<SportKey, { s: number; load: number }>();
  const row = (k: SportKey) => done.get(k) ?? done.set(k, { s: 0, load: 0 }).get(k)!;
  for (const k of GOAL_SPORTS) if (block.goalSports?.[k]) row(k);
  let soFar = 0;
  const out = inBlock.map((w, i): BlockTimeWeek => {
    const last = addDays(w.weekStart, 6), sw = sportWeek(w, o.refsOn(last < today ? last : today), today);
    for (const r of sw.rows) if (r.doneS) row(r.sport).s += r.doneS;
    for (const a of [...w.sessions.flatMap((s) => s.activity ?? []), ...w.extras]) {
      // Only what the time counts: a walk of its own is in neither. A swimrun's load is in two rows, by its legs.
      for (const l of [o.loadOf(a) ?? []].flat()) if (done.has(l.sport) && sw.rows.some((r) => r.sport === l.sport && r.doneS)) row(l.sport).load += l.load;
    }
    soFar += (shares[i].min ?? 0) * 60 * dueShare(sw, w.weekStart, today);
    return {
      weekStart: w.weekStart, doneS: sw.doneS, targetMin: shares[i].min, set: shares[i].set, lighter: shares[i].lighter,
      sports: sw.rows.filter((r) => r.doneS).map((r) => ({ sport: r.sport, s: r.doneS })),
    };
  });
  return {
    goalMin: goal,
    doneS: out.reduce((s, w) => s + w.doneS, 0),
    soFarS: goal == null ? null : Math.round(soFar),
    rows: ORDER.flatMap((k) => { const d = done.get(k); return d ? [{ sport: k, doneS: d.s, goalMin: (k !== "gym" && k !== "other" && k !== "swimrun" && block.goalSports?.[k]) || null, load: Math.round(d.load) }] : []; }),
    weeks: out,
  };
}

/* ---------- What an hour costs ---------- */

/** An hour of `sport` has cost clearly more than one of `than` in this block: its shares of the time and the load, in percent. */
export interface HourCost { sport: Discipline; than: Discipline; timePct: number; loadPct: number }

/** At least this much of two sports before they are compared, in seconds, and how many percent and points apart they must be. */
const COMPARE = { minS: 2 * 3600, rate: 1.1, points: 3 };

/** The sport whose share of the load stands out most over its share of the time, against the one of the others done most; null when none does. */
export function hourCost(rows: BlockTime["rows"]): HourCost | null {
  const time = rows.reduce((s, r) => s + r.doneS, 0), load = rows.reduce((s, r) => s + r.load, 0);
  if (!time || !load) return null;
  const rate = (r: BlockTime["rows"][number]) => r.load / r.doneS;
  const three = rows.filter((r): r is typeof r & { sport: Discipline } => r.sport !== "gym" && r.sport !== "other" && r.doneS >= COMPARE.minS && r.load > 0);
  const pct = (x: number, of: number) => Math.round((x / of) * 100);
  const top = three.map((r) => ({ r, timePct: pct(r.doneS, time), loadPct: pct(r.load, load) }))
    .filter((x) => x.loadPct - x.timePct >= COMPARE.points).sort((a, b) => (b.loadPct - b.timePct) - (a.loadPct - a.timePct))[0];
  if (!top) return null;
  const than = three.filter((r) => rate(top.r) >= rate(r) * COMPARE.rate).sort((a, b) => b.doneS - a.doneS)[0];
  return than ? { sport: top.r.sport, than: than.sport, timePct: top.timePct, loadPct: top.loadPct } : null;
}

/* ---------- The goal as it is typed ---------- */

export type GoalKind = "hours" | "sports" | "km" | "none";
/** Every kind keeps what was typed while the runner looks at the others; only the chosen one is saved. Km is in the runner's unit. */
export interface GoalDraft { kind: GoalKind; hours: string; sports: Record<Discipline, string>; km: string }

const text = (n: number | null | undefined, div = 1) => (n ? String(Math.round((n / div) * 10) / 10) : "");
/** A typed number, comma or point; null when empty, NaN when it is none. */
export function typedNum(s: string): number | null {
  const v = s.trim().replace(",", ".");
  if (!v) return null;
  const n = Number(v);
  return n >= 0 ? n : NaN;
}

/** The dialog's start: the goal as it is, and a goal per sport also as its sum, so switching to hours starts from it. */
export function goalDraft(b: Pick<Block, "goalKm" | "goalMin" | "goalSports">, toUnit: (km: number) => number, decimal = "."): GoalDraft {
  const min = goalMinutes(b), loc = (s: string) => s.replace(".", decimal);
  return {
    kind: b.goalSports ? "sports" : b.goalMin != null ? "hours" : b.goalKm != null ? "km" : "none",
    hours: loc(text(min, 60)), km: loc(text(b.goalKm == null ? null : toUnit(b.goalKm))),
    sports: { swim: loc(text(b.goalSports?.swim, 60)), bike: loc(text(b.goalSports?.bike, 60)), run: loc(text(b.goalSports?.run, 60)) },
  };
}

/** The draft's hours in minutes; null when nothing is typed, NaN when something can't be read. */
export function draftMinutes(d: GoalDraft): number | null {
  const v = d.kind === "hours" ? [typedNum(d.hours)] : d.kind === "sports" ? GOAL_SPORTS.map((k) => typedNum(d.sports[k])) : [];
  if (v.some(Number.isNaN)) return NaN;
  return Math.round(v.reduce<number>((s, x) => s + (x ?? 0), 0) * 60) || null;
}

/** What is sent: the chosen kind's goal and the others as null, so none is left behind; null when something typed can't be read. */
export function goalBody(d: GoalDraft, fromUnit: (v: number) => number): { goalKm: number | null; goalMin: number | null; goalSports: GoalSports | null } | null {
  const none = { goalKm: null, goalMin: null, goalSports: null };
  if (d.kind === "none") return none;
  if (d.kind === "km") {
    const km = typedNum(d.km);
    return Number.isNaN(km) ? null : { ...none, goalKm: km ? fromUnit(km) : null };
  }
  const min = draftMinutes(d);
  if (Number.isNaN(min)) return null;
  if (d.kind === "hours" || min == null) return { ...none, goalMin: min };
  return { ...none, goalSports: Object.fromEntries(GOAL_SPORTS.flatMap((k) => { const h = typedNum(d.sports[k]); return h ? [[k, Math.round(h * 60)]] : []; })) };
}
