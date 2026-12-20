import { addDays, daysBetween, type ISODate } from "./dates";
import { noLighterAfterRace, projectVolumes, raceChunks, RECOVERY, recoveryRoles, recoveryRow, withRecovery, type BlockSeed, type RecoveryRace, type Tolerance, type WeekRole } from "./blockplan";
import { longFor, longRun, NEXT } from "./nextweek";
import { RACE_PHASE, wipOf } from "./racephase";
import { type RaceKind } from "./distances";
import type { BlockKind } from "./types";
import type { StepRefs } from "./steps";
import { awayRoles, type AwayWeek } from "./away";
import { longShareAt, TAPER, tune } from "./tuning";
import { clamp, floorHalf } from "./num";

/*
 * The race plan (docs/decisions/fartlek-race-plan-skeleton.md): for an A marathon or half, a skeleton of typed weeks with a km
 * target each, from the next block to the end of the race's recovery. A cheap projection: `volumes()` per chunk and the long-run
 * ladder per week, never `suggestBlock`, `weeksFor`, `evaluateBlock` or `fitWeeks`. Sessions are still made one block at a time.
 */

export { raceKindOf, type RaceKind } from "./distances";
export type PlanPhase = "base" | "build" | "specific" | "taper" | "race" | "recovery";
export const PLAN_PHASES: readonly PlanPhase[] = ["base", "build", "specific", "taper", "race", "recovery"];

/** The race plan. Not in TUNE: the window and minimums are structure, the long-run hold an injury guard. */
export const RACE_PLAN = {
  /** An A race of this kind this many weeks away (race week included) or closer gets a plan. */
  windowWeeks: { marathon: 40, half: 20 } as Record<RaceKind, number>,
  /** The taper week and the race week. */
  taperWeeks: TAPER.weeks,
  phases: {
    // Taper and specific are always 2 + 6 weeks, the 8-week template (docs/decisions/fartlek-phased-road.md, step 3): the same
    // weeks as RACE_PHASE.weeks. Build grows a week for every 4 weeks over `anchor`, within its range; base is the rest.
    marathon: { anchor: 20, specific: 6, build: [6, 8], baseMin: 2, minWeeks: 12, ideal: [16, 18] },
    half: { anchor: 8, specific: 6, build: [3, 5], baseMin: 1, minWeeks: 8, ideal: [10, 12] },
  } as Record<RaceKind, { anchor: number; specific: number; build: [number, number]; baseMin: number; minWeeks: number; ideal: [number, number] }>,
  /** The long run reaches its peak by `by` weeks to the race (wip) and is held, not raised, in build weeks from `holdFrom` to `holdTo`. */
  longPeak: { marathon: { by: 6, holdFrom: 5, holdTo: 3 }, half: { by: 4, holdFrom: 3, holdTo: 3 } } as Record<RaceKind, { by: number; holdFrom: number; holdTo: number }>,
  /** Days in a row without a run: up to `absorbDays` nothing changes; more makes the first week back at most `share` of the plan. */
  back: { absorbDays: 7, share: NEXT.breakShare },
  /**
   * The least a road must reach to get a runner to the start of each kind (docs/decisions/fartlek-reach.md): its biggest week and its
   * longest run. A road that falls short says so and offers a later race, a shorter one or run/walk; the plan stays as safe as it was.
   */
  reach: { marathon: { weekKm: 30, longKm: 24 }, half: { weekKm: 15, longKm: 12 } } as Record<RaceKind, { weekKm: number; longKm: number }>,
  /** A half's long run is at most this many km (docs/decisions/fartlek-peak-line.md); the marathon's ceiling is `NEXT.longCeiling`. */
  halfLongMaxKm: 24,
  /** Form (% of fitness, at the end of a week) a race plan's build week may reach; `COACH.floor` elsewhere. */
  buildFloor: -40,
  /** A race plan's line stops this far over the proven peak week p: max(`share` × p, `km` − `less` × p) (docs/decisions/fartlek-volume-doubles.md). */
  lineTop: { share: 0.2, km: 30, less: 0.1 },
  /**
   * The line is planned back from the race (docs/decisions/fartlek-backward-line.md): it reaches its top `wip` weeks out (the race
   * week is 1), spread evenly over the build weeks left until then (`buildShare` of the weeks, the 3:1 rhythm's), never faster
   * than `TUNE.ramp.week` a build week. The top may rise with weeks the runner has run: to `share` × the best run week, at most
   * `most` over the top the plan started with for a runner who started low, fading to nothing at `endsKm` proven (a high-volume
   * runner's top is already where it should be).
   */
  lineBack: { wip: 6, buildShare: 0.75 },
  lineRaise: { share: 1.2, most: 0.25, endsKm: 100 },
  /**
   * In a marathon plan's build and race-phase weeks the long run may take this share of the week (instead of `longShareAt`'s
   * about 34 % at 80 km), so 30 km comes at about 75 km a week (docs/decisions/fartlek-long-run-ceiling.md).
   */
  marathonLongShare: 0.4,
  /** Suggested peak-week cap: this many times the proven peak week (a marathon needs room for its long runs), rounded to `capRoundKm`. */
  capSuggest: { marathon: 1.75, half: 1.5 } as Record<RaceKind, number>, capRoundKm: 5,
  /**
   * The marathon's long-run track (docs/decisions/fartlek-marathon-long-run-plan.md), planned back from the race (`wip`: weeks to the
   * race, the race week being 1): the long runs that get a target of their own (`min`: under it the target counts as missed). A target with `stretch` may be `stretchKm` when
   * the week carries it at `share`. `share`: the most of a week a track week's long run may take. `chainFloorKm`: the rungs before a
   * target are counted back (the growth rule of `longRun`) down to this; under it the base's own ladder serves. `bNear`/`bNearKm`: no
   * 30 km+ run within `bNear` weeks of a B race, so a target there is `bNearKm` at most. `carryGrowth`: how fast a week is planned
   * to grow toward the km that carry a later run (a little under the +10 % a careful week may grow, for a lighter week on the way).
   * `raceBeforeWeeks`: an other race this many weeks or fewer before a missed target is named as what took the weeks.
   */
  track: {
    targets: [
      { wip: 14, km: 26, min: 25, stretch: false }, { wip: 12, km: 28, min: 27, stretch: false }, { wip: 9, km: 30, min: 30, stretch: false }, { wip: 6, km: 30, min: 30, stretch: true },
      { wip: 4, km: 30, min: 30, stretch: true },
    ] as readonly { wip: number; km: number; min: number; stretch: boolean }[],
    share: 0.5, raceBeforeWeeks: 4, stretchKm: 32, chainFloorKm: 20, windowWeeks: 4, bNear: 2, bNearKm: 28, carryGrowth: 1.035,
  },
} as const;

