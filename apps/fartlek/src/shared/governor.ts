/*
 * The governor (docs/decisions/fartlek-training-styles.md): the part of the planning engine that is the same for every runner
 * and every training style. It answers *how much*: each week's km and role, the long run's ceiling, how much quality the week
 * may hold, the gates after a race, absence and re-entry; and it has the last word over whatever a style proposes.
 *
 * Step 1 of the refactor gave the types and today's values; step 2 moved the volume side here from blockplan.ts as it was
 * (tolerance, the week caps, km per week, the block's evaluation and form floor, post-race recovery). The engine still reads
 * its constants directly; a later step makes the guards read from a runner's `Profile`.
 */
import { COACH, crossLoadPerDay, itemLoad } from "./coach";
import { evaluate, liftLighter, marathonWeekCap, NEXT, weekCapWith, type SuggestItem, type WeekState } from "./nextweek";
import { isBuild, isLighter, isRun, roleOf, trackOf, weekSeedOf, withDone, type BlockEval, type BlockSeed, type BlockWeekEval } from "./blockplan";
import { addDays, daysBetween, type ISODate } from "./dates";
import { TAPER, tune } from "./tuning";
import { formPct, underFloor, plusLoad, stepLoad } from "./load";
import { awayKm, AWAY } from "./away";
import { RACE_PLAN, wipOf } from "./raceplan";
import { floorHalf, r1 } from "./num";
import type { AwayWeek } from "./away";

// The guards the week engine reads live in guards.ts (it can't import this module); they are the governor's all the same.
export {
  activeGuards, guardsFor, intensityOf, isKeySession, longLimits, mayPrecedeLong, NEXT_TO_LONG_FROM, normalGuards, PROFILE_LEVELS, PROFILE_NORMAL, PROFILE_TIGHTEN,
  withProfile, type Guards, type IntensityClass, type Profile, type ProfileLevel,
} from "./guards";
import { activeGuards } from "./guards";


/**
 * What the governor gives a style to spend in one week: the distributor (`distribute`, a later step) turns it into sessions,
 * and the governor judges and clips what comes out.
 */
export interface WeekBudget {
  weekStart: ISODate;
  role: WeekRole;
  /** The week's run km, and the km it would have been when absence keeps only its key sessions. */
  km: number;
  fullKm?: number;
  /** The safe cap the km were held to, and whether the week is re-entry toward a load already handled. */
  cap: number;
  reentry: boolean;
  /** The lighter week right before an A race's taper. */
  preTaper?: boolean;
  /** The long run may be no longer than this (spike rule and ceilings); null = no long run this week. */
  longMaxKm: number | null;
  /** Quality reps may take at most this share of the week's km, by the number of quality sessions (see `Guards.quality`). */
  quality: readonly [number, number, number];
}

/* ---------- Moved from blockplan.ts (step 2): the volume side, evaluation and post-race recovery ---------- */

export const BLOCK = {
  minWeeks: 2,
  maxWeeks: 4,
  /** A block the runner shapes in the editor (adding weeks, or a lighter week first) may be this long. */
  maxEditWeeks: 6,
  /**
   * Proven tolerance: the biggest run week of the last `lookbackWeeks`, counting in full for `fullWeeks`, then fading; but at most
   * `overSecond` × the second biggest, so one big week on its own isn't taken as a level the body has handled (a build week
   * grows 10–17.5 %, so a steady climb keeps its top). A lone lighter week (`liftLighter`) doesn't count as the second.
   */
  tolerance: { lookbackWeeks: 26, fullWeeks: 6, fadePerWeek: 0.02, floor: 0.6, overSecond: 1.2 },
  /** An A or B race within this many weeks of the block's start: planned with race mode instead. */
  raceWindowWeeks: 16,
  /** A block can start in the running week, from today, while this many of its days are left (Monday–Thursday). */
  minDaysLeft: 4,
  /** Re-planning says the goal is adjusted only past this share of it. */
  goalSlack: 0.03,
  /**
   * A block too hard for its form floor is fitted week by week by bisection: a week goes no lower than `minScale` of what
   * the ramp aims at; when it is too hard at any km (already under the floor) no lower than `stuckScale`.
   * `slack`: a runner who starts near or under the floor may dig this many points of form (% of fitness) deeper
   * than where they start before a block counts as too hard; see `floorFor`.
   */
  fit: { minScale: 0.5, stuckScale: 0.75, steps: 12, slack: 5 },
  /**
   * A lighter week recovers (docs/decisions/fartlek-form-window.md): it ends with form back at the top of the build band
   * (`FORM.building`, −10 % of fitness). When `TUNE.lighter.volume` of the week before doesn't get there, the week is made
   * lighter, by bisection, down to `minShare` of the week before; never heavier than the share. When even `minShare` doesn't
   * get there, the week keeps the share (docs/decisions/fartlek-lighter-weeks-and-tolerance.md).
   */
  recover: { minShare: 0.6 },
} as const;

