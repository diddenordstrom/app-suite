import { addDays, daysBetween, weekday, type ISODate } from "./dates";
import { COACH } from "./coach";
import { type Went, spiceWeek, daysAdvice, extraDaysOf, isTimed, type ExtraDays, type BackoffWhy, daysOf, type Shape as WeekShape, growthBase, longRun, NEXT, spikeMax, thresholdReps, whyOf, withinQuality, secondFromKm, thirdFromKm, subRungOf, shortRungOf, rungIndex, type PastWeek, type Suggestion, type SuggestItem, type Thr, type Try, type TryId, type WeekEval, type WeekSeed, type WeekState } from "./nextweek";
import { stridesOf, type StepRefs } from "./steps";
import type { Threshold } from "./types";
import { TAPER, tune } from "./tuning";
import { phaseWeekFor } from "./blueprints";
import { phaseWarnings, RACE_PHASE, type PhaseSeed, type PhaseWarnings } from "./racephase";
import { FORM, formPct, underFloor } from "./load";
import { awayRoles, type AwayWeek } from "./away";
import { longTrack, wipOf, type LongTrack, type OtherRun } from "./raceplan";
import { floorHalf, r1 } from "./num";
import { build, progressOf, qualityWeek, styleLong } from "./distribute";
import { activeGuards, QUALITY_FROM_KM, roomBesideLong } from "./guards";
import { activeStyle } from "./style";
import { guardLongKm, recoveryLongKm, BLOCK, evaluateBlock, floorFor, recoveryRoles, recoveryRow, volumes, type RecoveryRace, type RecoveryRow, type Tolerance, type WeekRole } from "./governor";

// The volume side lives in the governor (docs/decisions/fartlek-training-styles.md, step 2); re-exported so callers are unchanged.
export {
  BLOCK, blockWeekCap, engineWeekCap, evaluateBlock, floorFor, LONG_DAY_SHARE, noLighterAfterRace, projectVolumes, RECOVERY, recoveryBucket, recoveryRoles,
  recoveryRow, recoveryWeekOf, tolerance, withRecovery, type RecoveryBucket, type RecoveryRace, type RecoveryRow, type Tolerance, type Volume, type WeekRole,
} from "./governor";

/*
 * "Föreslå block" (docs/decisions/fartlek-block-goals.md): plan a 2–4 week block as a whole, with a km goal,
 * and re-plan what is left of it toward the goal after a week went differently. The weekly cap comes from
 * what the runner has shown they tolerate (re-entry up to a recent peak week is faster than +10 %), and the
 * block is judged on its deepest build week. Weeks are built with the week engine
 * (nextweek.ts), key sessions first, and evaluated in a chain, each week starting where the one before ended:
 * the long run steps up from the longest run before it and the threshold session climbs its ladder.
 * Pure: the server gathers the seed, the client evaluates edits live from it.
 */

export interface BlockSeed {
  /** Weekly km to start from without any history: the runner profile's (shared/profile.ts), else `NEXT.startKm`. */
  startKm?: number;
  /** The first week to plan: the block's start, or the first week not started when re-planning. */
  startWeek: ISODate;
  weeks: number;
  /** Fitness and fatigue at the end of the day before `startWeek`. */
  ctl: number;
  atl: number;
  /** Run km of the 3 weeks before `startWeek`, oldest first. */
  kmBefore: number[];
  /** Up to 6 weeks before, for the charts. */
  past: PastWeek[];
  tolerance: Tolerance;
  runDays: number[];
  longRunDay: number;
  /** The day the week's threshold session goes on (settings `qualityDay`); null or absent = the run day furthest from the hard days. */
  qualityDay?: number | null;
  threshold: Threshold | null;
  refs: StepRefs;
  crossMin: number;
  /** Gym and other-sport days (docs/decisions/fartlek-gym-cross-days.md); `runDays` already leaves them out. */
  extra?: ExtraDays | null;
  /** End with a lighter week (blocks of 3+ weeks). */
  lighterLast: boolean;
  /** Km to aim for over these weeks; null = as much as is safe. */
  goalKm: number | null;
  /** A lighter week before the block (asked for, or form is heavy): the first week is lighter. */
  lighterFirst?: boolean;
  /** Why the first week is lighter (see `BackoffWhy`); "light" when the caller asked for a lighter start (a pause). */
  lighterFirstWhy?: BackoffWhy | "light" | null;
  /** Build weeks already behind (re-plan): decides whether the last week is the lighter one. */
  buildWeeksDone: number;
  hardBefore: boolean;
  /** As in the week seed: the longest run of the 30 days before `startWeek`, the threshold rung, the faster finish's pace. */
  longestKm: number;
  rung: number;
  /** The undertröskel ladder's rung (after the last undertröskel session that wasn't skipped); 0 = none yet. */
  subRung?: number;
  /** Step 3's short undertröskel ladder's rung, the same way. */
  shortRung?: number;
  tempoPace: number | null;
  /** Most km the first week may have: what the same engine plans for that week alone (set by `suggestBlock`). */
  firstWeekMax?: number | null;
  /** Weeks whose size the runner has decided (their own weekly target): built at that km, never fitted. */
  fixedKm?: (number | null)[];
  /** Which weeks are lighter, decided by the runner (the rhythm picked, or a week's type changed in the editor): replaces the rule in `isLighter`. */
  lighterWeeks?: boolean[];
  /** Every week's role, when a race decides them (`raceRoles`) or the runner set them in the editor: replaces `lighterWeeks` and the rule. */
  roles?: WeekRole[];
  /** The A or B race the weeks lead to (race planning, docs/decisions/fartlek-race-blocks.md). */
  race?: { date: ISODate; priority: "A" | "B" } | null;
  /** The A race the weeks count back to when it is not in them (a road's chunk before the taper): tells the lighter week 3 weeks out. */
  raceDate?: ISODate;
  /** The plan race's distance kind, when a race plan decides the weeks (a half's long run has its own ceiling). */
  raceKind?: "marathon" | "half";
  /** The next A marathon or half when it is beyond its plan window: a half's long-run ceiling holds in the blocks before its plan too. */
  farRaceKind?: "marathon" | "half";
  /** The proven peak week when the race plan started: where the line's top is measured from (`RACE_PLAN.lineTop`). */
  planPeakKm?: number;
  /** The best week actually run (planned weeks left out), which may raise the race plan's line top (`RACE_PLAN.lineRaise`). */
  runPeakKm?: number;
  /** The race the first weeks recover from, or a race inside the weeks whose days after it are gated. */
  recovery?: RecoveryRace | null;
  /** The taper's depth, as shares of the peak week (first taper week, race week); set by the search in `suggestBlock`. */
  taper?: { first: number; race: number };
  /** The race-specific phase, when an A marathon or half is within 8 weeks of one of the weeks. */
  phase?: PhaseSeed;
  /** Where a race plan's chunk ramps from (docs/decisions/fartlek-race-plan-skeleton.md); default tolerance.km. Never raises a cap. */
  anchorKm?: number;
  /** After a break of 8+ days: the first build week is at most this many km (RACE_PLAN.back). */
  backKm?: number | null;
  /** Other races in the weeks (B races, A races other than `race`): each week holding one is a B race week. */
  otherRaces?: { date: ISODate; distanceKm?: number }[];
  /** C races in the weeks (docs/decisions/fartlek-phased-road.md, step 7): each is the week's key session; no taper, no recovery. */
  cRaces?: { date: ISODate; distanceKm: number }[];
  /**
   * A marathon plan's long-run track (RACE_PLAN.track): the race and the other races on its road, so each week knows whether it
   * is on the track, what its long run is aimed at and how many km carry it. Absent: no track (a half, a block outside a plan).
   */
  track?: { raceDate: ISODate; others: OtherRun[]; heavy?: ISODate[] } | null;
  /** A marathon plan's build phase starts this week: build weeks from it may give the long run RACE_PLAN.marathonLongShare. */
  longShareFrom?: ISODate | null;
  /** An A race plan's first build week, marathon or half (docs/decisions/fartlek-phased-road.md, step 5): VO2 every other build week from here, base rotation before it. */
  buildFrom?: ISODate | null;
  /** Base rotates its quality (`BASE_ROTATION`): set by the app for every runner; left out, the ladder alone (the engine's own tests). */
  rotate?: boolean;
  /** The runner's cap on a build week's km for the race the weeks lead to (docs/decisions/fartlek-long-run-ceiling.md). */
  capKm?: number | null;
  /**
   * A block started in the running week, from today (docs/decisions/fartlek-skapa-block.md): the first week's days before
   * `before` are over, and `items` is what was run on them (easy runs of the km run). The first week keeps its whole-week
   * target; its sessions go on the days that are left (what was not run is not made up), never past the target less what
   * was run; the evaluation counts the runs. `weekKm`: what the week then comes to (run + planned), which the caps of the
   * weeks after it grow from (set by `suggestBlock`; null = its target).
   */
  done?: { before: ISODate; items: SuggestItem[]; weekKm?: number | null } | null;
  /** Known absence per week (docs/decisions/fartlek-life-calendar.md): what each week can hold; null where nothing is away. Set with `withAway`. */
  away?: (AwayWeek | null)[];
}