/** The suggested cap on a build week: `capSuggest` × the proven peak week, rounded down to `capRoundKm` (a cap errs low); null without a proven week. */
export const suggestedCap = (provenKm: number, kind: RaceKind = "marathon") =>
  provenKm > 0 ? Math.floor((provenKm * RACE_PLAN.capSuggest[kind]) / RACE_PLAN.capRoundKm + 1e-9) * RACE_PLAN.capRoundKm : null;

/** Weeks to the race from `weekStart`, the race week being 1 (as `racePlanFor` and the race phase count). After the race: 0, −1, … */
export { wipOf };


/* ---------- The marathon's long-run track (docs/decisions/fartlek-marathon-long-run-plan.md) ---------- */

export interface TrackWeek {
  /** The target run of the week. */
  km: number;
  /** Under this the target counts as missed. */
  minKm: number;
  /** The most the run may be when the week carries it at `RACE_PLAN.track.share`; null = `km` is the most. */
  stretchKm: number | null;
}
/** Another race on the road and how far it is (a B race counts as a run of that distance). */
export interface OtherRun { date: ISODate; distanceKm: number }
export interface LongTrack {
  /** The week's target by weeks to the race (the race week is 1); null when the week has none. */
  at(wip: number): TrackWeek | null;
  /**
   * The run the week must reach to keep the next target within the growth rule: the rung counted back from it, 0 when no step is
   * needed (a lighter week, a week under the rungs' floor, or none after it). Not needed when the longest of 30 days already is that far.
   */
  stepNeed(wip: number): number;
  /** Km a week should have to carry the track's runs from it on (its own at `share`, the later ones grown back); 0 = none. */
  carryKm(wip: number): number;
  /** Whether the week is a lighter week: every fourth from the third (`lighterWip`: 3, 7, 11 …), unless right after a B race or its recovery. */
  lighter(wip: number): boolean;
  /** The earliest target's week: from it to the taper a build week off a target has no hold on the longest run. */
  spanFrom: number;
  /** Targets dropped because their week was heavy and neither week beside it was free (docs/decisions/fartlek-life-calendar.md). */
  dropped: { wip: number; km: number }[];
}

/** A marathon plan's lighter week by weeks to the race: every fourth from the third, the one right before the taper first (docs/decisions/fartlek-peak-week.md). */
export const lighterWip = (w: number) => w >= 3 && w % 4 === 3;

/**
 * The long-run track of a marathon, from the week the race is in (`raceWeek`) and the other races on the road: the targets of
 * `RACE_PLAN.track`, and before each the rungs counted back with the long run's growth rule (`TUNE.long.stepShare`, at least 1 km, never 10 %
 * over the longest of 30 days), skipping lighter weeks and the weeks of a B race and its recovery, down to `chainFloorKm`.
 * No 30 km+ run within `bNear` weeks of a B race (a B race counts as a run of its distance, which `longestKm` carries).
 * Pure and cheap: the engine asks for it per block and per skeleton.
 */