export interface Tolerance {
  /** The tolerated km now: the biggest week after fading. */
  km: number;
  /** The week it comes from, its km as run (held to `overSecond` × the second biggest week, as `km`) and how many weeks before the block it was (1 = the week before). */
  peakKm: number;
  peakWeek: ISODate | null;
  weeksAgo: number;
}

/** Proven tolerance from run km per week before the block (oldest first, the last one the week before it). */
export function tolerance(weeks: { weekStart: ISODate; km: number }[]): Tolerance {
  const T = BLOCK.tolerance;
  const recent = weeks.slice(-T.lookbackWeeks);
  // A lone lighter week (`liftLighter`) says nothing about the level: it isn't counted.
  const lifted = liftLighter(recent.map((w) => w.km));
  const faded: Tolerance[] = recent.map((w, i) => {
    const ago = recent.length - i;
    const fade = ago <= T.fullWeeks ? 1 : Math.max(T.floor, 1 - T.fadePerWeek * (ago - T.fullWeeks));
    return { km: r1(w.km * fade), peakKm: r1(w.km), peakWeek: w.weekStart, weeksAgo: ago };
  }).filter((t, i) => t.km > 0 && lifted[i] === recent[i].km);
  // Biggest first; on a tie the more recent week.
  faded.sort((a, b) => b.km - a.km || a.weeksAgo - b.weeksAgo);
  const [top, second] = faded;
  if (!top) return { km: 0, peakKm: 0, peakWeek: null, weeksAgo: 0 };
  // One week far over the rest counts at most `T.overSecond` over the second biggest, as that week: its tolerated km and its
  // proven peak alike, so the race plan's line top and cap suggestion (`peakKm`) don't grow from one spike either.
  return second && top.km > second.km * T.overSecond
    ? { ...top, km: r1(second.km * T.overSecond), peakKm: r1(Math.min(top.peakKm, second.peakKm * T.overSecond)) } : top;
}

/** Most km a week can have, with re-entry up to the tolerated load (`weekCapWith` in nextweek.ts). */
export const blockWeekCap = (kmBefore: number[], tolKm: number) => weekCapWith(kmBefore, tolKm);

/**
 * The most km the engine's growth rules give a week, for the ▲ on Statistik (docs/decisions/fartlek-period-stats.md): `before` is
 * the run km of the weeks before it (up to `BLOCK.tolerance.lookbackWeeks`, oldest first; planned km where not yet run, as the
 * engine reads them). The cap with re-entry up to the tolerated load (`weekCapWith`, which holds the low-volume step), or in a
 * build or specific week of an A marathon's plan `marathonWeekCap`, which may also go back to the level before a lighter week.
 * Null with nothing run or planned in the three weeks before: there is nothing to grow from.
 */
export function engineWeekCap(before: { weekStart: ISODate; km: number }[], marathonBuild: boolean): number | null {
  const kmBefore = before.map((w) => w.km);
  if (!kmBefore.slice(-3).some((k) => k > 0)) return null;
  const tolKm = tolerance(before).km;
  return marathonBuild ? Math.max(marathonWeekCap(kmBefore, tolKm).cap, kmBefore.at(-2) ?? 0) : blockWeekCap(kmBefore, tolKm).cap;
}

/**
 * What a week is for. `build` and `lighter` as in any block; before a race, `taper` (the week before the race week)
 * and `race` (the week the race is in). A taper is not a lighter week: it cuts deeper, keeps the run days and a few
 * short fast reps, and the two are never stacked. `recovery`: a week after an A or B race of 10 km or more, a share of
 * the pre-race peak with quality gated by days since the race (docs/decisions/fartlek-post-race-recovery.md).
 */
export type WeekRole = "build" | "lighter" | "taper" | "race" | "recovery";

/** An A or B race of 10 km+ that recovery weeks follow (docs/decisions/fartlek-post-race-recovery.md). */
export interface RecoveryRace {
  date: ISODate;
  distanceKm: number;
  priority: "A" | "B";
  /** Run km of the biggest week in the 6 weeks before the race week; null = take it from the plan or the tolerance. */
  peakKm: number | null;
}