/**
 * Known absence in the seed's weeks (docs/decisions/fartlek-life-calendar.md): the weeks, and the roles moved around heavy weeks
 * (`awayRoles`). `heavyBefore`: the week before the first was a heavy week that was lighter; `heavyAfter`: the week after the last is heavy.
 */
export function withAway(seed: BlockSeed, away: (AwayWeek | null)[], heavyBefore = false, heavyAfter = false): BlockSeed {
  if (!away.some(Boolean) && !heavyBefore && !heavyAfter) return seed;
  const roles = Array.from({ length: seed.weeks }, (_, i) => roleOf(seed, i));
  const moved = awayRoles(roles, away.map((a) => !!a?.heavy), heavyBefore, heavyAfter);
  return { ...seed, away, ...(moved.some((r, i) => r !== roles[i]) || seed.roles ? { roles: moved } : {}) };
}

/** Run km already run in the first week of a block started from today. */
export const doneKmOf = (seed: Pick<BlockSeed, "done">) => r1((seed.done?.items ?? []).filter(isRun).reduce((s, it) => s + it.km, 0));

/** A week's items with what was run on its days that are over (the first week of a block started from today). */
export const withDone = (seed: BlockSeed, i: number, items: SuggestItem[]): SuggestItem[] =>
  i === 0 && seed.done ? [...seed.done.items, ...items.filter((it) => it.date >= seed.done!.before)].sort((a, b) => a.date.localeCompare(b.date)) : items;

export interface PlannedWeek { weekStart: ISODate; lighter: boolean; role: WeekRole; reentry: boolean; cap: number; /** The km the week was asked to have (its sessions may add up to less when the days can't hold them). */ targetKm: number; items: SuggestItem[];
  /** Key sessions the week dropped by the priority list, and why (`Went`); left out when none went. */
  went?: Went }

export interface BlockWeekEval extends WeekEval { weekStart: ISODate; lighter: boolean; role: WeekRole }
export interface BlockEval {
  weeks: BlockWeekEval[];
  km: number;
  /** The deepest build week: its lowest daily form (the day after it included). */
  deepest: { weekStart: ISODate; form: number; formPct: number } | null;
  /** Fitness at the end of the block, and how much it grew. */
  ctl: number;
  ctlGain: number;
  state: WeekState;
  /** Form on race day (yesterday's fitness − fatigue, as on the plan page) when the weeks lead to a race. */
  race: { date: ISODate; form: number; formPct: number } | null;
}

export type BlockTryId = "read" | "start" | "volume" | "goal" | "lighter" | "tempo" | "second" | "cross" | "taper" | "entry" | "recover";
export interface BlockTry { id: BlockTryId; form: number | null; state: WeekState | "skip" | "info"; params: Record<string, number | string> }
export interface BlockSuggestion {
  weeks: PlannedWeek[];
  eval: BlockEval;
  tries: BlockTry[];
  chosen: BlockTryId;
  /** What the weeks add up to, and how far that falls short of the goal asked for (0 when it fits). */
  goalKm: number;
  shortBy: number;
  /** What the race-specific phase warns about; null outside a phase. */
  phaseWarnings: PhaseWarnings | null;
}

export const isRun = (it: SuggestItem) => !isTimed(it.type);

/** The week engine's seed for week `i`, starting from where the weeks before it ended. */
export function weekSeedOf(seed: BlockSeed, i: number, ctl: number, atl: number, kmBefore: number[], hardBefore: boolean, longestKm = seed.longestKm): WeekSeed {
  return {
    weekStart: addDays(seed.startWeek, i * 7), ctl, atl, kmBefore: kmBefore.slice(-3), past: [],
    runDays: seed.runDays, longRunDay: seed.longRunDay, qualityDay: seed.qualityDay ?? null, threshold: seed.threshold, refs: seed.refs,
    crossMin: seed.crossMin, extra: seed.extra ?? null, targetKm: null, backoff: false, hardBefore,
    longestKm, rung: seed.rung, subRung: seed.subRung, shortRung: seed.shortRung, tempoPace: seed.tempoPace, toleranceKm: seed.tolerance.km,
    ...(seed.phase ? { phase: seed.phase } : {}),
  };
}

/** The last week is lighter in a block of 3+ weeks; re-planning a block's last week or two keeps it so. */
/**
 * The lighter weeks: the first when one is due before the block (`lighterFirst`, the same rule as "Föreslå
 * veckan"), and the last in a block of 3+ weeks, unless the block began lighter and is too short for both.
 */
export const isLighter = (seed: BlockSeed, i: number) =>
  seed.roles ? seed.roles[i] === "lighter"
  : seed.lighterWeeks ? !!seed.lighterWeeks[i]
  : (!!seed.lighterFirst && i === 0)
  || (seed.lighterLast && i === seed.weeks - 1 && i > 0 && !(seed.lighterFirst && seed.weeks < 5)
    && (seed.weeks >= 3 || (seed.buildWeeksDone > 0 && seed.weeks + seed.buildWeeksDone >= 3)));

/** A week's role: as decided (`roles`), else build or lighter by the rule. */
export const roleOf = (seed: BlockSeed, i: number): WeekRole => seed.roles?.[i] ?? (isLighter(seed, i) ? "lighter" : "build");
export const isBuild = (seed: BlockSeed, i: number) => roleOf(seed, i) === "build";

/* ---------- Race planning: roles and blocks counted back from the race ---------- */

/** A block of a race plan: its length and what it is (counted back from the race, docs/decisions/fartlek-race-blocks.md). */
export interface RaceChunk { weeks: number; kind: "inPhase" | "build" | "peak" | "taper"; roles: WeekRole[] }

/** The weeks of the 8-week template (taper and specific) and the block that leads into it: 10 weeks out and nearer. */
export const TEMPLATE_LEAD_WEEKS = 10;

/**
 * The blocks from the start week to an A race `weeks` away (the race week included), counted back from the race
 * (docs/decisions/fartlek-phased-road.md): the taper (0:2: the taper week and the race week, or the race week alone),
 * the form peak 3:1 (the lighter week 3 weeks out) and the block that starts 10 weeks out (3:1, the lighter week 7 out),
 * the same for every runner. Started inside them, the plan takes their last weeks (docs/decisions/fartlek-peak-week.md).
 * Before them the runner's own rhythm (3:1, careful 2:1), counted from the start week and not from the race, so a missed
 * week in base moves no lighter week; only the block or two before the one 10 weeks out are stretched or shortened to
 * land in phase (`beforeTemplate`).
 *
 * A B race before the block 10 weeks out (`bWips`: its weeks out, the A race week = 1) splits those weeks: the blocks up to it
 * are fitted the same way so its week is their last lighter week, and the weeks after it are fitted again to land in phase
 * (docs/decisions/fartlek-phased-road.md, 9). Its recovery counts inside the block after it. A B race inside the last 10 weeks
 * moves nothing: it takes that week's template session.
 */