export function longTrack(raceWeek: ISODate, others: OtherRun[], heavyWeeks: ISODate[] = []): LongTrack {
  const T = RACE_PLAN.track;
  const wipOfDate = (d: ISODate) => (d >= raceWeek ? 1 : 1 + Math.ceil(daysBetween(d, raceWeek) / 7));
  const bs = others.map((o) => ({ wip: wipOfDate(o.date), rec: recoveryRow({ distanceKm: o.distanceKm, priority: "B" })?.weeks ?? 0 }));
  const raceOrRec = (w: number) => bs.some((b) => w <= b.wip && w >= b.wip - b.rec);
  // A lighter week right after a B race or its recovery is a build week (`noLighterAfterRace`). Known absence
  // (docs/decisions/fartlek-life-calendar.md): a heavy build or lighter week is lighter, and the lighter week right after it a build week (`awayRoles`).
  const heavy = new Set(heavyWeeks.map(wipOfDate));
  const heavyL = (w: number) => heavy.has(w) && w >= 3 && !raceOrRec(w);
  // A heavy week takes the place of the rhythm's lighter week right after it (w − 1) or right before it (w + 1), as `awayRoles`.
  const lighter = (w: number) => heavyL(w) || (lighterWip(w) && !raceOrRec(w + 1) && !heavyL(w + 1) && !heavyL(w - 1));
  const skipped = (w: number) => w < 3 || lighter(w) || raceOrRec(w);
  const targets = new Map<number, TrackWeek>();
  const dropped: { wip: number; km: number }[] = [];
  for (const t of T.targets) {
    // A target in a heavy week moves a week earlier, else a week later, else it is dropped.
    const free = (x: number) => x >= 3 && !skipped(x) && !targets.has(x) && !T.targets.some((o) => o.wip === x);
    const wip = heavyL(t.wip) ? [t.wip + 1, t.wip - 1].find(free) ?? 0 : t.wip;
    if (!wip) { dropped.push({ wip: t.wip, km: t.km }); continue; }
    if (skipped(wip)) continue;
    const near = bs.some((b) => Math.abs(b.wip - wip) <= T.bNear);
    const km = near ? Math.min(t.km, T.bNearKm) : t.km;
    targets.set(wip, { km, minKm: Math.min(t.min, km), stretchKm: t.stretch && !near ? T.stretchKm : null });
  }
  // The smallest run that steps up to `k` on the ladder.
  const back = (k: number) => {
    let l = k;
    while (l - 0.5 >= NEXT.easyMinKm && (longRun(l - 0.5, false, null)?.km ?? 0) >= k) l -= 0.5;
    return l;
  };
  // From the race backwards: each build week's run (a target, or the rung before the next week's), and what the week before must reach.
  const rung = new Map<number, number>(), need = new Map<number, number>(), carry = new Map<number, number>();
  let next = 0, nextCarry = 0;
  for (let w = 3; w <= 80; w++) {
    if (skipped(w)) continue;
    const n = next > 0 ? back(next) : 0;
    need.set(w, n >= T.chainFloorKm ? n : 0);
    const own = Math.max(targets.get(w)?.km ?? 0, need.get(w)!);
    rung.set(w, own);
    next = own;
    nextCarry = Math.max(own / T.share, nextCarry / T.carryGrowth);
    carry.set(w, nextCarry);
  }
  return { at: (wip) => targets.get(wip) ?? null, lighter, stepNeed: (wip) => need.get(wip) ?? 0, carryKm: (wip) => carry.get(wip) ?? 0, spanFrom: Math.max(0, ...T.targets.map((t) => t.wip)), dropped };
}

/**
 * The long run of a week at a target: what the ladder allows, but no more than the target (`stretchKm` when the week carries
 * it) and no more than `share` of the week. A week not big enough gets the share, and the target is not reached.
 */
export function trackLong(t: TrackWeek, ladderKm: number, weekKm: number): number {
  const carry = floorHalf(weekKm * RACE_PLAN.track.share);
  const goal = t.stretchKm != null && carry >= t.stretchKm ? t.stretchKm : t.km;
  return Math.max(NEXT.easyMinKm, Math.min(ladderKm, carry, goal));
}

/**
 * The long run of a marathon build week that is not at a target: its usual run (`baseKm`), but at least the rung the next target
 * needs of it when the longest of the last 30 days is not that far yet; the rung never takes more than `share` of the week and
 * never more than the ladder allows. A week inside the track's span has no hold on the longest run (see `offTrackBase`).
 */
export function railLong(baseKm: number, ladderKm: number, weekKm: number, longestKm: number, needKm: number): number {
  const required = needKm > 0 && longestKm < needKm ? Math.min(needKm, floorHalf(weekKm * RACE_PLAN.track.share)) : 0;
  return Math.min(ladderKm, Math.max(baseKm, required));
}