export interface RecoveryRow {
  /** Recovery weeks, and the volume of each as a share of the pre-race peak week. `volume.length === weeks`. */
  weeks: number;
  volume: readonly number[];
  /** Days 1..restDays after the race: no running (0 = none). */
  restDays: number;
  /** First day (days since the race, race day 0) each kind is allowed. */
  strides: number;
  /** The lighter week's session, NEXT.lighterThr (3 × 6 min). */
  thresholdShort: number;
  /** The ladder's rung. */
  thresholdFull: number;
  /** Not generated today; kept so a future generator (and race-phase blueprints) honours it. */
  intervals: number;
}
export type RecoveryBucket = "10k" | "half" | "marathon";

const RECOVERY_A: Record<RecoveryBucket, RecoveryRow> = {
  "10k": { weeks: 1, volume: [0.7], restDays: 0, strides: 4, thresholdShort: 7, thresholdFull: 7, intervals: 10 },
  half: { weeks: 2, volume: [0.5, 0.75], restDays: 0, strides: 6, thresholdShort: 11, thresholdFull: 11, intervals: 14 },
  marathon: { weeks: 4, volume: [0.15, 0.45, 0.65, 0.8], restDays: 3, strides: 12, thresholdShort: 21, thresholdFull: 28, intervals: 28 },
};
const RECOVERY_B: Record<RecoveryBucket, RecoveryRow> = {
  "10k": { weeks: 1, volume: [0.8], restDays: 0, strides: 2, thresholdShort: 4, thresholdFull: 4, intervals: 6 },
  half: { weeks: 1, volume: [0.85], restDays: 0, strides: 4, thresholdShort: 7, thresholdFull: 7, intervals: 8 },
  marathon: { weeks: 2, volume: [0.8, 0.9], restDays: 2, strides: 7, thresholdShort: 13, thresholdFull: 17, intervals: 17 },
};

/** Post-race recovery (docs/decisions/fartlek-post-race-recovery.md). An injury guard: not in TUNE. */
export const RECOVERY = {
  /** Races shorter than this get no recovery weeks. Buckets: < `halfFromKm` 10k, < `marathonFromKm` half, else marathon. */
  minKm: 10, halfFromKm: 15, marathonFromKm: 30,
  /** Long run of a recovery week: this share of the week's km, never over `longMaxKm`, never under NEXT.easyMinKm. */
  longShare: 0.3, longMaxKm: 16,
  /** How far back a race can be and still give recovery weeks (the longest row's weeks). */
  lookbackDays: 28,
  A: RECOVERY_A,
  B: RECOVERY_B,
} as const;

/** The bucket of a race distance; null under RECOVERY.minKm. */
export const recoveryBucket = (km: number): RecoveryBucket | null =>
  km < RECOVERY.minKm ? null : km < RECOVERY.halfFromKm ? "10k" : km < RECOVERY.marathonFromKm ? "half" : "marathon";

/** The row for a race; null for a C race or one under 10 km. */
export function recoveryRow(r: Pick<RecoveryRace, "distanceKm"> & { priority: string }): RecoveryRow | null {
  const b = recoveryBucket(r.distanceKm);
  return b && (r.priority === "A" || r.priority === "B") ? RECOVERY[r.priority][b] : null;
}

/**
 * Which recovery week a plan week is: the one holding the week's middle day (weekStart + 3). Recovery week k covers
 * days 7k+1 .. 7k+7 after the race. Never negative (a week that holds the race reads 0).
 */
export const recoveryWeekOf = (raceDate: ISODate, weekStart: ISODate) =>
  Math.max(0, Math.floor((daysBetween(raceDate, weekStart) + 2) / 7));

/** "recovery" for each of `weeks` weeks from `startWeek` still inside the race's recovery, else null (left to the caller). */
export function recoveryRoles(rec: Pick<RecoveryRace, "date" | "distanceKm"> & { priority: string }, startWeek: ISODate, weeks: number): (WeekRole | null)[] {
  const row = recoveryRow(rec);
  return Array.from({ length: weeks }, (_, i) => {
    const ws = addDays(startWeek, i * 7);
    return row && ws > rec.date && recoveryWeekOf(rec.date, ws) < row.weeks ? "recovery" : null;
  });
}