export function raceChunks(weeks: number, careful = false, long = false, bWips: number[] = []): RaceChunk[] {
  const tail = Math.min(weeks, TEMPLATE_LEAD_WEEKS);
  const taperLen = Math.min(2, tail);
  const chunks: RaceChunk[] = [{ weeks: taperLen, kind: "taper", roles: taperLen >= 2 ? ["taper", "race"] : ["race"] }];
  let left = tail - taperLen;
  while (left >= 4) { chunks.unshift({ weeks: 4, kind: "build", roles: ["build", "build", "build", "lighter"] }); left -= 4; }
  if (left > 0) {
    // What is left, right before the taper when no block fits: no lighter week unless it has three weeks to build in.
    const roles: WeekRole[] = left === 1 || (left === 2 && chunks.length === 1) ? Array<WeekRole>(left).fill("build") : [...Array<WeekRole>(left - 1).fill("build"), "lighter"];
    chunks.unshift({ weeks: left, kind: "inPhase", roles });
  }
  // The form peak: the build block that ends in the lighter week before the taper.
  if (chunks.length > 1 && chunks[chunks.length - 2].kind === "build") chunks[chunks.length - 2].kind = "peak";
  if (weeks <= tail) return chunks;
  // The weeks before the template, cut after each B race week in them (its index from the start). A B race too close to the
  // start or to the B race before it for a block to end on it (1 or 2 weeks: never 1:1) is not fitted: its week is a race week
  // wherever it falls, as before.
  const before = weeks - tail;
  const cuts = [...new Set(bWips.map((w) => weeks - w).filter((i) => i >= 0 && i < before - 1))].sort((a, b) => a - b);
  let from = 0;
  const parts: RaceChunk[] = [];
  for (const i of [...cuts, before - 1]) {
    const part = beforeTemplate(i + 1 - from, careful, long);
    if (i < before - 1 && part.at(-1)!.roles.at(-1) !== "lighter") continue;
    parts.push(...part);
    from = i + 1;
  }
  const all = [...parts, ...chunks];
  // Build weeks no block could use build on into the block after them (at most 2 + 4 weeks, BLOCK.maxEditWeeks).
  for (let k = 0; k < all.length - 1; k++) {
    if (!all[k].roles.includes("lighter")) all.splice(k, 2, { weeks: all[k].weeks + all[k + 1].weeks, kind: all[k + 1].kind, roles: [...all[k].roles, ...all[k + 1].roles] });
  }
  return all;
}

/**
 * The blocks before the one that starts 10 weeks out: the runner's own rhythm (3:1, careful 2:1), then one or two
 * blocks (three if need be) that land in phase: 2:1, 3:1, or 4:1 when `long` (the runner is offered 4:1, `rhythmsFor`),
 * never for a careful runner, never 1:1. Of the splits that land, the one with the most build weeks (fewest blocks),
 * then the one that keeps the runner's rhythm longest. Weeks no split can use (1 or 2, or 5 with only 2:1 and 3:1) are
 * build weeks at the front (`raceChunks` puts them in the block after them), building on into the template (decided in
 * chat, 2026-12-20).
 */
export function beforeTemplate(weeks: number, careful = false, long = false): RaceChunk[] {
  const own = careful ? 3 : 4;
  const fit = !careful && long ? [5, 4, 3] : [4, 3];
  const block = (n: number, kind: RaceChunk["kind"]): RaceChunk => ({ weeks: n, kind, roles: [...Array<WeekRole>(n - 1).fill("build"), "lighter"] });
  // `n` weeks as `m` blocks of the fit lengths, longest first; null when they don't add up.
  const fills = (n: number, m: number): number[] | null => {
    if (m === 0) return n === 0 ? [] : null;
    for (const f of fit) if (f <= n) { const rest = fills(n - f, m - 1); if (rest) return [f, ...rest]; }
    return null;
  };
  for (let front = 0; front <= 2; front++) {
    for (const maxFit of [2, 3]) {
      let best: { own: number; fit: number[] } | null = null;
      for (let k = Math.floor((weeks - front) / own); k >= 0; k--) {
        const left = weeks - front - k * own;
        for (let m = 0; m <= maxFit; m++) {
          const f = fills(left, m);
          if (!f) continue;
          if (!best || k + f.length < best.own + best.fit.length) best = { own: k, fit: f };
          break;
        }
      }
      if (best) return [
        ...(front ? [{ weeks: front, kind: "inPhase" as const, roles: Array<WeekRole>(front).fill("build") }] : []),
        ...Array.from({ length: best.own }, () => block(own, "build")),
        ...best.fit.map((n) => block(n, "inPhase")),
      ];
    }
  }
  return [{ weeks, kind: "inPhase", roles: Array<WeekRole>(weeks).fill("build") }];
}

/**
 * Every week's role up to a race: an A race as `raceChunks`; a B race keeps the usual rhythm (a lighter week after
 * three builds) and only its own week is a race week, a mini-taper with no taper week before it. A tired start
 * makes a first build week lighter.
 */
export function raceRoles(weeks: number, priority: "A" | "B", lighterFirst = false, careful = false, long = false, bWips: number[] = []): WeekRole[] {
  // A B race lands on a lighter week (docs/decisions/fartlek-phased-road.md, step 7): the blocks up to it are fitted as before the
  // template, and the last block's lighter week is the race week, with its mini-taper and no taper week before it.
  const bRoles = (): WeekRole[] => {
    const roles = beforeTemplate(weeks, careful, long).flatMap((c) => c.roles);
    roles[roles.length - 1] = "race";
    return roles;
  };
  const roles: WeekRole[] = priority === "A" ? raceChunks(weeks, careful, long, bWips).flatMap((c) => c.roles) : bRoles();
  if (lighterFirst && roles[0] === "build") roles[0] = "lighter";
  return roles;
}


/** The marathon long-run track of the seed's weeks (RACE_PLAN.track); null without one. */
export const trackOf = (seed: Pick<BlockSeed, "track" | "startWeek">): LongTrack | null =>
  seed.track ? longTrack(addDays(seed.startWeek, (wipOf(seed.startWeek, seed.track.raceDate) - 1) * 7), seed.track.others, seed.track.heavy ?? []) : null;

/** The scale of the caps that adds up to `goal` (bisection: the total grows with the scale). */
function scaleFor(seed: BlockSeed, goal: number): number {
  let lo = 0.2, hi = 1;
  for (let k = 0; k < 24; k++) {
    const mid = (lo + hi) / 2;
    if (volumes(seed, mid).reduce((s, v) => s + v.km, 0) > goal) hi = mid; else lo = mid;
  }
  return lo;
}

interface Shape { scale: number; tempo: boolean }

/**
 * Concrete weeks for a shape: volumes, then the key sessions week by week. The long run steps up from the
 * longest run before it (the weeks planned before it count), the threshold session takes the next rung each
 * build week; the lighter week has 70 % of both.
 */
/** Quality is sized from what the run days hold when that is under this share of the week's km. */
const HOLD_SHORT = 0.85;