/** A marathon build week inside the track's span but not at a target: the usual share of the week, no hold on the longest run, never over `share`. */
export const offTrackBase = (ladderKm: number, weekKm: number, longestKm: number) =>
  Math.min(longFor(ladderKm, weekKm, longestKm, true, RACE_PLAN.marathonLongShare), floorHalf(weekKm * RACE_PLAN.track.share));

/** Whether a marathon plan's week is in the track's span: from the earliest target to the week before the taper. */
export const inTrackSpan = (track: LongTrack, wip: number) => wip >= 3 && wip <= track.spanFrom;

/** Targets the road's weeks fall short of: a build week, not done, at a target's place with a long run under its `minKm`. */
export function trackShortOf(weeks: { weekStart: ISODate; wip: number; role: string; source: string; longKm: number | null }[], others: OtherRun[], heavyWeeks: ISODate[] = []): { wip: number; target: number; reached: number }[] {
  const any = weeks.find((w) => w.wip >= 1);
  if (!any) return [];
  const track = longTrack(addDays(any.weekStart, (any.wip - 1) * 7), others, heavyWeeks);
  const out: { wip: number; target: number; reached: number }[] = [];
  for (const w of weeks) {
    const e = track.at(w.wip);
    if (e && w.source !== "done" && w.role === "build" && w.longKm != null && w.longKm < e.minKm) out.push({ wip: w.wip, target: e.km, reached: w.longKm });
  }
  for (const d of track.dropped) {
    const w = weeks.find((x) => x.wip === d.wip);
    if (w && w.source !== "done") out.push({ wip: d.wip, target: d.km, reached: w.longKm ?? 0 });
  }
  return out.sort((a, b) => b.wip - a.wip);
}

export interface PhaseLengths { base: number; build: number; specific: number; taper: number }

function lengthsAt(n: number, p: (typeof RACE_PLAN.phases)[RaceKind]): PhaseLengths {
  const taper = Math.min(RACE_PLAN.taperWeeks, n), specific = Math.max(0, Math.min(p.specific, n - taper));
  const step = Math.floor((n - p.anchor) / 4);
  const left = n - taper - specific;
  // Too few weeks for the shortest build and base: base goes first, then build.
  const build = left >= p.build[0] + p.baseMin ? Math.min(clamp(p.build[0] + step, p.build[0], p.build[1]), left - p.baseMin) : Math.min(p.build[0], left);
  return { base: left - build, build, specific, taper };
}

/**
 * Phase lengths for `n` weeks to the race (race week included): the 8-week template (taper and specific) first, then build
 * and base the rest; too few weeks shorten base first, then build. Under 8 weeks the plan takes the template's last weeks.
 */
export function phaseLengths(n: number, kind: RaceKind): PhaseLengths {
  return lengthsAt(n, RACE_PLAN.phases[kind]);
}

/** One phase per week, front to race: base…, build…, specific…, then "taper" × (taper − 1) and "race". */
export function phaseOfWeeks(l: PhaseLengths): PlanPhase[] {
  return [
    ...Array<PlanPhase>(l.base).fill("base"), ...Array<PlanPhase>(l.build).fill("build"), ...Array<PlanPhase>(l.specific).fill("specific"),
    ...Array<PlanPhase>(Math.max(0, l.taper - 1)).fill("taper"), ...(l.taper > 0 ? ["race" as const] : []),
  ];
}

const KIND_RANK: Record<"base" | "build" | "specific" | "recovery", number> = { base: 0, build: 1, specific: 2, recovery: 3 };
/** The block kind of a chunk: the phase most of its weeks have, a tie to the later one; taper and race count as specific. */
export function chunkKind(phases: PlanPhase[]): BlockKind {
  const count = { base: 0, build: 0, specific: 0, recovery: 0 };
  for (const p of phases) count[p === "taper" || p === "race" ? "specific" : p]++;
  return (Object.keys(count) as (keyof typeof count)[]).reduce((a, b) => (count[b] > count[a] || (count[b] === count[a] && KIND_RANK[b] > KIND_RANK[a]) ? b : a), "base");
}

/* ---------- Other races inside the plan ---------- */

export interface OtherRace { date: ISODate; distanceKm: number; name: string }

/**
 * Every other race the runner entered between the plan start and the plan race is honoured; the engine never drops one.
 * `close` lists those inside the plan race's peak block or taper (wip <= 4 of the plan race): still planned as races,
 * but the UI warns (`rp.otherClose`). `chunkStarts` is kept for callers that place them; every race is honoured whatever chunk it is in.
 */
export function otherRacesIn(others: OtherRace[], raceDate: ISODate, chunkStarts: ISODate[]): { honoured: OtherRace[]; close: OtherRace[] } {
  const from = chunkStarts[0] ?? null;
  const honoured = others.filter((o) => o.date < raceDate && (from == null || o.date >= addDays(from, -RECOVERY.lookbackDays))).sort((a, b) => a.date.localeCompare(b.date));
  // The plan race's taper block is its last 2 weeks (raceChunks).
  const close = honoured.filter((o) => wipOf(o.date, raceDate) <= 4 && o.date >= addDays(raceDate, -27));
  return { honoured, close };
}