/** Recovery weeks first (a race week inside them stays a race week, a taper week becomes recovery); the rest as given, or build. */
export function withRecovery(roles: WeekRole[] | null, rec: (WeekRole | null)[]): WeekRole[] | null {
  if (!rec.some(Boolean)) return roles;
  const n = Math.max(rec.length, roles?.length ?? 0);
  return Array.from({ length: n }, (_, i) => {
    const r = rec[i];
    return r && roles?.[i] !== "race" ? r : roles?.[i] ?? "build";
  });
}

/**
 * No lighter week right after a race week or a recovery week (docs/decisions/fartlek-marathon-long-run-plan.md): the race and its
 * recovery were the easing, and a third easy week in a row only takes from the build. `before` is the role of the week before the first.
 */
export function noLighterAfterRace(roles: WeekRole[], before: WeekRole | null = null): WeekRole[] {
  return roles.map((r, i) => {
    const prev = i > 0 ? roles[i - 1] : before;
    return r === "lighter" && (prev === "race" || prev === "recovery") ? "build" : r;
  });
}

/**
 * The form (% of fitness) a build week may reach before the block is too hard: `COACH.floor`, or for a runner who
 * starts near it, `BLOCK.fit.slack` points deeper than where they start. A floor measured from zero is a cliff
 * for someone already tired from the week before: a block that digs 3 points deeper would be cut to key sessions only.
 */
export const floorFor = (seed: Pick<BlockSeed, "ctl" | "atl" | "longShareFrom" | "raceDate" | "raceKind"> & Partial<BlockSeed>) => {
  // The same share as everywhere else (`formPct`: fitness under 40 counts as 40), or a low fitness reads as a deep start.
  const start = seed.ctl > 0 ? formPct(seed.ctl - seed.atl, seed.ctl) : 0;
  // A race plan's build weeks may go deeper (docs/decisions/fartlek-peak-line.md): a steady climb of 6–8 % a build week with lighter
  // weeks between sits at about −30 to −35 % at the end of a week, so −30 % would stop any climb.
  const floor = (seed.longShareFrom || seed.raceDate || seed.raceKind ? RACE_PLAN.buildFloor : COACH.floor) + activeGuards().floorShift;
  // A block that starts with a week that rests (a lighter, away, taper, race or recovery week) is no longer tired when it builds:
  // the slack for a tired start would let a run of blocks, each starting where the last ended, dig a little deeper every time
  // (the stress test found the runner away every fourth weekend ending build weeks at −44 % in a race plan, docs/decisions/
  // fartlek-training-styles.md).
  const rests = seed.weeks != null && seed.startWeek != null && roleOf(seed as BlockSeed, 0) !== "build";
  return rests ? floor : Math.min(floor, start - BLOCK.fit.slack);
};

/** Evaluate the weeks in a chain: each starts with the fitness, fatigue and km window the one before left. */
export function evaluateBlock(seed: BlockSeed, planned: SuggestItem[][]): BlockEval {
  // The runs already done in the first week count in the load and the km, like the sessions ahead.
  const weeks = planned.map((items, i) => withDone(seed, i, items));
  let ctl = seed.ctl, atl = seed.atl, hardBefore = seed.hardBefore, longest = seed.longestKm;
  const window = [...seed.kmBefore];
  const out: BlockWeekEval[] = [];
  weeks.forEach((items, i) => {
    const ws = weekSeedOf(seed, i, ctl, atl, window, hardBefore, longest);
    const e = evaluate(ws, items);
    longest = Math.max(longest, ...items.filter(isRun).map((it) => it.km));
    out.push({ ...e, weekStart: ws.weekStart, lighter: isLighter(seed, i), role: roleOf(seed, i) });
    ctl = e.ctl; atl = e.atl; window.push(e.km);
    const last = addDays(ws.weekStart, 6);
    hardBefore = items.some((it) => it.date === last && (it.type === "threshold" || it.type === "long"));
  });
  const build = out.filter((w) => w.role === "build");
  // Judged on the form at the end of the week (docs/decisions/fartlek-peak-line.md): the dip the day after a long run is expected.
  const deepestW = build.reduce<BlockWeekEval | null>((m, w) => (!m || w.formPct < m.formPct ? w : m), null);
  const deepest = deepestW ? { weekStart: deepestW.weekStart, form: deepestW.form, formPct: deepestW.formPct } : null;
  // The ramp flags a build week, unless the week stays within the proven tolerance (re-entry).
  const ramp = build.some((w) => (w.acwr ?? 0) > COACH.rampRisk + 0.005 && w.km > seed.tolerance.km + 0.05);
  const state: WeekState = !deepest ? "ok" : underFloor(deepest.formPct, floorFor(seed)) || ramp ? "over" : deepest.formPct > COACH.goal ? "under" : "ok";
  return { weeks: out, km: r1(out.reduce((s, w) => s + w.km, 0)), deepest, ctl: r1(ctl), ctlGain: r1(ctl - seed.ctl), state, race: raceDayForm(seed, weeks, out) };
}