function weeksFor(seed: BlockSeed, shape: Shape, kms?: number[]): PlannedWeek[] {
  // Given km (a fitted or deepened week) feed the weeks after them, so a taper is a share of the peak that is planned.
  const vols = volumes(seed, shape.scale, kms ?? []);
  // The long run steps up from the longest long run before it; the 30-day rule counts any run.
  let longest = seed.longestKm, any = Math.max(seed.longestKm, ...(seed.done?.items ?? []).filter(isRun).map((it) => it.km));
  // Where the runner is on each ladder, and the race phase's blueprints, along the plan (docs/decisions/fartlek-training-styles.md).
  const progress = progressOf(seed);
  // Post-race recovery (docs/decisions/fartlek-post-race-recovery.md): the days after a race of 10 km+ are gated by days since it.
  const rec = seed.recovery ?? null;
  const row = rec ? recoveryRow(rec) : null;
  const track = trackOf(seed);
  const dayOf = (d: ISODate) => (rec ? daysBetween(rec.date, d) : -1);
  let recStarted = false;
  // The build week before, as planned: its items can come to less than its target (capped easy runs, a held session).
  let before: { km: number; role: WeekRole; away: boolean } | null = null;
  return vols.map((planned, i) => {
    // A lighter week is never bigger than the build week before it as planned (its items), not only its target: the target of
    // the pre-taper lighter week of a high-volume half runner came from a build week that could not reach its own (`lighterUp`).
    // The taper week after it no bigger than it either, so the lower lighter week doesn't leave the taper above it (`taperUp`).
    const capped = (planned.role === "lighter" && before?.role === "build") || (planned.role === "taper" && before?.role === "lighter");
    const cap = capped && before && !before.away && before.km > 0 ? floorHalf(before.km) : Infinity;
    const v = planned.km > cap ? { ...planned, km: cap, ...(planned.fullKm != null ? { fullKm: Math.min(planned.fullKm, cap) } : {}) } : planned;
    const plain = weekSeedOf(seed, i, 0, 0, [], false);
    // Known absence (docs/decisions/fartlek-life-calendar.md): the week's run days and long-run day as the periods leave them.
    const aw = seed.away?.[i] ?? null;
    // The long run and the quality session of a key-sessions week are sized from the week it would have been.
    const fullKm = v.fullKm ?? v.km;
    const days = aw ? { ...plain, runDays: aw.runDays, longRunDay: aw.longRunDay ?? plain.longRunDay } : plain;
    // Doubles only in build weeks: a lighter, taper, race or recovery week is where the body rests.
    const ws = v.role !== "build" && days.extra?.doubles && days.extra.doubles !== "off" ? { ...days, extra: { ...days.extra, doubles: "off" as const } } : days;
    const last = addDays(ws.weekStart, 6);
    const recWeek = v.role === "recovery";
    // The weeks after recovery step up from what recovery planned, not from the race or the long runs before it.
    if (recWeek && !recStarted) { longest = 0; any = 0; recStarted = true; }
    const phase = seed.phase && v.role !== "race" && !recWeek ? phaseWeekFor(seed.phase, ws.weekStart, ws.runDays, ws.longRunDay) : null;
    // The long run: the style's (its ladder, share and track, its own limits), a recovery week's from the governor, then the
    // governor's last word (docs/decisions/fartlek-training-styles.md).
    const prevKm = i > 0 ? vols[i - 1].fullKm ?? vols[i - 1].km : 0;
    const sl = styleLong({ seed, v, prevKm, ws, longest, any, track });
    const longKm = guardLongKm(sl.cap(recWeek ? recoveryLongKm(fullKm) : sl.base), { recovery: recWeek, build: v.role === "build", fullKm, runDays: ws.runDays.length, asked: sl.asked, away: aw });
    const maxKm = any > 0 ? spikeMax(any) : null;
    // After the race: until the full threshold gate only the short session, and none before the short gate.
    const afterRace = !!row && v.role !== "race" && dayOf(last) > 0;
    const thrGated = afterRace && (recWeek || dayOf(ws.weekStart) < row!.thresholdFull);
    // The quality sessions: the style's, inside the governor's gate after a race and its quality budget.
    const wd = daysOf(ws);
    // Quality is sized from what the run days can hold, when that is less than the week's km: a week of two run days can't carry
    // 45 km, and a threshold session fitted to 45 km is a quarter of what it does carry (the stress test). A key-sessions week
    // away keeps its size from the week it would have been.
    const holdKm = aw?.keyOnly ? fullKm : weekKm(build(ws, { km: v.km, longKm, tempo: null, thr: [], sub: null, short: null, maxKm }));
    // Only when the days fall well short (`HOLD_SHORT`): without its quality sessions a week of long easy runs reads a little short
    // of what it holds with them, which must not hold a ladder back.
    const qKm = holdKm < fullKm * HOLD_SHORT ? holdKm : fullKm;
    const qv = qKm < v.km ? { ...v, km: qKm } : v;
    // The race phase's blueprints keep the week's own size: they have fallbacks and holds of their own for a week that can't carry them.
    // Under the governor's `QUALITY_FROM_KM` a build or lighter week gets no quality session (the ladders don't move) but the style's
    // own small-week session: Fartlek's makes one easy run a fartlek. A taper, race or recovery week is small by design and keeps its own.
    const small = (v.role === "build" || v.role === "lighter") && fullKm < QUALITY_FROM_KM;
    const q = small ? { thr: [] as Thr[], sub: null, short: null, extra: [] as Thr[], phased: undefined } : qualityWeek({ seed, v: qv, weekStart: ws.weekStart, fullKm, runDays: wd.slots.length, days: { runDays: wd.slots.map(weekday), longDay: weekday(wd.longDay) }, longKm, maxKm, phase, gate: { gated: thrGated, short: thrGated && dayOf(last) >= row!.thresholdShort } }, progress);
    let thr = q.thr, sub = q.sub, short = q.short, extra = q.extra, phased = q.phased;
    // A week away with no room for quality: easy runs (and the long run, when it fits) only.
    if (aw && !aw.quality) { thr = []; sub = null; short = null; extra = []; if (phased) phased = { long: phased.long, quality: [] }; }
    if (aw && aw.longRunDay == null && phased) phased = { ...phased, long: null };
    const strides = afterRace && dayOf(ws.weekStart) > 0 && dayOf(last) < row!.strides ? { strides: 0 } : {};
    // The rest days after the race are not run days, so the week's runs land on the days left (gateAfterRace still drops any).
    const restDays = afterRace && row!.restDays > 0 ? Array.from({ length: 7 }, (_, k) => addDays(ws.weekStart, k)).filter((d) => dayOf(d) >= 1 && dayOf(d) <= row!.restDays).map(weekday) : [];
    const runDays = restDays.length && ws.runDays.some((x) => !restDays.includes(x)) ? ws.runDays.filter((x) => !restDays.includes(x)) : ws.runDays;
    const fitted = sub ? { thr, sub, short, extra } : { thr: withinQuality(thr, qKm, seed.refs), sub: null, short: null, extra: [] as Thr[] };
    const nQuality = fitted.thr.length + (fitted.sub ? 1 : 0) + (fitted.short ? 1 : 0) + fitted.extra.length;
    // No faster finish when the quality session has to follow the long run (the governor's `mayFollowLong` wants it all easy).
    const tempo = shape.tempo && !v.lighter && thr.length === 1 && !fitted.sub && !phase && roomBesideLong(wd.slots.map(weekday), weekday(wd.longDay)) ? seed.tempoPace : null;
    // Every other build week in base and build the long run comes with spice offers (docs/decisions/fartlek-phased-road.md, step 6).
    const spice = seed.rotate && v.role === "build" && !v.lighter && !phase && !tempo && seed.tempoPace && spiceWeek(ws.weekStart) ? seed.tempoPace : null;
    const shapeOf = (km: number, long: number | null, quality: boolean): WeekShape => ({ km, longKm: long, tempo, ...(spice ? { spice } : {}), ...(small && activeStyle().quality.small === "fartlek" ? { fartlek: true } : {}),
      ...(quality ? fitted : { thr: [], sub: null, short: null, extra: [] }),
      maxKm, qualityMaxKm: long != null && quality && nQuality ? Math.max(NEXT.easyMinKm, (km - long) / nQuality) : null, ...strides, ...(phased && !thrGated ? { phase: phased } : {}) });
    const whole = aw && (!aw.runDays.length || v.km <= 0) ? [] : awayFit(build(runDays === ws.runDays ? ws : { ...ws, runDays }, shapeOf(v.km, longKm, true)), aw);
    let built = whole;
    if (i === 0 && seed.done) {
      // Started from today (docs/decisions/fartlek-skapa-block.md): the week as planned whole, its days that are over
      // dropped. What was not run on them is not made up: those days are the week's easing. What was run counts, so
      // the days ahead never take the week past its target: then they get the target less what was run.
      const before = seed.done.before;
      built = whole.filter((it) => it.date >= before);
      const left = Math.max(0, floorHalf(v.km - doneKmOf(seed)));
      if (weekKm(built) > left + 0.5) {
        const ahead = runDays.filter((wd) => Array.from({ length: 7 }, (_, k) => addDays(ws.weekStart, k)).some((d) => d >= before && weekday(d) === wd));
        const on = { ...ws, runDays: ahead };
        const long = longKm == null ? null : Math.min(longKm, left);
        built = ahead.length && left >= NEXT.easyMinKm ? build(on, shapeOf(left, long, true)) : [];
        // The key sessions may not take the days ahead past what is left either: the threshold goes first.
        if (weekKm(built) > left + 0.5 && nQuality) built = build(on, { ...shapeOf(left, long, false), ...(phased && !thrGated ? { phase: { long: phased.long, quality: [] } } : {}) });
      }
    }
    let items = seed.race ? aroundRace(built, seed.race.date, ws.weekStart) : built;
    for (const o of seed.otherRaces ?? []) if (o.date >= ws.weekStart && o.date <= last) items = aroundRace(items, o.date, ws.weekStart);
    for (const o of seed.cRaces ?? []) if (o.date >= ws.weekStart && o.date <= last) items = asKeySession(items, o.date);
    items = gateAfterRace(items, rec, row);
    longest = Math.max(longest, ...items.filter((it) => it.type === "long").map((it) => it.km));
    any = Math.max(any, ...items.filter(isRun).map((it) => it.km));
    // A marathon plan's other race is a run of its distance: a half on the way counts as a long run done.
    if (track) for (const o of seed.otherRaces ?? []) if (o.distanceKm != null && o.date >= ws.weekStart && o.date <= last) { longest = Math.max(longest, o.distanceKm); any = Math.max(any, o.distanceKm); }
    // What went by the priority list, and why (docs/decisions/fartlek-phased-road.md, 6): the plan says so in one line.
    const gone: Went["sessions"] = [];
    if (aw && items.some(isRun)) {
      const hadQuality = q.thr.length > 0 || !!q.sub || !!q.short || q.extra.length > 0 || (q.phased?.quality.length ?? 0) > 0;
      if (!items.some((it) => it.type === "long")) gone.push("long");
      if (hadQuality && !items.some((it) => it.type === "threshold")) gone.push("quality");
    } else if (q.went) gone.push(q.went);
    const went: Went | null = gone.length ? { sessions: gone, why: aw ? "away" : "runDays", phase: !!phase, days: wd.slots.length } : null;
    before = { km: weekKm(items), role: v.role, away: !!aw };
    // A key-sessions week's target is what its two sessions come to.
    return { weekStart: ws.weekStart, lighter: v.lighter, role: v.role, reentry: v.reentry, cap: v.cap, targetKm: aw?.keyOnly ? r1(weekKm(items)) : v.km, items, ...(went ? { went } : {}) };
  });
}

