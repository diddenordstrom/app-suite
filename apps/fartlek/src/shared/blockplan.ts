import { addDays, daysBetween, weekday, type ISODate } from "./dates";
import { COACH, crossLoadPerDay, itemLoad } from "./coach";
import { build, daysAdvice, extraDaysOf, isTimed, type ExtraDays, type BackoffWhy, daysOf, type Shape as WeekShape, evaluate, growthBase, liftLighter, longFor, longRun, NEXT, weekCapWith, marathonWeekCap, rung, spikeMax, thresholdReps, whyOf, withinQuality, twoQuality, threeQuality, secondFromKm, thirdFromKm, subRungOf, shortRungOf, rungIndex, type PastWeek, type Suggestion, type SuggestItem, type Thr, type Try, type TryId, type WeekEval, type WeekSeed, type WeekState } from "./nextweek";
import { stridesOf, type StepRefs } from "./steps";
import type { Threshold } from "./types";
import { TAPER, tune } from "./tuning";
import { blueprintById, blueprintTag, compileSlot, phaseWeekFor, type BlueprintId, type PhaseSlot } from "./blueprints";
import { phaseWarnings, RACE_PHASE, type PhaseSeed, type PhaseWarnings } from "./racephase";
import { FORM, formPct, plusLoad, stepLoad } from "./load";
import { AWAY, awayKm, awayRoles, type AwayWeek } from "./away";
import { inTrackSpan, longTrack, offTrackBase, railLong, RACE_PLAN, trackLong, wipOf, type LongTrack, type OtherRun } from "./raceplan";
import { floorHalf, r1 } from "./num";

/*
 * "Föreslå block" (docs/decisions/fartlek-block-goals.md): plan a 2–4 week block as a whole, with a km goal,
 * and re-plan what is left of it toward the goal after a week went differently. The weekly cap comes from
 * what the runner has shown they tolerate (re-entry up to a recent peak week is faster than +10 %), and the
 * block is judged on its deepest build week. Weeks are built with the week engine
 * (nextweek.ts), key sessions first, and evaluated in a chain, each week starting where the one before ended:
 * the long run steps up from the longest run before it and the threshold session climbs its ladder.
 * Pure: the server gathers the seed, the client evaluates edits live from it.
 */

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
  /**
   * A marathon plan's long-run track (RACE_PLAN.track): the race and the other races on its road, so each week knows whether it
   * is on the track, what its long run is aimed at and how many km carry it. Absent: no track (a half, a block outside a plan).
   */
  track?: { raceDate: ISODate; others: OtherRun[]; heavy?: ISODate[] } | null;
  /** A marathon plan's build phase starts this week: build weeks from it may give the long run RACE_PLAN.marathonLongShare. */
  longShareFrom?: ISODate | null;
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
const withDone = (seed: BlockSeed, i: number, items: SuggestItem[]): SuggestItem[] =>
  i === 0 && seed.done ? [...seed.done.items, ...items.filter((it) => it.date >= seed.done!.before)].sort((a, b) => a.date.localeCompare(b.date)) : items;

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

export interface PlannedWeek { weekStart: ISODate; lighter: boolean; role: WeekRole; reentry: boolean; cap: number; /** The km the week was asked to have (its sessions may add up to less when the days can't hold them). */ targetKm: number; items: SuggestItem[] }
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

const isRun = (it: SuggestItem) => !isTimed(it.type);