/**
 * Form on race day: the weeks before the race week as evaluated, then the race week day by day up to the day before
 * the race (form on a day is the day before's fitness − fatigue). Null without a race in the weeks.
 */
function raceDayForm(seed: BlockSeed, weeks: SuggestItem[][], ev: BlockWeekEval[]): BlockEval["race"] {
  const race = seed.race;
  if (!race) return null;
  const i = Math.floor(daysBetween(seed.startWeek, race.date) / 7);
  if (i < 0 || i >= weeks.length) return null;
  let ctl = i > 0 ? ev[i - 1].ctl : seed.ctl, atl = i > 0 ? ev[i - 1].atl : seed.atl;
  const ws = addDays(seed.startWeek, i * 7);
  const cross = crossLoadPerDay(seed.crossMin);
  for (let d = ws; d < race.date; d = addDays(d, 1)) {
    const load = weeks[i].filter((it) => it.date === d).reduce((s, it) => plusLoad(s, itemLoad({ type: it.type, km: it.km, durationMin: it.durationMin, steps: it.steps }, seed.threshold)), cross);
    ({ ctl, atl } = stepLoad(ctl, atl, load));
  }
  const form = ctl - atl;
  // In % of fitness as every other form band (`formPct`, docs/decisions/fartlek-form-relative.md); `form` keeps the points.
  return { date: race.date, form: r1(form), formPct: r1(formPct(form, ctl)) };
}

export interface Volume { km: number; cap: number; reentry: boolean; lighter: boolean; role: WeekRole;
  /** A key-sessions week (docs/decisions/fartlek-life-calendar.md): the km the week would have had, which its long run and quality session are sized from. */
  fullKm?: number;
  /** The lighter week right before an A race's taper: a small step down (`TUNE.lighter.beforeTaper`) in km and in the long run. */
  preTaper?: boolean }

/**
 * Km per week at `scale`. A build week aims at the tolerated km times its place on `TUNE.ramp` (low first, high
 * last), held to its safe cap (each cap from the weeks before it, planned ones included); a lighter week keeps
 * `TUNE.lighter.volume` of the week before. `fixed` are weeks already decided: they keep their km, and the caps after
 * them follow from those.
 */