/**
 * A built week fitted to its absence (docs/decisions/fartlek-life-calendar.md): nothing on an off day, and a quality session on an
 * easy-only day swaps days with an easy run on a day that allows it (else it becomes an easy run of its km).
 */
function awayFit(items: SuggestItem[], aw: AwayWeek | null): SuggestItem[] {
  if (!aw) return items;
  const off = new Set(aw.offDays);
  const out = items.filter((it) => !off.has(it.date)).map((it) => ({ ...it }));
  const easyOnly = (d: ISODate) => aw.easyDays.includes(weekday(d));
  for (const it of out) {
    if (!easyOnly(it.date) || (it.type !== "threshold" && it.type !== "long")) continue;
    const swap = out.find((o) => o.type === "easy" && !easyOnly(o.date) && !out.some((x) => x !== o && x.date === o.date && !isTimed(x.type)));
    if (swap) { const d = it.date; it.date = swap.date; swap.date = d; }
    else { it.type = "easy"; it.steps = null; it.blueprint = null; }
  }
  return out.sort((a, b) => a.date.localeCompare(b.date));
}

/** The race week's one quality session: a few short reps that keep the legs sharp without tiring them. */
/** Days before the race the last quality session may be, and the most an easy run after the race may be. */
const RACE = { sharpenBefore: 3, afterKm: 5 } as const;

/**
 * The days around the race, whatever weekday it is on: nothing on race day or the day before, the last quality
 * session `RACE.sharpenBefore` days before or earlier (moved there when the day is free, else dropped), and only
 * short easy runs after it in the same week.
 */
function aroundRace(items: SuggestItem[], race: ISODate, weekStart: ISODate): SuggestItem[] {
  const before = addDays(race, -1), sharpenBy = addDays(race, -RACE.sharpenBefore);
  const taken = new Set(items.map((it) => it.date));
  const out: SuggestItem[] = [];
  for (const it of items) {
    if (it.date === race || it.date === before) continue;
    if (it.type === "threshold" && it.date > sharpenBy && it.date < race) {
      const to = [sharpenBy, addDays(sharpenBy, -1)].find((d) => !taken.has(d) && d >= weekStart);
      if (to) { taken.add(to); out.push({ ...it, date: to }); }
      continue;
    }
    if (it.date > race && daysBetween(race, it.date) < 7) {
      // Gym and other sport wait for the week after the race.
      if (!isTimed(it.type)) out.push({ date: it.date, type: "easy", km: Math.min(it.km, RACE.afterKm), durationMin: null, steps: null });
      continue;
    }
    out.push(it);
  }
  return out.sort((a, b) => a.date.localeCompare(b.date));
}

/**
 * A C race is the week's key session (docs/decisions/fartlek-phased-road.md, step 7): it takes the race day and the week's quality
 * session (the first, a race-phase one included); the long run, the rest of the week and the blocks stay as they are.
 */
function asKeySession(items: SuggestItem[], race: ISODate): SuggestItem[] {
  const out = items.filter((it) => it.date !== race);
  const q = out.findIndex((it) => it.type === "threshold");
  return q >= 0 ? out.filter((_, i) => i !== q) : out;
}

const easyOf = (it: SuggestItem): SuggestItem => ({ date: it.date, type: "easy", km: it.km, durationMin: null, steps: null });

/**
 * The days after a race of 10 km+ (docs/decisions/fartlek-post-race-recovery.md): no running on days 1..restDays,
 * strides only from `strides`, threshold only from `thresholdShort` (moved later in the week when a later easy day can take it,
 * else run easy), a race-phase session only from `intervals`. Race day and the days before it are aroundRace's.
 */
export function gateAfterRace(items: SuggestItem[], rec: Pick<RecoveryRace, "date"> | null, row: RecoveryRow | null): SuggestItem[] {
  if (!rec || !row) return items;
  const d = (it: SuggestItem) => daysBetween(rec.date, it.date);
  const out: SuggestItem[] = [];
  for (const it of items) {
    if (d(it) <= 0) { out.push(it); continue; }
    if (d(it) <= row.restDays && it.type !== "cross") continue;
    let x = it;
    // A race-phase session waits for the intervals gate: a long one becomes a plain long run, a quality one an easy run.
    if (x.blueprint && d(x) < row.intervals) x = x.type === "long" ? { date: x.date, type: "long", km: x.km, durationMin: null, steps: null } : easyOf(x);
    if (x.type === "easy" && stridesOf(x.steps) && d(x) < row.strides) x = { ...x, steps: null };
    out.push(x);
  }
  // A threshold session before its gate swaps days with the latest easy run that may have it, else is run easy.
  for (let k = 0; k < out.length; k++) {
    const it = out[k];
    if (it.type !== "threshold" || d(it) <= 0 || d(it) >= row.thresholdShort) continue;
    const j = out.map((x, idx) => ({ x, idx })).filter(({ x }) => x.type === "easy" && d(x) >= row.thresholdShort).map(({ idx }) => idx).at(-1);
    if (j == null) { out[k] = easyOf(it); continue; }
    const easy = out[j];
    out[j] = { ...it, date: easy.date };
    out[k] = { ...easy, date: it.date, ...(easy.type === "easy" && stridesOf(easy.steps) && d(it) < row.strides ? { steps: null } : {}) };
  }
  return out.sort((a, b) => a.date.localeCompare(b.date));
}

const evalOf = (seed: BlockSeed, weeks: PlannedWeek[]) => evaluateBlock(seed, weeks.map((w) => w.items));

/** A build week is too hard: its deepest form is under the floor, or its km ramp is risky above what the runner has tolerated. */
const tooHard = (seed: BlockSeed, w: BlockWeekEval) =>
  underFloor(w.formPct, floorFor(seed)) || ((w.acwr ?? 0) > COACH.rampRisk + 0.005 && w.km > seed.tolerance.km + 0.05);

/**
 * The block's km week by week, when the full ramp is too hard: each build week gets the largest km, up to what
 * the ramp aims at, that is not too hard given the weeks planned before it (bisection per week). A tired start
 * then costs the first week, not the whole block, so the block still rises. A week that is too hard at any km
 * (the runner is already deeper than the floor) keeps whichever of the lowest and the aimed km leaves the
 * shallower form, never a block of key sessions only. A build week cut half a km under the build week right before
 * it brings that week down to it and is fitted again, so the block never falls back on a rounding.
 */