/* ---------- The projection ---------- */

export interface SkeletonInput {
  kind: RaceKind;
  /** Build in 2:1 blocks instead of 3:1 (shared/profile.ts). */
  careful?: boolean;
  /** A 4:1 block may bring the road in phase (`raceChunks`). */
  long?: boolean;
  race: { date: ISODate; distanceKm: number };
  /** The plan's first week (stored, or the first week projected when there is no plan yet): fixes the phase lengths. */
  planStart: ISODate;
  /** The first week to project: the week after the block just generated, or the next open week. Always >= planStart. */
  firstWeek: ISODate;
  /** Run km of the 3 weeks before `firstWeek`, oldest first: actual where past, the block's planned km where ahead. */
  window: number[];
  /** Proven tolerance from actual run km only. */
  tolerance: Tolerance;
  /** The top build week before `firstWeek` (the block just generated), else tolerance.km: where the next chunk's ramp starts. */
  anchorKm: number;
  /** The biggest build week planned or run since planStart (the taper and recovery reference); 0 = none yet. */
  peakKm: number;
  /** The longest run of the 30 days before `firstWeek` (actual, and the generated block's planned runs): the long-run ladder's start. */
  longestKm: number;
  easyPace: number | null;
  /** Honoured other races (from `otherRacesIn`). */
  others: OtherRace[];
  /** Days off before the block; > RACE_PLAN.back.absorbDays caps the first projected build week. */
  backDays?: number;
  /** The runner's cap on a build week's km for this race (`races.peak_km`); null = none. */
  capKm?: number | null;
  /** Known absence (docs/decisions/fartlek-life-calendar.md): what the week from `weekStart` can hold; null = nothing away. */
  awayAt?: (weekStart: ISODate) => AwayWeek | null;
}
export interface SkeletonWeek { weekStart: ISODate; wip: number; phase: PlanPhase; role: WeekRole; km: number; longKm: number | null; chunk: number }
export interface Skeleton { lengths: PhaseLengths; weeks: SkeletonWeek[]; peakKm: number; longPeak: { weekStart: ISODate; km: number; wip: number } | null }

/** A seed with only what `volumes()` reads; the rest zero or default. */
function chunkSeed(o: Pick<BlockSeed, "startWeek" | "weeks" | "kmBefore" | "tolerance" | "roles" | "anchorKm" | "race" | "raceDate" | "recovery" | "backKm" | "otherRaces" | "longestKm" | "away"> & { raceKind?: RaceKind; capKm?: number | null; track?: BlockSeed["track"] }): BlockSeed {
  return {
    ...o, ctl: 0, atl: 0, past: [], runDays: [], longRunDay: 0, threshold: null, refs: {} as StepRefs, crossMin: 0,
    lighterLast: false, goalKm: null, buildWeeksDone: 0, hardBefore: false, rung: 0, tempoPace: null, firstWeekMax: null,
  };
}

/** Recovery week's long run (as in `weeksFor`). */
const recoveryLong = (km: number) => Math.max(NEXT.easyMinKm, Math.min(RECOVERY.longMaxKm, floorHalf(km * RECOVERY.longShare)));