export function volumes(seed: BlockSeed, scale: number, given: number[] = []): Volume[] {
  const fixed = Array.from({ length: seed.weeks }, (_, i) => given[i] ?? seed.fixedKm?.[i] ?? undefined);
  const window = [...seed.kmBefore];
  const noHistory = !window.some((k) => k > 0);
  const buildWeeks = Array.from({ length: seed.weeks }, (_, i) => i).filter((i) => isBuild(seed, i)).length;
  const startKm = seed.startKm ?? NEXT.startKm;
  const anchor = Math.max(seed.anchorKm ?? seed.tolerance.km, noHistory ? startKm : NEXT.startKm);
  const out: Volume[] = [];
  const track = trackOf(seed);
  let built = 0;
  // After a B race's recovery a build week may return to the level before the race as re-entry (+30 %, the ramp guard), not at
  // the careful +10 % from the recovery weeks (docs/decisions/fartlek-marathon-long-run-plan.md). 0 = no such recovery behind.
  let backToKm = 0;
  // The last week with nothing away: what a heavy week is a share of (docs/decisions/fartlek-life-calendar.md).
  let level = window.at(-1) ?? 0;
  for (let i = 0; i < seed.weeks; i++) {
    const role = roleOf(seed, i);
    const lighter = role !== "build";
    let v: Volume;
    if (role === "taper" || role === "race") {
      // A share of the peak: the biggest build week planned (or run) before it. A B race week keeps a share of a normal week.
      const peak = Math.max(0, ...out.filter((x) => x.role === "build").map((x) => x.km), ...(out.some((x) => x.role === "build") ? [] : window.slice(-3)));
      const last = out.at(-1);
      const prev = last ? last.fullKm ?? last.km : window.at(-1) ?? 0;
      // A race week is an A race week only when it holds an A `seed.race`; any other race week (a B race, an other race) keeps a share of a normal week.
      const ws = addDays(seed.startWeek, i * 7);
      const aWeek = role === "race" && seed.race?.priority === "A" && seed.race.date >= ws && seed.race.date <= addDays(ws, 6);
      const share = role === "taper" ? seed.taper?.first ?? tune().taper.first
        : aWeek ? seed.taper?.race ?? tune().taper.race : tune().taper.bRace;
      const base = role === "race" && !aWeek ? prev : peak;
      // A taper week is always a step down from the week before it (`TAPER.stepDown`): the lighter week before the taper may be
      // under the taper's share of the peak, and a taper week as long as it would only make a plateau.
      const km = role === "taper" && last ? Math.min(base * share, prev * TAPER.stepDown) : base * share;
      v = { km: fixed[i] ?? floorHalf(km), cap: base, reentry: false, lighter, role };
    } else if (role === "recovery" && seed.recovery && recoveryRow(seed.recovery)) {
      // A fixed share of the pre-race peak: never fitted, ramped or held to the week cap (docs/decisions/fartlek-post-race-recovery.md).
      const row = recoveryRow(seed.recovery)!;
      const k = Math.min(recoveryWeekOf(seed.recovery.date, addDays(seed.startWeek, i * 7)), row.volume.length - 1);
      // The pre-race peak: a build week planned before it (a re-plan with the race inside), else the run peak, else the tolerance.
      const plannedPeak = Math.max(0, ...out.filter((x) => x.role === "build").map((x) => x.km));
      const peak = plannedPeak || seed.recovery.peakKm || seed.tolerance.peakKm || Math.max(0, ...window.slice(-3));
      v = { km: fixed[i] ?? floorHalf(peak * row.volume[k]), cap: peak, reentry: false, lighter, role };
      if (seed.recovery.priority === "B") backToKm = peak;
    } else if (lighter) {
      const last = out.at(-1);
      const before = last ? last.fullKm ?? last.km : window.at(-1) ?? 0;
      // A lighter first week after one big week (more than 30 % over the tolerated level) eases from the level, not from the spike.
      const tol = seed.tolerance.km;
      const prev = !last && tol > 0 && before > tol * 1.3 ? tol : before;
      // The lighter week right before the taper is a small step down: the taper itself does the resting (docs/decisions/fartlek-peak-week.md).
      // The taper may be in the next block (a block ends in this week), so it is the race's date that tells.
      const raceDate = seed.race?.priority === "A" ? seed.race.date : seed.raceDate ?? seed.track?.raceDate ?? seed.phase?.race.date;
      const preTaper = role === "lighter" && ((i + 1 < seed.weeks && roleOf(seed, i + 1) === "taper") || (!!raceDate && wipOf(addDays(seed.startWeek, i * 7), raceDate) === TAPER.weeks + 1));
      v = { km: fixed[i] ?? floorHalf(prev * (preTaper ? tune().lighter.beforeTaper : tune().lighter.volume)), cap: prev, reentry: false, lighter, role, ...(preTaper ? { preTaper } : {}) };
    } else {
      // A build or specific week of an A marathon's plan grows faster (docs/decisions/fartlek-marathon-weekly-growth.md): its
      // looser cap is also its aim, so the block climbs every build week instead of 10 % over the whole block. Base weeks don't.
      const marathonBuild = !!seed.track && !!seed.longShareFrom && addDays(seed.startWeek, i * 7) >= seed.longShareFrom;
      const tolKm = Math.max(seed.tolerance.km, backToKm);
      const grown = noHistory && !out.length ? { cap: startKm, reentry: false } : marathonBuild ? marathonWeekCap(window, tolKm) : blockWeekCap(window, tolKm);
      // A marathon's week at a long-run target may go back to the level it had before a lighter week (no more than that): the mean of
      // the three weeks would otherwise keep it a little under, and the long run it carries a little short of its target.
      const wip = seed.track ? wipOf(addDays(seed.startWeek, i * 7), seed.track.raceDate) : 0;
      const carry = track ? track.carryKm(wip) : 0;
      const back = track?.at(wip) && track.lighter(wip + 1) ? window.at(-2) ?? 0 : 0;
      const { cap, reentry } = back > grown.cap ? { cap: back, reentry: grown.reentry } : grown;
      // Where this build week sits on the ramp: 0 = first, 1 = last (a lone build week sits in the middle).
      const at = buildWeeks > 1 ? built / (buildWeeks - 1) : 0.5;
      // A marathon's week on the track grows toward the km that carry its long run (and the runs after it), never past the caps below.
      // At low volume the ramp's 5–10 % is a km or two: each build week may climb `NEXT.lowStepKm` instead (docs/decisions/fartlek-low-volume-growth.md).
      const step = anchor < NEXT.lowVolumeKm ? anchor + NEXT.lowStepKm * built : 0;
      // A race plan's build week climbs one steady line toward the peak (docs/decisions/fartlek-peak-line.md): `TUNE.ramp.week` over
      // the last build week, planned or run, across lighter weeks and blocks, so each block starts where the last one's line ended.
      const inPlan = !!seed.longShareFrom || !!seed.raceDate || !!seed.raceKind;
      const lastBuild = (() => { for (let k = out.length - 1; k >= 0; k--) if (out[k].role === "build") return out[k].fullKm ?? out[k].km; return anchor; })();
      // The line stops `RACE_PLAN.lineTop` over the proven peak week when the plan started: 20 % of it, or 30 km less a tenth of
      // it, whichever is more (40 km → +26, 100 → +20, 130 → +26): a seasoned runner peaks 15–25 % over what they have run, a
      // low-volume one may climb further. It holds there, never pulls a week down.
      const proven = seed.planPeakKm || Math.max(seed.tolerance.peakKm || 0, seed.tolerance.km);
      const planTop = proven > 0 ? proven + Math.max(proven * RACE_PLAN.lineTop.share, RACE_PLAN.lineTop.km - proven * RACE_PLAN.lineTop.less) : Infinity;
      // Weeks the runner has run may raise the top (`RACE_PLAN.lineRaise`, docs/decisions/fartlek-backward-line.md): only run weeks
      // count, so a plan can't raise its own ceiling, and less the higher the runner started.
      const R = RACE_PLAN.lineRaise;
      const raised = seed.runPeakKm ? Math.min(seed.runPeakKm * R.share, planTop * (1 + R.most * Math.max(0, 1 - proven / R.endsKm))) : 0;
      const lineTop = Math.max(planTop, raised, lastBuild);
      // Planned back from the race: the climb to the top is spread over the build weeks left until `lineBack.wip` weeks out, so
      // a long plan starts calm and peaks late instead of reaching the top months early and holding it.
      const raceAt = seed.raceDate ?? seed.track?.raceDate ?? (seed.race?.priority === "A" ? seed.race.date : null);
      const left = raceAt ? (wipOf(addDays(seed.startWeek, i * 7), raceAt) - RACE_PLAN.lineBack.wip) * RACE_PLAN.lineBack.buildShare : 0;
      const even = left >= 1 && Number.isFinite(lineTop) ? lastBuild + Math.max(0, lineTop - lastBuild) / left : Infinity;
      const line = inPlan ? Math.min(lastBuild * (1 + tune().ramp.week), even, lineTop) : 0;
      // A marathon's week may still go above the line to carry a long-run target (`carry`), never past the caps below.
      const aim = Math.max(inPlan ? line : marathonBuild ? cap : anchor * (tune().ramp.from + (tune().ramp.to - tune().ramp.from) * at), carry, step) * scale;
      // The first week is never bigger than the week button's suggestion: after a jump that one backs off.
      const first = (i === 0 ? Math.min(seed.firstWeekMax ?? Infinity, seed.backKm ?? Infinity) : Infinity);
      // Back after a known stop of more than a week (docs/decisions/fartlek-life-calendar.md): as after a break.
      const backAway = seed.away?.[i]?.back ? floorHalf(RACE_PLAN.back.share * anchor) : Infinity;
      // The runner's own cap for the race holds every build week (a lower ceiling, never a higher one).
      const top = Math.min(first, backAway, seed.capKm ?? Infinity);
      v = { km: fixed[i] ?? floorHalf(Math.min(cap, aim, top)), cap: r1(Math.min(cap, top)), reentry, lighter, role };
      built++;
    }
    // A week with known absence holds no more than its share (docs/decisions/fartlek-life-calendar.md).
    if (fixed[i] == null && seed.away?.[i]) v = { ...v, km: awayKm(v.km, role, level, seed.away[i], tune().lighter.volume), ...(seed.away[i]!.keyOnly ? { fullKm: v.km } : {}) };
    // A key-sessions week given its km (fitted, or the runner's own target) is that many km of key sessions.
    else if (seed.away?.[i]?.keyOnly) v = { ...v, fullKm: floorHalf(v.km / AWAY.keyShare) };
    if (!seed.away?.[i] || seed.away[i]!.keyOnly) level = v.fullKm ?? v.km;
    out.push(v);
    // The weeks after a first week started from today grow from what that week comes to, not from its target.
    // A key-sessions week counts as the week it would have been: it kept the work, only the easy km went (docs/decisions/fartlek-life-calendar.md).
    window.push(i === 0 && seed.done?.weekKm != null ? seed.done.weekKm : v.fullKm ?? v.km);
  }
  return out;
}