function fitWeeks(seed: BlockSeed, base: Shape): number[] {
  const kms: number[] = [];
  /** Build weeks the fit may move (not lighter, not fixed by the runner). */
  const free: boolean[] = [];
  /** Week i's km given the weeks before it: what the ramp aims at, cut to the largest that is not too hard. */
  const fit = (i: number): { km: number; free: boolean; cut: boolean } => {
    // The caps and aims for this week and after, from the weeks already fitted.
    const ahead = volumes(seed, base.scale, kms.slice(0, i));
    const v = ahead[i];
    if (v.lighter || seed.fixedKm?.[i] != null) return { km: v.km, free: false, cut: false };
    const later = ahead.slice(i + 1).map((a) => a.km);
    const week = (km: number) => evalOf(seed, weeksFor(seed, base, [...kms.slice(0, i), km, ...later])).weeks[i];
    let lo = v.km * BLOCK.fit.minScale, hi = v.km;
    if (!tooHard(seed, week(hi))) return { km: hi, free: true, cut: false };
    if (tooHard(seed, week(lo))) {
      // Nothing helps: keep the shallower of the aimed km and a modest cut, never a collapse.
      const cut = v.km * BLOCK.fit.stuckScale;
      return { km: week(cut).lowPct > week(hi).lowPct ? floorHalf(cut) : hi, free: true, cut: false };
    }
    for (let k = 0; k < BLOCK.fit.steps; k++) {
      const mid = (lo + hi) / 2;
      if (tooHard(seed, week(mid))) hi = mid; else lo = mid;
    }
    return { km: floorHalf(lo), free: true, cut: true };
  };
  for (let i = 0; i < seed.weeks; i++) {
    let w = fit(i);
    // A build week cut half a km under the build week right before it is the rounding of the fit, not a plan: that week comes
    // down to it (lighter on the body, so it stays inside the floor) and this week is fitted again on the easier start. Larger
    // drops are left alone: pulling earlier weeks down by more flattens the block and shortens its long runs.
    if (w.cut && free[i - 1] && kms[i - 1] > w.km && kms[i - 1] - w.km <= 0.5 && (i < 2 || !free[i - 2] || kms[i - 2] <= w.km)) {
      kms[i - 1] = w.km;
      w = fit(i);
    }
    kms.push(w.km);
    free.push(w.free);
  }
  return kms;
}

/**
 * Suggest the block: the weeks at their caps (or scaled to the goal), and a faster finish on the long runs
 * when the deepest week is calm (form above the build band, as a share of fitness),
 * or lighter weeks when it is too hard. Every try is kept for the "testing" animation.
 */
/**
 * A style with no fixed rhythm (`Style.rhythm.buildWeeks` 0, Norsk tröskel) rests when form says so (docs/decisions/fartlek-training-
 * styles.md): the block is planned with build weeks only, and the week after two build weeks that end within `band` points of the
 * governor's floor (the bottom of the build band), or one that ends under it, becomes lighter; then the block is planned again.
 * Never more than `maxBuild` build weeks in a row, whatever form says (`careful` with a careful profile).
 */
export const FORM_REST = { band: 5, maxBuild: 5, careful: 2 } as const;

function restByForm(seed: BlockSeed): BlockSuggestion {
  let lighter = Array.from({ length: seed.weeks }, (_, i) => i === 0 && !!seed.lighterFirst);
  for (let k = 0; ; k++) {
    const s = suggestBlock({ ...seed, lighterWeeks: lighter });
    const due = k < seed.weeks ? restDue(seed, s) : null;
    if (due == null || lighter[due]) return s;
    lighter = lighter.map((x, j) => x || j === due);
  }
}

/** The first week the block should rest in, by form (`FORM_REST`); null when it needs none. */
function restDue(seed: BlockSeed, s: BlockSuggestion): number | null {
  const floor = floorFor(seed);
  // A careful profile rests after `careful` build weeks at the latest, as its fixed rhythm would (2:1).
  const maxBuild = activeGuards().floorShift > 0 ? FORM_REST.careful : FORM_REST.maxBuild;
  let run = seed.buildWeeksDone ?? 0;
  for (let j = 0; j < s.weeks.length - 1; j++) {
    const w = s.weeks[j], e = s.eval.weeks[j];
    if (w.role !== "build") { run = 0; continue; }
    run++;
    const low = (i: number) => s.weeks[i]?.role === "build" && s.eval.weeks[i].formPct < floor + FORM_REST.band;
    if (underFloor(e.formPct, floor) || (j > 0 && low(j - 1) && low(j)) || run >= maxBuild) return j + 1;
  }
  return null;
}