export function projectSkeleton(input: SkeletonInput): Skeleton {
  const { kind, race } = input;
  const n0 = wipOf(input.planStart, race.date);
  const lengths = phaseLengths(Math.max(1, n0), kind);
  const phases = phaseOfWeeks(lengths);
  const phaseAt = (ws: ISODate): PlanPhase => phases[Math.floor(daysBetween(input.planStart, ws) / 7)] ?? phases.at(-1) ?? "base";
  const raceWeek = addDays(input.firstWeek, (wipOf(input.firstWeek, race.date) - 1) * 7);
  const win = [...input.window];
  let anchor = input.anchorKm, peak = input.peakKm, longest = input.longestKm;
  const weeks: SkeletonWeek[] = [];
  const hold = RACE_PLAN.longPeak[kind];
  const marathon = kind === "marathon";
  // A marathon's track (RACE_PLAN.track) and its 30-day window on the longest run: what was run (planned) falls out of the window.
  const awayAt = (ws: ISODate) => input.awayAt?.(ws) ?? null;
  const heavy = Array.from({ length: Math.max(0, wipOf(input.firstWeek, race.date)) }, (_, k) => addDays(input.firstWeek, k * 7)).filter((ws) => awayAt(ws)?.heavy);
  const track = marathon ? longTrack(raceWeek, input.others, heavy) : null;
  const trackSeed = marathon ? { raceDate: race.date, others: input.others.map((o) => ({ date: o.date, distanceKm: o.distanceKm })), heavy } : undefined;
  const runs: { ws: ISODate; km: number }[] = [];
  const longestAt = (ws: ISODate) => {
    if (!marathon) return longest;
    const win30 = (from: ISODate, days: number) => daysBetween(from, ws) >= 0 && daysBetween(from, ws) <= days;
    return Math.max(win30(input.firstWeek, 21) ? input.longestKm : 0, ...runs.filter((r) => win30(r.ws, RACE_PLAN.track.windowWeeks * 7)).map((r) => r.km));
  };

  const longOf = (role: WeekRole, km: number, wip: number, phase: PlanPhase, ws: ISODate): number | null => {
    if (role === "race") return null;
    const away = awayAt(ws);
    if (away && away.longRunDay == null) return null;
    if (role === "recovery") return recoveryLong(km);
    const lighter = role !== "build";
    // The lighter week right before the taper keeps its long run at `TUNE.lighter.beforeTaper` of the longest (as `volumes` plans it).
    const preTaper = role === "lighter" && wip === TAPER.weeks + 1;
    const longestNow = longestAt(ws);
    // A marathon's build and race-phase weeks may give the long run more of the week.
    const share = !lighter && marathon && (phase === "build" || phase === "specific") ? RACE_PLAN.marathonLongShare : 0;
    const lp = longRun(longestNow, lighter, input.easyPace, longestNow, marathon, preTaper ? tune().lighter.beforeTaper : undefined);
    const entry = !lighter && track ? track.at(wip) : null;
    let long: number;
    if (lp && entry) long = trackLong(entry, lp.km, km);
    else if (lp && !lighter && track) {
      const inSpan = inTrackSpan(track, wip) && (phase === "build" || phase === "specific");
      long = railLong(inSpan ? offTrackBase(lp.km, km, longestNow) : longFor(lp.km, km, longestNow, lighter, share), lp.km, km, longestNow, track.stepNeed(wip));
    } else long = lp ? longFor(lp.km, km, longestNow, lighter && !preTaper, share) : floorHalf(km * NEXT.longShare);
    if (role === "build" && wip >= hold.holdTo && wip <= hold.holdFrom && longestNow > 0) long = Math.min(long, longestNow);
    return long;
  };

  const n = wipOf(input.firstWeek, race.date);
  if (n >= 1) {
    // B races before the template land on a lighter week (docs/decisions/fartlek-phased-road.md, 9).
    const chunks = raceChunks(n, input.careful, input.long, input.others.filter((o) => o.date >= input.firstWeek && o.date < race.date).map((o) => n - Math.floor(daysBetween(input.firstWeek, o.date) / 7)));
    let cs = input.firstWeek;
    chunks.forEach((c, ci) => {
      const end = addDays(cs, c.weeks * 7 - 1);
      let roles: WeekRole[] = [...c.roles];
      const planRole = (i: number) => c.roles[i];
      // An other race's week is a race week, unless it is a plan-race taper or race week (then only its day is the race).
      const inChunk = input.others.filter((o) => o.date >= cs && o.date <= end);
      for (const o of inChunk) {
        const i = Math.floor(daysBetween(cs, o.date) / 7);
        if (planRole(i) !== "taper" && planRole(i) !== "race") roles[i] = "race";
      }
      // Recovery after an other race (in this chunk or before it), never over the plan race's taper or race weeks. Of several,
      // the one whose recovery reaches furthest (the seed holds one recovery race).
      const recs = input.others.filter((o) => o.date <= end && recoveryRow({ distanceKm: o.distanceKm, priority: "B" }))
        .map((o) => ({ o, rr: recoveryRoles({ date: o.date, distanceKm: o.distanceKm, priority: "B" }, cs, c.weeks) }))
        .filter((x) => x.rr.some(Boolean));
      const rec = recs.reduce<(typeof recs)[number] | null>((a, b) => (!a || b.rr.filter(Boolean).length + b.rr.lastIndexOf("recovery") > a.rr.filter(Boolean).length + a.rr.lastIndexOf("recovery") ? b : a), null);
      if (rec) {
        const rr = rec.rr.map((r, i) => (r && planRole(i) !== "taper" && planRole(i) !== "race" && roles[i] !== "race" ? r : null));
        roles = withRecovery(roles, rr) ?? roles;
      }
      roles = noLighterAfterRace(roles, weeks.at(-1)?.role ?? null);
      // Known absence: a heavy week is the lighter week (docs/decisions/fartlek-life-calendar.md).
      const away = Array.from({ length: c.weeks }, (_, i) => awayAt(addDays(cs, i * 7)));
      const prev = weeks.at(-1);
      roles = awayRoles(roles, away.map((a) => !!a?.heavy), !!prev && prev.role === "lighter" && !!awayAt(prev.weekStart)?.heavy, !!awayAt(addDays(cs, c.weeks * 7))?.heavy);
      const holdsPlanRace = race.date >= cs && race.date <= end;
      const recovery: RecoveryRace | null = rec ? { date: rec.o.date, distanceKm: rec.o.distanceKm, priority: "B", peakKm: peak > 0 ? peak : null } : null;
      const seed = chunkSeed({
        startWeek: cs, weeks: c.weeks, kmBefore: win.slice(-3), tolerance: input.tolerance, roles, anchorKm: anchor, longestKm: longest, capKm: input.capKm ?? null,
        race: holdsPlanRace ? { date: race.date, priority: "A" } : null, raceDate: race.date, raceKind: kind, recovery,
        backKm: ci === 0 && (input.backDays ?? 0) > RACE_PLAN.back.absorbDays ? floorHalf(RACE_PLAN.back.share * anchor) : null,
        otherRaces: inChunk.map((o) => ({ date: o.date, distanceKm: o.distanceKm })), track: trackSeed,
        ...(away.some(Boolean) ? { away } : {}),
      });
      const vols = projectVolumes(seed);
      vols.forEach((v, i) => {
        const ws = addDays(cs, i * 7);
        const wip = wipOf(ws, race.date);
        const longKm = longOf(v.role, v.km, wip, phaseAt(ws), ws);
        if (longKm != null && v.role !== "recovery") { longest = Math.max(longest, longKm); runs.push({ ws, km: longKm }); }
        // Another race of the week is a run of its distance: a half on the way counts as a long run done.
        if (marathon) for (const o of inChunk) if (o.date >= ws && o.date <= addDays(ws, 6)) { longest = Math.max(longest, o.distanceKm); runs.push({ ws, km: o.distanceKm }); }
        weeks.push({ weekStart: ws, wip, phase: phaseAt(ws), role: v.role, km: v.km, longKm, chunk: ci });
        win.push(v.km);
      });
      const builds = vols.filter((v) => v.role === "build").map((v) => v.km);
      anchor = Math.max(anchor, ...builds);
      peak = Math.max(peak, ...builds);
      cs = addDays(end, 1);
    });
  }

  // Recovery after the plan race: one more chunk of recovery weeks, as `volumes()` sizes them.
  const row = recoveryRow({ distanceKm: race.distanceKm, priority: "A" });
  if (row) {
    const recStart = addDays(raceWeek, 7);
    const seed = chunkSeed({
      startWeek: recStart, weeks: row.weeks, kmBefore: win.slice(-3), tolerance: input.tolerance, roles: Array<WeekRole>(row.weeks).fill("recovery"),
      anchorKm: anchor, longestKm: longest, race: null, recovery: { date: race.date, distanceKm: race.distanceKm, priority: "A", peakKm: peak > 0 ? peak : null }, backKm: null,
    });
    projectVolumes(seed).forEach((v, k) => {
      const ws = addDays(recStart, k * 7);
      if (ws < input.firstWeek) return;
      weeks.push({ weekStart: ws, wip: wipOf(ws, race.date), phase: "recovery", role: "recovery", km: v.km, longKm: recoveryLong(v.km), chunk: -1 });
    });
  }

  const longs = weeks.filter((w) => w.wip >= 2 && w.longKm != null);
  const top = Math.max(0, ...longs.map((w) => w.longKm!));
  const lp = longs.find((w) => w.longKm === top);
  return { lengths, weeks, peakKm: peak, longPeak: lp && top > 0 ? { weekStart: lp.weekStart, km: top, wip: lp.wip } : null };
}