/** The block's km per week without sessions: the race plan's cheap projection (docs/decisions/fartlek-race-plan-skeleton.md). */
export const projectVolumes = (seed: BlockSeed) => volumes(seed, 1);

/* ---------- The long run's guards (step 3) ---------- */

/**
 * The long run's most share of the week by run days (3 → 45 %, 4 → 40 %, 5 and more → 35 %), from `fromKm` a week; `key`: what a
 * style may ask for at most (a week on the marathon's long-run track or right before the taper, docs/decisions/fartlek-volume-doubles.md).
 */
export const LONG_DAY_SHARE = Object.assign(
  (days: number, weekKm = Infinity) => {
    if (days <= 3) return 0.45;
    if (days === 4) return 0.4;
    // Five days or more: 40 % up to `fiveFrom.km`, falling in a straight line to 35 % at `fiveFrom.fullKm`
    // (docs/decisions/fartlek-shakeout.md). Under about 50 km a week needs only four run days (`TUNE.daysFromKm`),
    // so a fifth day spreads the easy km; it shouldn't also cut the long run.
    const f = LONG_DAY_SHARE_FIVE;
    return 0.4 - 0.05 * Math.min(1, Math.max(0, (weekKm - f.km) / (f.fullKm - f.km)));
  },
  { key: 0.5, fromKm: 30, small: { km: 15, share: 0.5 } },
);