export function suggestBlock(seed: BlockSeed): BlockSuggestion {
  if (activeStyle().rhythm.buildWeeks === 0 && !seed.roles && !seed.lighterWeeks) return restByForm(seed);
  // Started from today: plan once to see what the first week comes to (run + the days left), then plan the weeks after it
  // from that, so a week whose first days were not run doesn't raise the caps after it as if it had been run in full.
  if (seed.done && seed.done.weekKm === undefined) {
    const first = suggestBlock({ ...seed, done: { ...seed.done, weekKm: null } });
    const w0 = first.weeks[0];
    const km = w0 ? r1(doneKmOf(seed) + weekKm(w0.items)) : null;
    return km != null && km < w0.targetKm - 0.5 ? suggestBlock({ ...seed, done: { ...seed.done, weekKm: km } }) : first;
  }
  // The block never starts bigger than the same engine plans that week on its own ("Föreslå veckan"): it backs off
  // after a jump, judged on the form the week starts with.
  if (seed.firstWeekMax === undefined) {
    const week = seed.weeks > 1 && seed.kmBefore.some((k) => k > 0) && isBuild(seed, 0)
      ? suggestBlock({ ...seed, weeks: 1, lighterLast: false, goalKm: null, fixedKm: seed.fixedKm?.slice(0, 1), firstWeekMax: null }).weeks[0].targetKm : null;
    return suggestBlock({ ...seed, firstWeekMax: week });
  }
  const tries: BlockTry[] = [];
  const t = seed.tolerance;
  tries.push({ id: "read", form: Math.round((seed.ctl - seed.atl) * 10) / 10, state: "info",
    params: { km: seed.kmBefore.at(-1) ?? 0, peak: t.peakKm, peakWeek: t.peakWeek ?? "", ago: t.weeksAgo, tol: t.km } });

  const maxKm = volumes(seed, 1).reduce((s, v) => s + v.km, 0);
  const goalAsked = seed.goalKm;
  const base: Shape = { scale: goalAsked != null && goalAsked < maxKm ? scaleFor(seed, goalAsked) : 1, tempo: false };
  const run = (id: BlockTryId, shape: Shape, params: BlockTry["params"] = {}, kms?: number[]) => {
    const weeks = weeksFor(seed, shape, kms);
    const e = evalOf(seed, weeks);
    tries.push({ id, form: e.deepest?.form ?? null, state: e.state, params: { km: e.km, weeks: e.weeks.map((w) => w.km).join(" → "), ...params } });
    return { weeks, e, shape };
  };
  const finish = (id: BlockTryId, planned: { weeks: PlannedWeek[]; e: BlockEval; shape: Shape }): BlockSuggestion => {
    const chosen = taperEntry(recover(planned));
    return finished(id, taperFit(chosen));
  };
  /**
   * Lighter weeks that recover (`BLOCK.recover`): each lighter week whose form at its end is under `FORM.building` gets the
   * largest km, between `minShare` of the week before and what it had, that brings form back there; its share when even `minShare` does not.
   * The weeks around it keep their km. Weeks the runner fixed are left alone.
   */
  const recover = (r: { weeks: PlannedWeek[]; e: BlockEval; shape: Shape }) => {
    const kms = r.weeks.map((w) => (w.role === "build" || w.role === "lighter" ? w.targetKm : undefined)) as number[];
    let cur = r;
    for (let i = 0; i < r.weeks.length; i++) {
      // The lighter week right before the taper is a small step down on purpose: the taper does the resting.
      if (r.weeks[i].role !== "lighter" || r.weeks[i + 1]?.role === "taper" || seed.fixedKm?.[i] != null || cur.e.weeks[i].formPct >= FORM.building) continue;
      const at = (km: number) => {
        const weeks = weeksFor(seed, r.shape, kms.map((k, j) => (j === i ? km : k)));
        return { weeks, e: evalOf(seed, weeks), shape: r.shape };
      };
      const recovers = (km: number) => at(km).e.weeks[i].formPct >= FORM.building;
      const before = i > 0 ? kms[i - 1] ?? r.weeks[i - 1].targetKm : seed.kmBefore.at(-1) ?? kms[i];
      let lo = Math.min(kms[i], before * BLOCK.recover.minShare), hi = kms[i];
      // When even the floor doesn't get form back (a runner with little fitness, where form in % of it swings far), a deeper
      // cut only loses km: the week keeps its share.
      if (!recovers(lo)) continue;
      for (let k = 0; k < BLOCK.fit.steps; k++) { const mid = (lo + hi) / 2; if (recovers(mid)) lo = mid; else hi = mid; }
      kms[i] = floorHalf(lo);
      cur = at(kms[i]);
      const w = cur.e.weeks[i];
      tries.push({ id: "recover", form: Math.round(w.formPct), state: w.formPct >= FORM.building ? "ok" : "over",
        params: { km: cur.e.km, weeks: cur.e.weeks.map((x) => x.km).join(" → "), pct: before > 0 ? Math.round((1 - kms[i] / before) * 100) : 0 } });
    }
    return cur;
  };
  /**
   * The taper entry (docs/decisions/fartlek-peak-week.md): before an A race, form at the end of the lighter week right before the
   * taper is `RACE_PHASE.taperEntry` or higher, so the runner does not start the taper deep in the red. That week gets the largest
   * km, between `TUNE.lighter.beforeTaperMin` and what it had (`beforeTaper` of the week before), that gets there. When even the
   * lowest share does not, the build weeks after the peak block's first (5 and 4 weeks out) are held to one level, down to that
   * first week's km at most, and the lighter week stays at the lowest share of the week before it. Weeks the runner fixed are
   * left alone; the closest it gets when nothing reaches the line.
   */
  const taperEntry = (r: { weeks: PlannedWeek[]; e: BlockEval; shape: Shape }) => {
    if (seed.race?.priority !== "A") return r;
    const p = r.weeks.findIndex((w, i) => w.role === "lighter" && r.weeks[i + 1]?.role === "taper");
    if (p < 1 || seed.fixedKm?.[p] != null || r.e.weeks[p].formPct >= RACE_PHASE.taperEntry) return r;
    const kms = r.weeks.map((w) => (w.role === "build" || w.role === "lighter" ? w.targetKm : undefined)) as number[];
    const at = (k: number[]) => { const weeks = weeksFor(seed, r.shape, k); return { weeks, e: evalOf(seed, weeks), shape: r.shape }; };
    const ok = (k: number[]) => at(k).e.weeks[p].formPct >= RACE_PHASE.taperEntry;
    // The largest value between lo (which reaches the line) and hi (which doesn't).
    const largest = (lo: number, hi: number, set: (x: number) => number[]) => {
      for (let k = 0; k < BLOCK.fit.steps; k++) { const mid = (lo + hi) / 2; if (ok(set(mid))) lo = mid; else hi = mid; }
      return floorHalf(lo);
    };
    const min = tune().lighter.beforeTaperMin;
    const push = (x: ReturnType<typeof at>) => {
      const w = x.e.weeks[p];
      tries.push({ id: "entry", form: Math.round(w.formPct), state: w.formPct >= RACE_PHASE.taperEntry ? "ok" : "over",
        params: { km: x.e.km, weeks: x.e.weeks.map((y) => y.km).join(" → "), pct: kms[p - 1] > 0 ? Math.round((1 - x.e.weeks[p].km / x.e.weeks[p - 1].km) * 100) : 0 } });
      return x;
    };
    // 1. The lighter week alone, down to `beforeTaperMin` of the week before.
    const withP = (km: number) => kms.map((k, j) => (j === p ? km : k));
    const lowP = kms[p - 1] * min;
    if (ok(withP(lowP))) return push(at(withP(largest(lowP, kms[p], withP))));
    // 2. The build weeks after the peak block's first held to one level (`c`), the lighter week at `beforeTaperMin` of the week before it.
    let f = p - 1;
    while (f > 0 && r.weeks[f - 1].role === "build") f--;
    const free = (i: number) => i > f && i < p && seed.fixedKm?.[i] == null;
    if (!kms.some((_, i) => free(i))) return push(at(withP(floorHalf(lowP))));
    const top = Math.max(...kms.filter((_, i) => free(i)));
    const withC = (c: number) => {
      const k = kms.map((x, i) => (free(i) ? floorHalf(Math.min(x, c)) : x));
      k[p] = floorHalf(k[p - 1] * min);
      return k;
    };
    const floor = Math.min(kms[f], top);
    return push(at(ok(withC(floor)) ? withC(largest(floor, top, withC)) : withC(floor)));
  };
  /**
   * Before an A race: the taper's depth that lands race-day form (% of fitness) in `COACH.race`, tried from shallow to deep on the
   * chosen build weeks (`TAPER.depths`, the Bosquet range the Races page suggests); the closest when none does, and the
   * `TUNE.taper` shares when race-day form can't be simulated.
   */
  const taperFit = (r: { weeks: PlannedWeek[]; e: BlockEval; shape: Shape }) => {
    if (seed.race?.priority !== "A" || !r.weeks.some((w) => w.role === "taper" || w.role === "race")) return r;
    const kms = r.weeks.map((w) => (w.role === "build" || w.role === "lighter" ? w.targetKm : undefined)) as number[];
    const at = (first: number, race: number) => {
      const sd = { ...seed, taper: { first, race } };
      const weeks = weeksFor(sd, r.shape, kms);
      return { weeks, e: evalOf(sd, weeks), shape: r.shape };
    };
    // How far a race-day form is from the window (0 inside it).
    const miss = (f: number) => (f < COACH.race.low ? COACH.race.low - f : f > COACH.race.high ? f - COACH.race.high : 0);
    let closest: { x: ReturnType<typeof at>; miss: number } | null = null;
    for (const [first, race] of TAPER.depths) {
      const x = at(first, race);
      const f = x.e.race?.formPct;
      if (f == null) break;
      const inside = miss(f) === 0;
      tries.push({ id: "taper", form: f, state: inside ? "ok" : f < COACH.race.low ? "over" : "under", params: { first: Math.round(first * 100), race: Math.round(race * 100) } });
      if (inside) return x;
      if (!closest || miss(f) < closest.miss) closest = { x, miss: miss(f) };
      if (f > COACH.race.high) break;
    }
    // None lands inside: the depth that came closest; the TUNE shares when race-day form can't be simulated.
    return closest?.x ?? at(tune().taper.first, tune().taper.race);
  };
  const finished = (id: BlockTryId, r: { weeks: PlannedWeek[]; e: BlockEval }): BlockSuggestion => ({
    weeks: r.weeks, eval: r.e, tries, chosen: id, goalKm: r.e.km, shortBy: goalAsked != null ? Math.max(0, r1(goalAsked - r.e.km)) : 0,
    phaseWarnings: seed.phase ? phaseWarnings(r.weeks.map((w) => ({ weekStart: w.weekStart, build: w.role === "build", km: weekKm(w.items),
      longKm: w.items.filter((it) => it.type === "long").reduce<number | null>((m, it) => (m == null || it.km > m ? it.km : m), null) })), seed.phase) : null,
  });

  const noHistory = !seed.kmBefore.some((k) => k > 0);
  const first = run(noHistory ? "start" : goalAsked != null ? "goal" : "volume", base, goalAsked != null ? { goal: goalAsked } : {});
  if (first.e.state === "ok" || noHistory) return finish(noHistory ? "start" : goalAsked != null ? "goal" : "volume", first);

  if (first.e.state === "over") {
    // Week by week: each build week as big as its form allows (see fitWeeks), so the block still rises.
    const kms = fitWeeks(seed, base);
    const aimed = volumes(seed, base.scale).reduce((a, v) => a + v.km, 0);
    return finish("lighter", run("lighter", base, { pct: Math.max(0, Math.round((1 - kms.reduce((a, k) => a + k, 0) / aimed) * 100)) }, kms));
  }

  // Calm (deepest form above the build band): a faster finish on the long runs, and that's it. Form is a
  // guard, not a target (docs/decisions/fartlek-form-relative.md): the volume rules decide the load.
  const bestId: BlockTryId = goalAsked != null ? "goal" : "volume";
  if (seed.tempoPace) {
    const r = run("tempo", { ...base, tempo: true }, { pace: Math.round(seed.tempoPace) });
    if (r.e.state !== "over") return finish("tempo", r);
  }
  return finish(bestId, first);
}