/* ---------- The road, as the UI shows it ---------- */

export interface PhaseBand { phase: PlanPhase; from: ISODate; weeks: number; km: number }
/** Consecutive weeks with the same phase as one band; km = the sum of the weeks' km (null km counts 0). */
export function bandsOf(weeks: { weekStart: ISODate; phase: PlanPhase; km: number | null }[]): PhaseBand[] {
  const out: PhaseBand[] = [];
  for (const w of weeks) {
    const last = out.at(-1);
    if (last && last.phase === w.phase) { last.weeks++; last.km = Math.round((last.km + (w.km ?? 0)) * 10) / 10; }
    else out.push({ phase: w.phase, from: w.weekStart, weeks: 1, km: w.km ?? 0 });
  }
  return out;
}

export interface RoadWeek {
  weekStart: ISODate; wip: number; phase: PlanPhase; role: WeekRole;
  /** done: actual run km; block: the week's target (week_targets, else planned sessions); now: the suggestion shown; skeleton: the projection. */
  source: "done" | "block" | "now" | "skeleton";
  km: number | null; longKm: number | null;
}
export interface RaceRoad {
  race: { id: number; name: string; date: ISODate; distanceKm: number; kind: RaceKind; goalSeconds: number | null };
  planStart: ISODate; weeksToRace: number; lengths: PhaseLengths;
  weeks: RoadWeek[]; bands: PhaseBand[];
  /** The first week inside RACE_PHASE.weeks: race-pace sessions from here. */
  racePaceFrom: ISODate | null;
  longPeak: { weekStart: ISODate; km: number; wip: number } | null;
  /** Under RACE_PLAN.phases[kind].minWeeks at the plan's start; `suggestedSeconds` = today's prediction, rounded up to the minute, when slower than the goal (or no goal). */
  short: { minWeeks: number; goalSeconds: number | null; suggestedSeconds: number | null } | null;
  warnings: ("longShort" | "longTrackShort" | "awayTaper" | "awayKeyLong" | "reach")[];
  /** The road falls short of what the race needs (`reachOf`, warning `reach`); null or absent when it reaches it. */
  reach?: Reach | null;
  /** A marathon's long-run track (RACE_PLAN.track): the targets the road's long runs fall short of, the biggest target first; empty when it reaches them. */
  trackShort: { wip: number; target: number; reached: number }[];
  /** The other race whose week lies within `RACE_PLAN.track.raceBeforeWeeks` before a missed target: the race and its recovery took the weeks (the warning names it); null = none. */
  trackShortRace: string | null;
  /** The peak-week cap: the runner's (`races.peak_km`), the suggestion (RACE_PLAN.capSuggest[kind] × the proven peak week) and that peak. */
  cap: { km: number | null; suggestedKm: number | null; provenKm: number; factor: number };
  /** Every other race in the plan (all are honoured); `close` = inside the plan race's peak block or taper, shown with `rp.otherClose`. */
  others: { name: string; date: ISODate; close: boolean }[];
  stored: boolean; computedOn: ISODate | null;
}