/** A recovery week's long run (docs/decisions/fartlek-post-race-recovery.md): a share of the week, never over `RECOVERY.longMaxKm`. */
export const recoveryLongKm = (weekKm: number) => Math.max(NEXT.easyMinKm, Math.min(RECOVERY.longMaxKm, floorHalf(weekKm * RECOVERY.longShare)));

/** Where five or more run days start taking the long run's share down from 40 % (`km`) and reach 35 % (`fullKm`). */
export const LONG_DAY_SHARE_FIVE = { km: 45, fullKm: 55 } as const;

/**
 * The governor's last word on a week's long run: at most a share of the week that falls with the run days (about 45 % on three
 * days, 35 % on five or more from 55 km, 40 % under 45 km), or what the style asks for (`asked`) up to `LONG_DAY_SHARE.key`; the long run shrinks with a lower
 * week instead of holding a longest run from a bigger one. Under `LONG_DAY_SHARE.fromKm` the share rises toward `small.share`;
 * a recovery week has its own. None on a week away with no long-run day.
 */
export function guardLongKm(km: number | null, w: { recovery: boolean; build?: boolean; fullKm: number; runDays: number; asked: number; away: AwayWeek | null }): number | null {
  if (km != null && !w.recovery) {
    const most = Math.max(LONG_DAY_SHARE(w.runDays, w.fullKm), Math.min(w.asked, LONG_DAY_SHARE.key));
    // Under `fromKm` the share may rise in a straight line to `small.share` at `small.km`: a small week's long run is a bigger part
    // of it, but never most of it. Before, nothing held it there, so after a near-empty week a long run held at the longest of 30
    // days could be bigger than the whole week (the stress test: a 24.5 km long run in a 22 km week), and a 26 km week could
    // have a longer long run than a 33 km one.
    const S = LONG_DAY_SHARE.small;
    // A lighter, taper or race week under `fromKm` holds its long run to its own share of the week, and to half of it at most.
    const share = w.fullKm >= LONG_DAY_SHARE.fromKm || w.build === false ? (w.fullKm >= LONG_DAY_SHARE.fromKm ? most : S.share)
      : Math.max(most, most + (S.share - most) * Math.min(1, (LONG_DAY_SHARE.fromKm - w.fullKm) / (LONG_DAY_SHARE.fromKm - S.km)));
    // Rounded down in a small week, where half a km is a big part of it; to the nearest half km as before from `fromKm`.
    const at = w.fullKm * share * 2;
    km = Math.min(km, Math.max(NEXT.easyMinKm, (w.fullKm >= LONG_DAY_SHARE.fromKm ? Math.round(at) : Math.floor(at)) / 2));
  }
  return w.away && w.away.longRunDay == null ? null : km;
}