/** The week engine's seed for week `i`, starting from where the weeks before it ended. */
function weekSeedOf(seed: BlockSeed, i: number, ctl: number, atl: number, kmBefore: number[], hardBefore: boolean, longestKm = seed.longestKm): WeekSeed {
  return {
    weekStart: addDays(seed.startWeek, i * 7), ctl, atl, kmBefore: kmBefore.slice(-3), past: [],
    runDays: seed.runDays, longRunDay: seed.longRunDay, threshold: seed.threshold, refs: seed.refs,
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
const isBuild = (seed: BlockSeed, i: number) => roleOf(seed, i) === "build";

/* ---------- Race planning: roles and blocks counted back from the race ---------- */

/** A block of a race plan: its length and what it is (counted back from the race, docs/decisions/fartlek-race-blocks.md). */
export interface RaceChunk { weeks: number; kind: "inPhase" | "build" | "peak" | "taper"; roles: WeekRole[] }

/**
 * The blocks from the start week to an A race `weeks` away (the race week included), counted back in 4-week blocks:
 * the last is the taper (0:2: the taper week and the race week, or the race week alone), the ones before it build
 * (3:1, the lighter week 3 weeks out, so the form peak is the build block just before it), and what is left at the
 * front a shorter block that puts the runner in phase (2:1, 1:1, or one base week). docs/decisions/fartlek-peak-week.md.
 */
export function raceChunks(weeks: number, careful = false): RaceChunk[] {
  const taperLen = Math.min(2, weeks);
  const chunks: RaceChunk[] = [{ weeks: taperLen, kind: "taper", roles: taperLen >= 2 ? ["taper", "race"] : ["race"] }];
  let left = weeks - taperLen;
  // A careful runner (shared/profile.ts) builds in 2:1 blocks, everyone else in 3:1.
  const len = careful ? 3 : 4;
  while (left >= len) { chunks.unshift({ weeks: len, kind: "build", roles: [...Array<WeekRole>(len - 1).fill("build"), "lighter"] }); left -= len; }
  if (left > 0) {
    // What is left, right before the taper when no block fits: no lighter week unless it has three weeks to build in.
    const roles: WeekRole[] = left === 1 || (left === 2 && chunks.length === 1) ? Array<WeekRole>(left).fill("build") : [...Array<WeekRole>(left - 1).fill("build"), "lighter"];
    chunks.unshift({ weeks: left, kind: "inPhase", roles });
  }
  // The form peak: the build block that ends in the lighter week before the taper.
  if (chunks.length > 1 && chunks[chunks.length - 2].kind === "build") chunks[chunks.length - 2].kind = "peak";
  return chunks;
}

/**
 * Every week's role up to a race: an A race as `raceChunks`; a B race keeps the usual rhythm (a lighter week after
 * three builds) and only its own week is a race week, a mini-taper with no taper week before it. A tired start
 * makes a first build week lighter.
 */
export function raceRoles(weeks: number, priority: "A" | "B", lighterFirst = false, careful = false): WeekRole[] {
  const roles: WeekRole[] = priority === "A" ? raceChunks(weeks, careful).flatMap((c) => c.roles)
    : Array.from({ length: weeks }, (_, i) => (i === weeks - 1 ? "race" : (i + 1) % (careful ? 3 : 4) === 0 ? "lighter" : "build"));
  if (lighterFirst && roles[0] === "build") roles[0] = "lighter";
  return roles;
}

/**
 * The form (% of fitness) a build week may reach before the block is too hard: `COACH.floor`, or for a runner who
 * starts near it, `BLOCK.fit.slack` points deeper than where they start. A floor measured from zero is a cliff
 * for someone already tired from the week before: a block that digs 3 points deeper would be cut to key sessions only.
 */
/**
 * The long run's most share of the week by run days (3 → 45 %, 4 → 40 %, 5 and more → 35 %), from `fromKm` a week; `key`: a week
 * on the marathon's long-run track or right before the taper (docs/decisions/fartlek-volume-doubles.md).
 */
export const LONG_DAY_SHARE = Object.assign((days: number) => (days <= 3 ? 0.45 : days === 4 ? 0.4 : 0.35), { key: 0.5, fromKm: 30 });

export const floorFor = (seed: Pick<BlockSeed, "ctl" | "atl" | "longShareFrom" | "raceDate" | "raceKind">) => {
  // The same share as everywhere else (`formPct`: fitness under 40 counts as 40), or a low fitness reads as a deep start.
  const start = seed.ctl > 0 ? formPct(seed.ctl - seed.atl, seed.ctl) : 0;
  // A race plan's build weeks may go deeper (docs/decisions/fartlek-peak-line.md): a steady climb of 6–8 % a build week with lighter
  // weeks between sits at about −30 to −35 % at the end of a week, so −30 % would stop any climb.
  const floor = seed.longShareFrom || seed.raceDate || seed.raceKind ? RACE_PLAN.buildFloor : COACH.floor;
  return Math.min(floor, start - BLOCK.fit.slack);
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
  const state: WeekState = !deepest ? "ok" : deepest.formPct < floorFor(seed) || ramp ? "over" : deepest.formPct > COACH.goal ? "under" : "ok";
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

/** The marathon long-run track of the seed's weeks (RACE_PLAN.track); null without one. */
const trackOf = (seed: Pick<BlockSeed, "track" | "startWeek">): LongTrack | null =>
  seed.track ? longTrack(addDays(seed.startWeek, (wipOf(seed.startWeek, seed.track.raceDate) - 1) * 7), seed.track.others, seed.track.heavy ?? []) : null;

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
function volumes(seed: BlockSeed, scale: number, given: number[] = []): Volume[] {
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
      const lineTop = proven > 0 ? Math.max(proven + Math.max(proven * RACE_PLAN.lineTop.share, RACE_PLAN.lineTop.km - proven * RACE_PLAN.lineTop.less), lastBuild) : Infinity;
      const line = inPlan ? Math.min(lastBuild * (1 + tune().ramp.week), lineTop) : 0;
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
function weeksFor(seed: BlockSeed, shape: Shape, kms?: number[]): PlannedWeek[] {
  // Given km (a fitted or deepened week) feed the weeks after them, so a taper is a share of the peak that is planned.
  const vols = volumes(seed, shape.scale, kms ?? []);
  // The long run steps up from the longest long run before it; the 30-day rule counts any run.
  let longest = seed.longestKm, any = Math.max(seed.longestKm, ...(seed.done?.items ?? []).filter(isRun).map((it) => it.km));
  // The race phase's blueprints step on along the plan: one step each time a full session is planned (a held one never advances).
  const steps: Record<string, number> = { ...(seed.phase?.steps ?? {}) };
  // The next rung: phase weeks go on from where the build weeks before the phase left the ladder.
  let ladderNext = 0;
  // Where the threshold ladder counts from (1 after a week that held it on its first rung) and the undertröskel rungs climbed.
  let mainBase = seed.rung, subNext = 0, shortNext = 0;
  // Post-race recovery (docs/decisions/fartlek-post-race-recovery.md): the days after a race of 10 km+ are gated by days since it.
  const rec = seed.recovery ?? null;
  const row = rec ? recoveryRow(rec) : null;
  const track = trackOf(seed);
  const dayOf = (d: ISODate) => (rec ? daysBetween(rec.date, d) : -1);
  let recStarted = false;
  return vols.map((v, i) => {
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
    // A marathon plan's build and race-phase weeks may give the long run more of the week (docs/decisions/fartlek-long-run-ceiling.md);
    // a week on its long-run track takes the track's run, up to half of the week (docs/decisions/fartlek-marathon-long-run-plan.md).
    const marathon = seed.phase?.race.kind === "marathon" || !!seed.track;
    const share = v.role === "build" && (marathon || (seed.longShareFrom != null && ws.weekStart >= seed.longShareFrom)) ? RACE_PLAN.marathonLongShare : 0;
    // The lighter week before the taper keeps its long run at the share of the week it keeps (`beforeTaper` at most): a week stepped
    // down to 75 % takes its long run down with it (docs/decisions/fartlek-peak-line.md).
    const prevKm = i > 0 ? vols[i - 1].fullKm ?? vols[i - 1].km : 0;
    const preShare = v.preTaper ? Math.min(tune().lighter.beforeTaper, prevKm > 0 ? v.km / prevKm : tune().lighter.beforeTaper) : undefined;
    const long = longRun(longest, v.lighter, seed.refs.easyPace, any, marathon, preShare);
    const wip = seed.track ? wipOf(ws.weekStart, seed.track.raceDate) : seed.phase ? wipOf(ws.weekStart, seed.phase.race.date) : null;
    const entry = track && wip != null && v.role === "build" ? track.at(wip) : null;
    const onRail = track && wip != null && v.role === "build" && !entry;
    let longKm = recWeek ? Math.max(NEXT.easyMinKm, Math.min(RECOVERY.longMaxKm, floorHalf(fullKm * RECOVERY.longShare)))
      : long && entry ? trackLong(entry, long.km, fullKm)
      : long && onRail ? railLong(inTrackSpan(track, wip!) ? offTrackBase(long.km, fullKm, longest) : longFor(long.km, fullKm, longest, v.lighter, share), long.km, fullKm, longest, track.stepNeed(wip!))
      // The lighter week before the taper keeps its long run at `TUNE.lighter.beforeTaper` of the longest (`long`), not at the week's usual share.
      : long ? longFor(long.km, fullKm, longest, v.lighter && !v.preTaper, share) : null;
    // A half's long run stays a half's (docs/decisions/fartlek-peak-line.md): the marathon ceiling is far past what a half needs.
    const half = (seed.phase?.race.kind ?? seed.raceKind ?? seed.farRaceKind) === "half";
    if (half && longKm != null) longKm = Math.min(longKm, RACE_PLAN.halfLongMaxKm);
    // At most a share of the week that falls with the run days (docs/decisions/fartlek-volume-doubles.md): about 45 % on three days,
    // 30 % on six or more. A marathon's build week may give it half. The long run shrinks with a lower week instead of holding
    // a longest run from a bigger one.
    // Under `LONG_DAY_SHARE.fromKm` a week is too small for a share to say anything: the long-run ladder holds it there. A marathon
    // plan's build week keeps its 40 % (`share`), a week on the long-run track or right before the taper up to half.
    if (longKm != null && !recWeek && fullKm >= LONG_DAY_SHARE.fromKm) {
      const most = Math.max(LONG_DAY_SHARE(ws.runDays.length), share, entry || v.preTaper ? LONG_DAY_SHARE.key : 0);
      longKm = Math.min(longKm, Math.max(NEXT.easyMinKm, Math.round(fullKm * most * 2) / 2));
    }
    // The long-run peak is held, not raised, in the build weeks close to the race (docs/decisions/fartlek-race-plan-skeleton.md).
    if (seed.phase && v.role === "build" && longKm != null && longest > 0) {
      const w = wipOf(ws.weekStart, seed.phase.race.date), h = RACE_PLAN.longPeak[seed.phase.race.kind];
      if (w >= h.holdTo && w <= h.holdFrom) longKm = Math.min(longKm, longest);
    }
    if (aw && aw.longRunDay == null) longKm = null;
    const maxKm = any > 0 ? spikeMax(any) : null;
    // After the race: until the full threshold gate only the short session, and none before the short gate.
    const afterRace = !!row && v.role !== "race" && dayOf(last) > 0;
    const thrGated = afterRace && (recWeek || dayOf(ws.weekStart) < row!.thresholdFull);
    // The phase's sessions: a held one (a share of the step) only in a lighter or taper week; where the week or the day can't hold the
    // blueprint (or its fallback) the plain session of the week stays instead, so the runner always gets a week.
    let thr: Thr[];
    let sub: Thr | null = null, short: Thr | null = null;
    let phased: WeekShape["phase"];
    if (thrGated) thr = dayOf(last) >= row!.thresholdShort ? [{ ...NEXT.lighterThr }] : [];
    else if (phase && seed.phase) {
      const stepOf = (id: BlueprintId) => steps[id] ?? 0;
      const ctx = { weekKm: fullKm, maxKm, paces: seed.phase.paces };
      const item = (c: NonNullable<ReturnType<typeof compileSlot>>) => {
        if (!c.held) steps[c.id] = Math.min(c.step + 1, blueprintById(c.id).steps.length - 1);
        return { steps: c.steps, blueprint: blueprintTag(c.id, c.step, c.held) };
      };
      const slot = (x: PhaseSlot | null) => (x && v.role === "build" && x.held != null ? { ...x, held: undefined } : x);
      const lSlot = slot(phase.long), qSlot = slot(phase.quality);
      const hold = seed.phase.injury;
      const l = lSlot && longKm != null ? compileSlot(lSlot, stepOf, { ...ctx, longKm }, hold) : null;
      const q = qSlot ? compileSlot(qSlot, stepOf, ctx, hold) : null;
      phased = { long: l ? item(l) : null, quality: q ? [{ ...item(q), ...(qSlot?.day ? { date: qSlot.day } : {}) }] : [] };
      // A quality session of the phase takes the threshold session's place, the ladder stays as a third from `highKm` a week.
      const third = v.role === "build" && fullKm >= RACE_PHASE.highKm && daysOf(ws).slots.length >= NEXT.secondMinDays;
      if (q || !qSlot && !phase.quality) thr = third ? [rung(mainBase + ladderNext++)] : [];
      else thr = v.lighter ? [{ ...NEXT.lighterThr }] : [rung(mainBase + ladderNext++)];
    } else if (v.role === "race") thr = [{ ...RACE_SHARPEN }];
    else if (v.lighter) thr = [{ ...NEXT.lighterThr }];
    else {
      // Two quality sessions when the week has the run days and holds both; else the threshold ladder alone
      // (docs/decisions/fartlek-second-threshold.md). A rung only counts as climbed when the week got it, not a step down.
      const wantSub = (seed.subRung ?? 0) + subNext, wantMain = Math.min(mainBase + ladderNext, NEXT.ladder.length - 1);
      const wantShort = (seed.shortRung ?? 0) + shortNext;
      const nDays = daysOf(ws).slots.length;
      // Step 3 first (six run days, 25 %), then two sessions (five, 20 %), then the ladder alone.
      const three = nDays >= NEXT.thirdMinDays ? threeQuality(wantMain, wantSub, wantShort, v.km, seed.refs) : null;
      const two = !three && nDays >= NEXT.secondMinDays ? twoQuality(wantMain, wantSub, v.km, seed.refs) : null;
      if (three) {
        thr = [three.main];
        sub = three.sub;
        short = three.short;
        const topS = NEXT.subLadder.length - 1, topX = NEXT.shortLadder.length - 1;
        if (wantSub < topS) { if (three.subAt === wantSub) subNext++; mainBase = 1; ladderNext = 0; }
        else if (wantShort < topX) { if (three.shortAt === wantShort) shortNext++; mainBase = 1; ladderNext = 0; }
        else if (three.mainAt === wantMain) ladderNext++;
      } else if (two) {
        thr = [two.main];
        sub = two.sub;
        if (wantSub < NEXT.subLadder.length - 1) {
          if (two.subAt === wantSub) subNext++;
          // The threshold session is held on its first rung while undertröskel climbs: it goes on from there afterwards.
          mainBase = 1; ladderNext = 0;
        } else if (two.mainAt === wantMain) ladderNext++;
      } else thr = [rung(mainBase + ladderNext++)];
    }
    // A week away with no room for quality: easy runs (and the long run, when it fits) only.
    if (aw && !aw.quality) { thr = []; sub = null; short = null; if (phased) phased = { long: phased.long, quality: [] }; }
    if (aw && aw.longRunDay == null && phased) phased = { ...phased, long: null };
    const strides = afterRace && dayOf(ws.weekStart) > 0 && dayOf(last) < row!.strides ? { strides: 0 } : {};
    // The rest days after the race are not run days, so the week's runs land on the days left (gateAfterRace still drops any).
    const restDays = afterRace && row!.restDays > 0 ? Array.from({ length: 7 }, (_, k) => addDays(ws.weekStart, k)).filter((d) => dayOf(d) >= 1 && dayOf(d) <= row!.restDays).map(weekday) : [];
    const runDays = restDays.length && ws.runDays.some((x) => !restDays.includes(x)) ? ws.runDays.filter((x) => !restDays.includes(x)) : ws.runDays;
    const fitted = sub ? { thr, sub, short } : { thr: withinQuality(thr, fullKm, seed.refs), sub: null, short: null };
    const tempo = shape.tempo && !v.lighter && thr.length === 1 && !fitted.sub && !phase ? seed.tempoPace : null;
    const shapeOf = (km: number, long: number | null, q: Thr[]): WeekShape => ({ km, longKm: long, tempo,
      ...(q.length ? fitted : { thr: [], sub: null, short: null }),
      maxKm, ...strides, ...(phased && !thrGated ? { phase: phased } : {}) });
    const whole = aw && (!aw.runDays.length || v.km <= 0) ? [] : awayFit(build(runDays === ws.runDays ? ws : { ...ws, runDays }, shapeOf(v.km, longKm, thr)), aw);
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
        built = ahead.length && left >= NEXT.easyMinKm ? build(on, shapeOf(left, long, thr)) : [];
        // The key sessions may not take the days ahead past what is left either: the threshold goes first.
        if (weekKm(built) > left + 0.5 && thr.length) built = build(on, { ...shapeOf(left, long, []), ...(phased && !thrGated ? { phase: { long: phased.long, quality: [] } } : {}) });
      }
    }
    let items = seed.race ? aroundRace(built, seed.race.date, ws.weekStart) : built;
    for (const o of seed.otherRaces ?? []) if (o.date >= ws.weekStart && o.date <= last) items = aroundRace(items, o.date, ws.weekStart);
    items = gateAfterRace(items, rec, row);
    longest = Math.max(longest, ...items.filter((it) => it.type === "long").map((it) => it.km));
    any = Math.max(any, ...items.filter(isRun).map((it) => it.km));
    // A marathon plan's other race is a run of its distance: a half on the way counts as a long run done.
    if (track) for (const o of seed.otherRaces ?? []) if (o.distanceKm != null && o.date >= ws.weekStart && o.date <= last) { longest = Math.max(longest, o.distanceKm); any = Math.max(any, o.distanceKm); }
    // A key-sessions week's target is what its two sessions come to.
    return { weekStart: ws.weekStart, lighter: v.lighter, role: v.role, reentry: v.reentry, cap: v.cap, targetKm: aw?.keyOnly ? r1(weekKm(items)) : v.km, items };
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
const RACE_SHARPEN: Thr = { reps: 4, min: 3, rest: 2 };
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
  w.formPct < floorFor(seed) || ((w.acwr ?? 0) > COACH.rampRisk + 0.005 && w.km > seed.tolerance.km + 0.05);

/**
 * The block's km week by week, when the full ramp is too hard: each build week gets the largest km, up to what
 * the ramp aims at, that is not too hard given the weeks planned before it (bisection per week). A tired start
 * then costs the first week, not the whole block, so the block still rises. A week that is too hard at any km
 * (the runner is already deeper than the floor) keeps whichever of the lowest and the aimed km leaves the
 * shallower form, never a block of key sessions only.
 */
function fitWeeks(seed: BlockSeed, base: Shape): number[] {
  const kms: number[] = [];
  const weeksCount = seed.weeks;
  for (let i = 0; i < weeksCount; i++) {
    // The caps and aims for this week and after, from the weeks already fitted.
    const ahead = volumes(seed, base.scale, kms);
    const v = ahead[i];
    if (v.lighter || seed.fixedKm?.[i] != null) { kms.push(v.km); continue; }
    const later = ahead.slice(i + 1).map((a) => a.km);
    const week = (km: number) => evalOf(seed, weeksFor(seed, base, [...kms, km, ...later])).weeks[i];
    let lo = v.km * BLOCK.fit.minScale, hi = v.km;
    if (!tooHard(seed, week(hi))) { kms.push(hi); continue; }
    if (tooHard(seed, week(lo))) {
      // Nothing helps: keep the shallower of the aimed km and a modest cut, never a collapse.
      const cut = v.km * BLOCK.fit.stuckScale;
      kms.push(week(cut).lowPct > week(hi).lowPct ? floorHalf(cut) : hi);
      continue;
    }
    for (let k = 0; k < BLOCK.fit.steps; k++) {
      const mid = (lo + hi) / 2;
      if (tooHard(seed, week(mid))) hi = mid; else lo = mid;
    }
    kms.push(floorHalf(lo));
  }
  return kms;
}

/**
 * Suggest the block: the weeks at their caps (or scaled to the goal), and a faster finish on the long runs
 * when the deepest week is calm (form above the build band, as a share of fitness),
 * or lighter weeks when it is too hard. Every try is kept for the "testing" animation.
 */
export function suggestBlock(seed: BlockSeed): BlockSuggestion {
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
    runDays: seed.runDays, longRunDay: seed.longRunDay, threshold: seed.threshold, refs: seed.refs, crossMin: seed.crossMin,
    ...(seed.extra ? { extra: seed.extra } : {}),
    lighterLast: false, goalKm: null, lighterFirst: !!seed.backoff, lighterFirstWhy: seed.backoffWhy ?? null, buildWeeksDone: 0, hardBefore: !!seed.hardBefore,
    longestKm: seed.longestKm, rung: seed.rung, subRung: seed.subRung, shortRung: seed.shortRung, tempoPace: seed.tempoPace ?? null, firstWeekMax: null,
    fixedKm: [seed.targetKm ?? null],
    ...(seed.phase ? { phase: seed.phase } : {}),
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
    before: { km: r1(seed.kmBefore.at(-1) ?? 0), tsb: r1(seed.ctl - seed.atl) }, why,
  };
}