/** What a road reaches against `RACE_PLAN.reach`, when it falls short: its biggest week and longest run, and the weeks it would take. */
export interface Reach { kind: RaceKind; peakKm: number; longKm: number; need: { weekKm: number; longKm: number }; weeksNeeded: number | null }

/**
 * Weeks to the race (race week included) a runner at `weekKm` with a longest run of `longKm` needs to reach `RACE_PLAN.reach[kind]`,
 * on the engine's own growth: build weeks of `NEXT.lowStepKm` under `NEXT.lowVolumeKm`, then `TUNE.ramp.week`; every fourth week
 * lighter; the long run up its ladder (`TUNE.long.stepShare`, at least `stepMinKm`, never past the spike rule) within its share of
 * the week; reached by
 * `RACE_PLAN.longPeak[kind].by` weeks out. A rough count, to name a later race, never to plan one. Null past `max` weeks.
 */
export function weeksToReach(kind: RaceKind, weekKm: number, longKm: number, max = 80): number | null {
  const need = RACE_PLAN.reach[kind], T = tune();
  let v = Math.max(weekKm, NEXT.startKm), l = longKm > 0 ? longKm : floorHalf(v * NEXT.longShare);
  for (let i = 0; i < max; i++) {
    if (v >= need.weekKm && l >= need.longKm) return i + RACE_PLAN.longPeak[kind].by;
    if (i % 4 === 3) continue;
    v = v < NEXT.lowVolumeKm ? v + NEXT.lowStepKm : v * (1 + T.ramp.week);
    const share = kind === "marathon" ? RACE_PLAN.marathonLongShare : longShareAt(v);
    l = Math.max(l, Math.min(l + Math.max(T.long.stepMinKm, l * T.long.stepShare), l * (1 + NEXT.spike), floorHalf(v * share)));
  }
  return null;
}

/**
 * The road's reach (`Reach`) when its biggest week or longest run falls short of `RACE_PLAN.reach` and the growth count agrees that
 * `weeksToRace` is too few, else null. Both, because the projection plans the long runs carefully and the count is rough: a road
 * the count says is long enough mostly gets there once its blocks are made.
 */
export function reachOf(kind: RaceKind, weeks: { km: number | null; longKm: number | null }[], weeksToRace: number, planned = false): Reach | null {
  const need = RACE_PLAN.reach[kind];
  const peakKm = Math.max(0, ...weeks.map((w) => w.km ?? 0)), longKm = Math.max(0, ...weeks.map((w) => w.longKm ?? 0));
  if (peakKm >= need.weekKm && longKm >= need.longKm) return null;
  const first = weeks.find((w) => (w.km ?? 0) > 0);
  const weeksNeeded = weeksToReach(kind, first?.km ?? 0, first?.longKm ?? 0);
  if (weeksNeeded == null || weeksNeeded > weeksToRace) return { kind, peakKm, longKm, need, weeksNeeded };
  // Every week to the race is planned (the template is planned at once, docs/decisions/fartlek-phased-road.md): what the plan
  // reaches is known, so a shortfall is said even where the rough count of weeks would have been enough; it names no week count.
  return planned ? { kind, peakKm, longKm, need, weeksNeeded: null } : null;
}

/** The first week from which the race phase's sessions run (RACE_PHASE.weeks before the race, race week included). */
export const racePaceFromOf = (weeks: { weekStart: ISODate; wip: number }[]) => weeks.find((w) => w.wip >= 1 && w.wip <= RACE_PHASE.weeks)?.weekStart ?? null;