/** Run km of a week's items. */
export const weekKm = (items: SuggestItem[]) => r1(items.filter(isRun).reduce((s, it) => s + it.km, 0));

/** "Add a run day" for a suggested block (nextweek.ts `daysAdvice`): null when the days it has will do. */
export const blockDaysAdvice = (seed: BlockSeed, weeks: PlannedWeek[]) => {
  // Judged on whole weeks: a first week started from today plans only the days ahead, and no added day changes the days that are over.
  const whole = seed.done ? { ...seed, done: null } : seed;
  // Doubles are offered when the runner gyms and hasn't allowed them yet (docs/decisions/fartlek-gym-cross-days.md).
  const x = whole.extra;
  const doublesTrial = x?.gym.length && (x.doubles ?? "off") === "off" ? () => suggestBlock({ ...whole, extra: { ...x, doubles: "gym" } }).weeks : undefined;
  return daysAdvice(whole.runDays, whole.longRunDay, weeks, (runDays) => suggestBlock({ ...whole, runDays }).weeks, { blocked: extraDaysOf(x), doublesTrial });
};

/* ---------- "Föreslå veckan": the same engine with one week ---------- */

/** A week seed as a one-week block: the runner's own target is a fixed week, a lighter week due is a lighter first week. */
export function weekAsBlock(seed: WeekSeed): BlockSeed {
  // Without a measured tolerance, what the weeks before show.
  const tol = seed.toleranceKm ?? Math.max(0, ...seed.kmBefore);
  return {
    startWeek: seed.weekStart, weeks: 1, ctl: seed.ctl, atl: seed.atl, kmBefore: seed.kmBefore, past: seed.past,
    tolerance: { km: tol, peakKm: tol, peakWeek: null, weeksAgo: 0 },
    runDays: seed.runDays, longRunDay: seed.longRunDay, qualityDay: seed.qualityDay ?? null, threshold: seed.threshold, refs: seed.refs, crossMin: seed.crossMin,
    ...(seed.extra ? { extra: seed.extra } : {}),
    lighterLast: false, goalKm: null, lighterFirst: !!seed.backoff, lighterFirstWhy: seed.backoffWhy ?? null, buildWeeksDone: 0, hardBefore: !!seed.hardBefore,
    longestKm: seed.longestKm, rung: seed.rung, subRung: seed.subRung, shortRung: seed.shortRung, tempoPace: seed.tempoPace ?? null, firstWeekMax: null,
    fixedKm: [seed.targetKm ?? null],
    ...(seed.phase ? { phase: seed.phase } : {}),
    ...(seed.buildFrom ? { buildFrom: seed.buildFrom } : {}), ...(seed.rotate ? { rotate: true } : {}),
    // A recovery week due takes over from a lighter week due (docs/decisions/fartlek-post-race-recovery.md).
    ...(seed.recovery ? { recovery: seed.recovery, ...(recoveryRoles(seed.recovery, seed.weekStart, 1)[0] ? { roles: ["recovery"] as WeekRole[] } : {}) } : {}),
  };
}

/**
 * "Föreslå veckan": the block engine planning one week, so a week and a block can never disagree. The engine's tries
 * become the week dialog's lines, and the week gets its "why" line.
 */
export const suggestWeek = (seed: WeekSeed): Suggestion => asWeekSuggestion(seed, suggestBlock(weekAsBlock(seed)));

/** The engine's one-week plan in the week dialog's shape; `clipped` when the range left out some of its days (planrange.ts). */
export function asWeekSuggestion(seed: WeekSeed, s: BlockSuggestion, clipped?: { items: SuggestItem[]; eval: WeekEval }): Suggestion {
  const w = clipped ? { ...s.weeks[0], items: clipped.items } : s.weeks[0];
  const e = clipped?.eval ?? s.eval.weeks[0];
  const history = seed.kmBefore.some((k) => k > 0);
  const lighter = !!seed.backoff;
  const gb = growthBase(seed.kmBefore).base;
  const idOf = (id: BlockTryId): TryId =>
    seed.targetKm != null ? "target" : lighter && history ? "backoff" : id === "start" ? "start" : id === "tempo" ? "tempo" : id === "lighter" ? "lighter" : "volume";
  // A faster finish the long run is too short for changes nothing: shown as skipped, as the week dialog always did.
  const longItem = w.items.find((it) => it.type === "long");
  const tempoUsed = !!longItem?.steps;
  const tries: Try[] = s.tries.filter((tr) => tr.id !== "read" && tr.id !== "recover").map((tr) => {
    const km = typeof tr.params.km === "number" ? tr.params.km : w.targetKm;
    const id = idOf(tr.id);
    if (id === "tempo" && !tempoUsed) return { id, km, form: null, state: "skip" as const, params: { why: longItem ? "short" : "noLong" } };
    const params: Try["params"] = id === "tempo" ? { pace: tr.params.pace ?? 0 }
      : id === "lighter" ? { pct: tr.params.pct ?? 0 }
      : id === "backoff" ? { pct: seed.kmBefore.at(-1) ? Math.round((1 - w.targetKm / seed.kmBefore.at(-1)!) * 100) : Math.round((1 - tune().lighter.volume) * 100), why: seed.backoffWhy ?? "form", formPct: Math.round(formPct(seed.ctl - seed.atl, seed.ctl)) }
      : { pct: gb ? Math.round((km / gb - 1) * 100) : 0 };
    return { id, km, form: tr.form ?? e.low, state: tr.state === "info" ? "ok" : tr.state, params };
  });
  // The ladder session, not a race-phase one (tagged, typed threshold, placed first).
  const thrItem = w.items.find((it) => it.type === "threshold" && !it.blueprint && !!thresholdReps(it.steps, seed.refs.thresholdPace));
  const reps = thrItem ? thresholdReps(thrItem.steps, seed.refs.thresholdPace) : null;
  const thr: Thr | null = reps ? { reps: reps.reps, min: Math.round(reps.min), rest: 2 } : null;
  const at = !lighter && thr ? rungIndex(NEXT.ladder, thr) : -1;
  const why = whyOf(w.items, longRun(seed.longestKm, lighter, seed.refs.easyPace), thr, at >= 0 ? at : null);
  why.moreDays = daysOf(seed).slots.length < NEXT.moreDays && e.km >= NEXT.moreDaysKm;
  why.reentryKm = w.reentry ? seed.toleranceKm ?? null : null;
  if (!lighter && thr && !w.items.some((it) => it.blueprint)) {
    const two = w.items.some((it) => it.type === "threshold" && subRungOf(it.steps, seed.refs.thresholdPace) != null);
    const three = w.items.some((it) => it.type === "threshold" && shortRungOf(it.steps, seed.refs.thresholdPace) != null);
    why.second = { on: two, three, km: e.km, days: daysOf(seed).slots.length, fromKm: secondFromKm(seed.refs), needDays: NEXT.secondMinDays,
      thirdFromKm: thirdFromKm(seed.refs), thirdDays: NEXT.thirdMinDays, share: e.qualityShare };
  }
  return {
    items: w.items, targetKm: w.targetKm, eval: e, tries, chosen: s.chosen === "tempo" && !tempoUsed ? idOf("volume") : idOf(s.chosen),
    before: { km: r1(seed.kmBefore.at(-1) ?? 0), tsb: r1(seed.ctl - seed.atl) }, why: w.went ? { ...why, went: w.went } : why,
  };
}
