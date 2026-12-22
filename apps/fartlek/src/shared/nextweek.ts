import type { Slot } from "./slot";
import { addDays, daysBetween, weekday, type ISODate } from "./dates";
import type { PhaseSeed } from "./racephase";
import type { RecoveryRace } from "./blockplan";
import { FORM, formPct, underFloor, plusLoad, stepLoad, type DayLoad } from "./load";
import { COACH, crossLoadPerDay, itemLoad } from "./coach";
import { easyPaceOf, stepTotals, stridesRepeat, SUB_SHARE, THRESHOLD_WARM_COOL_MIN, withStrides, type StepDef, type StepRefs, type StepTarget, type WorkoutSteps } from "./steps";
import type { SessionView } from "./compliance";
import type { CrossSport, Effort, Threshold, Workout } from "./types";
import { longShareAt, tune } from "./tuning";
import { activeGuards, intensityOf, isKeySession, loadKm, longLimits, mayFollowLong, mayPrecedeLong, qualityShareFor, roomBesideLong, type IntensityClass } from "./guards";
import { floorHalf, half, r1, r2 } from "./num";


/*
 * "Suggest next week" (docs/decisions/fartlek-suggest-week.md, fartlek-key-sessions-first.md): the key
 * sessions first, then volume. The long run steps up on its own ladder (the longest run of the last 30 days
 * + 1 km, never more than 10 % over it), the threshold session takes the next rung of its ladder, and easy
 * zone 2 runs fill the rest of the week's km. Then one dial, form as a share of fitness: a week too hard gets
 * a shorter threshold session, then fewer zone 2 km; a calm week gets a faster finish on the long run and is
 * left at that (docs/decisions/fartlek-form-relative.md). Every try is kept for the "testing sessions" animation.
 * The result is only a starting point: the client re-evaluates whatever the runner changes with `evaluate`.
 * Pure: the server gathers the seed, the client gets it back to evaluate edits live.
 */

export type Thr = { reps: number; min: number; rest: number; /** VO2max intervals (`VO2`), not threshold reps; `alt`: the threshold session they replace. */ vo2?: boolean; alt?: Thr;
  /** A base week's rotating session in the threshold session's place (`BASE_ROTATION`); `alt` is the threshold session. */ focus?: Focus };

/**
 * VO2max intervals (docs/decisions/fartlek-vo2-intervals.md): in a race plan's build phase (from `BlockSeed.buildFrom` to the race
 * phase, docs/decisions/fartlek-phased-road.md, step 5), every other week (even `wip`), and base's turn in `BASE_ROTATION`, trades its threshold session for intervals at about 5 km pace, `fasterSec` per km under threshold pace (Daniels'
 * I pace), with as long a jog between. The biggest rung whose work stays under `workOfWeek` of the week's km. Only from `minWeekKm`
 * a week: under it the threshold session is the better use of the one hard day (a base comes first).
 */
export const VO2 = {
  fasterSec: 15, workOfWeek: 0.08, minWeekKm: 35,
  rungs: [{ reps: 4, min: 3, rest: 3 }, { reps: 5, min: 3, rest: 3 }, { reps: 6, min: 3, rest: 3 }, { reps: 5, min: 4, rest: 3 }, { reps: 6, min: 4, rest: 3 }],
} as const;

/**
 * Base rotates its quality (docs/decisions/fartlek-phased-road.md, step 5): a base week's main session goes round threshold,
 * tempo, fartlek, hill repeats and VO2max, by the calendar from `epoch`, so VO2 comes about once a block. Outside an A race's plan
 * the runner is in base for good. Fartlek's own style only, from `minWeekKm` (a small week keeps its own fartlek). The threshold
 * ladder climbs only in its own weeks. Each session is sized from the threshold rung it replaces (its minutes of work).
 */
export type Focus = "tempo" | "fartlek" | "hills";
export const BASE_ROTATION = {
  order: ["threshold", "tempo", "fartlek", "hills", "vo2"] as const,
  epoch: "2026-01-05",
  minWeekKm: 35,
  /** One continuous run `slowerSec` over threshold pace, the rung's minutes of work within `minMin`–`maxMin`. */
  tempo: { slowerSec: 15, minMin: 20, maxMin: 35 },
  /** `workMin` on at `fasterSec` under threshold pace, `restMin` easy, the rung's minutes over two, `minReps`–`maxReps` times. */
  fartlek: { workMin: 2, restMin: 1, fasterSec: 5, minReps: 6, maxReps: 10 },
  /** `workMin` hard uphill (zone 4), jog down `restMin`, the rung's minutes over three, `minReps`–`maxReps` times; on a treadmill at `incline` %. */
  hills: { workMin: 1, restMin: 1.5, minReps: 6, maxReps: 10, incline: [6, 8] },
} as const;
export type BaseSlot = (typeof BASE_ROTATION.order)[number];

/** The base week's session by the calendar. */
export function baseSlotOf(weekStart: ISODate): BaseSlot {
  const n = BASE_ROTATION.order.length, k = Math.floor(daysBetween(BASE_ROTATION.epoch, weekStart) / 7);
  return BASE_ROTATION.order[((k % n) + n) % n];
}

/** A rotating session's steps, sized from the threshold rung `s` it replaces. */
export function focusSteps(s: Thr, focus: Focus, refs: Pick<StepRefs, "thresholdPace">, cool = THRESHOLD_WARM_COOL_MIN, warm = THRESHOLD_WARM_COOL_MIN): WorkoutSteps {
  const work = s.reps * s.min, tp = refs.thresholdPace;
  const clampN = (x: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, x));
  const easy = (min: number) => ({ kind: "step" as const, step: { min, target: { kind: "easy" as const } } });
  if (focus === "tempo") {
    const T = BASE_ROTATION.tempo;
    const target: StepTarget = tp ? { kind: "pace", secPerKm: tp + T.slowerSec } : { kind: "zone", zone: 3 };
    return { v: 1, items: [easy(warm), { kind: "step", step: { min: clampN(Math.round(work / 5) * 5, T.minMin, T.maxMin), target } }, easy(cool)] };
  }
  if (focus === "fartlek") {
    const F = BASE_ROTATION.fartlek;
    const target: StepTarget = tp ? { kind: "pace", secPerKm: tp - F.fasterSec } : { kind: "zone", zone: 4 };
    return { v: 1, items: [easy(warm), { kind: "repeat", times: clampN(Math.round(work / F.workMin), F.minReps, F.maxReps), work: { min: F.workMin, target }, rest: { min: F.restMin, target: { kind: "easy" } } }, easy(cool)] };
  }
  const H = BASE_ROTATION.hills;
  return { v: 1, items: [easy(warm), { kind: "repeat", times: clampN(Math.round(work / 3), H.minReps, H.maxReps), work: { min: H.workMin, target: { kind: "zone", zone: 4 } }, rest: { min: H.restMin, target: { kind: "jog" } } }, easy(cool)] };
}

/**
 * Spice the long run (docs/decisions/fartlek-phased-road.md, step 6): every other build week in base and build (by the calendar from
 * `epoch`, never in the race phase, a lighter week or when the long run already has a faster finish) the long run comes with an
 * offer, never a change: Progressivt (the last `progressive.share` stepping down `progressive.steps` s/km over marathon pace to it),
 * Snabb avslutning (the last `fastFinish` km at marathon pace) or Kuperat (a hilly route); easy stays the default ("Behåll lugnt").
 * Only from `fromKm`.
 */
export type Spice = "progressive" | "fastFinish" | "hilly";
export const SPICE = { epoch: "2026-01-05", fromKm: 14, progressive: { share: 1 / 3, steps: [30, 15, 0] }, fastFinish: { share: 0.12, minKm: 2, maxKm: 4 } } as const;
export const spiceWeek = (weekStart: ISODate) => (((Math.floor(daysBetween(SPICE.epoch, weekStart) / 7) % 2) + 2) % 2) === 0;

/** Idag's offer for the week's easy long run (server/spice.ts): its km, marathon pace (s/km), the steps of each choice and the fast finish's km. */
export interface SpiceOffer { workout: Workout; km: number; mp: number; offers: { progressive: WorkoutSteps; fastFinish: WorkoutSteps }; fastKm: number }

/** The offers' steps for a long run of `km` at marathon pace `mp` (s/km). */
export function spiceSteps(km: number, mp: number): { progressive: WorkoutSteps; fastFinish: WorkoutSteps } {
  const P = SPICE.progressive, F = SPICE.fastFinish;
  const last = half(km * P.share), part = r1(last / P.steps.length);
  const fast = Math.min(F.maxKm, Math.max(F.minKm, half(km * F.share)));
  return {
    progressive: { v: 1, items: [
      { kind: "step", step: { km: r1(km - part * P.steps.length), target: { kind: "easy" } } },
      ...P.steps.map((over) => ({ kind: "step" as const, step: { km: part, target: { kind: "pace" as const, secPerKm: Math.round(mp + over) } } })),
    ] },
    fastFinish: { v: 1, items: [
      { kind: "step", step: { km: r1(km - fast), target: { kind: "easy" } } },
      { kind: "step", step: { km: fast, target: { kind: "pace", secPerKm: Math.round(mp) } } },
    ] },
  };
}

/** A VO2 session's steps: warm-up, the reps at `VO2.fasterSec` under threshold pace (zone 5 without one), jogs between, cool-down. */
export function vo2Steps(s: Thr, refs: Pick<StepRefs, "thresholdPace">, cool = THRESHOLD_WARM_COOL_MIN, warm = THRESHOLD_WARM_COOL_MIN): WorkoutSteps {
  const target: StepTarget = refs.thresholdPace ? { kind: "pace", secPerKm: refs.thresholdPace - VO2.fasterSec } : { kind: "zone", zone: 5 };
  return { v: 1, items: [
    { kind: "step", step: { min: warm, target: { kind: "easy" } } },
    { kind: "repeat", times: s.reps, work: { min: s.min, target }, rest: { min: s.rest, target: { kind: "jog" } } },
    { kind: "step", step: { min: cool, target: { kind: "easy" } } },
  ] };
}

export const NEXT = {
  /**
   * A week or block that starts with less room than this (points of form, % of fitness) over `FORM.heavy` starts lighter:
   * it has nowhere left to build (docs/decisions/fartlek-form-window.md). The same room `BLOCK.fit.slack` gives a tired start.
   */
  startRoom: 5,
  /** Long run share of the week when there is no run in the last 30 days to step up from. */
  longShare: 0.28,
  /**
   * No session more than this over the longest run of the last `spikeDays` days. A single session over it
   * was linked to more overuse injuries than changes in weekly km (Frandsen et al., BJSM 2025, 5 205 runners).
   */
  spike: 0.1,
  spikeDays: 30,
  /**
   * The long run never goes past this many km, or this many minutes at easy pace, whichever comes first: one ceiling for plain and
   * key long runs alike, and 3.5 hours (`marathonMin`) instead of 3 in a marathon plan. A ceiling, not a target: the marathon's
   * long-run track aims at 30 km (docs/decisions/fartlek-marathon-long-run-plan.md).
   */
  longCeiling: { km: 32, min: 180, marathonMin: 210 },
  /**
   * Time at threshold (the reps, not warm-up and jogs) a week: at most this share of the week's run km, but
   * never less than the ladder's first rung (3 × 8). So the threshold session stays on 3 × 8 while the
   * volume is built and climbs once the week holds more (from about 45 km at 4:15/km). Daniels has 10 %
   * for one session; 15 % leaves room for a session worth doing at a club runner's volume.
   */
  qualityMax: 0.15,
  /**
   * With a second session just under threshold, all the quality work (threshold and the second session's reps) may take this
   * share of the week's run km. Sub-threshold reps tire less than reps at threshold, which is how the Norwegian amateur model
   * fits more of them in. At a threshold of 4:45/km, 3 × 8 and 6 × 5 min undertröskel fit from about 56 km a week.
   */
  qualityMaxTwo: 0.2,
  /**
   * With three sessions (threshold and two undertröskel), the quality reps may take this share: the Norwegian amateur model
   * runs at 20–25 % under threshold. Experience rather than studies; the runner chose the upper end. At 4:45/km 3 × 8, 6 × 5
   * and 10 × 3 min fit from about 69 km a week (docs/decisions/fartlek-second-threshold.md, step 3).
   */
  qualityMaxThree: 0.25,
  /** With fewer run days than this and a week of at least `moreDaysKm`, the dialog suggests another run day. */
  moreDays: 4,
  moreDaysKm: 30,
  /** No session is planned shorter than this (a long run, a recovery week's long run, a double). */
  easyMinKm: 3,
  /** A week's rest this far under `easyMinKm` is planned as an easy run of `easyMinKm` rather than left out. */
  easyLiftKm: 1,
  /**
   * An easy run is at least this many minutes at easy pace (`easyFloorKm`), or `easyFloorFallbackKm` without one: a week
   * that can't fill its run days at that length leaves a day free, so the others grow towards medium-long runs instead of
   * many 3.5 km runs (docs/decisions/fartlek-form-window.md).
   */
  easyFloorMin: 30,
  easyFloorFallbackKm: 5,
  /** A week for someone with no run history. */
  startKm: 15,
  /**
   * At low volume a build week may always grow this many km, even when that is more than +10 %
   * (docs/decisions/fartlek-low-volume-growth.md): 10 % of 20 km is 2 km, which holds a runner at low volume for months.
   * Injury risk follows single sessions far over the longest run of 30 days more than weekly km (the spike rule stays);
   * the km-ramp limit (`COACH.rampCap`) still holds.
   */
  lowStepKm: 2.5,
  /** A block's ramp climbs `lowStepKm` a build week only while the load it starts from is under this; above it the ramp's shares rule. */
  lowVolumeKm: 40,
  /**
   * The threshold ladder: reps × minutes with minutes of jog between, one rung a week. At most 20 min a rep
   * and 40 min at threshold a session; at 2 × 20 it starts over with one rep more. The last rung repeats.
   */
  ladder: [
    { reps: 3, min: 8, rest: 2 }, { reps: 3, min: 10, rest: 2 }, { reps: 3, min: 12, rest: 2 }, { reps: 2, min: 20, rest: 3 },
    { reps: 4, min: 8, rest: 2 }, { reps: 4, min: 10, rest: 2 },
  ] as const satisfies readonly Thr[],
  /** The threshold session of a lighter week. */
  lighterThr: { reps: 3, min: 6, rest: 2 } as const satisfies Thr,
  /**
   * The second quality session, "undertröskel" (about half-marathon pace), has a ladder of its own: longer reps, never faster
   * (docs/decisions/fartlek-second-threshold.md). Only with `secondMinDays` run days and when the week holds both sessions
   * (`qualityMaxTwo`). While it climbs the threshold session stays on the first rung; from its last rung the threshold session climbs on.
   */
  subLadder: [
    { reps: 6, min: 5, rest: 1 }, { reps: 4, min: 8, rest: 1 }, { reps: 3, min: 12, rest: 1.5 }, { reps: 5, min: 8, rest: 1 },
  ] as const satisfies readonly Thr[],
  secondMinDays: 5,
  /**
   * Step 3: a third quality session, short undertröskel reps with a ladder of their own, from this many run days and when the
   * week holds all three (`qualityMaxThree`). It climbs once the second session is on its last rung; the threshold session
   * climbs once both are. One of the undertröskel sessions may be the day before the long run, which is then all easy.
   */
  shortLadder: [
    { reps: 10, min: 3, rest: 1 }, { reps: 12, min: 3, rest: 1 }, { reps: 8, min: 4, rest: 1 }, { reps: 10, min: 4, rest: 1 },
  ] as const satisfies readonly Thr[],
  thirdMinDays: 6,
  /** Undertröskel reps this long or shorter are the third session's (short reps); longer ones the second's. */
  shortRepMaxMin: 4,
  /**
   * An easy run is at most this many minutes at easy pace (`easyMaxFallbackKm` without one). A week whose easy runs can't carry
   * the rest under it falls short, and the run-day advice offers another day or doubles: at 100 km a week that is six or seven
   * runs, not five with 25 km easy runs.
   */
  easyMaxMin: 75,
  easyMaxFallbackKm: 15,
  /**
   * The faster finish of a long run: a quarter of it, 3–5 km, from long runs of 8 km. At marathon pace from threshold
   * (`mpFromThreshold`), or goal pace + 10 s/km within 16 weeks of an A race with a goal time.
   */
  tempo: { share: 0.25, minKm: 3, maxKm: 5, fromKm: 8, racePlus: 10, raceWeeks: 16 },
  /** Re-entry, up to a load already handled (the tolerance): at most this on the growth base a week. */
  reentryGrowth: 1.3,
  /**
   * The first week after a short break (the week before empty, a run week in the three before) may be this share of the tolerance
   * (`RACE_PLAN.back.share` reads it too): the empty weeks in the growth base made it 40 % of the level before a two-week holiday
   * (docs/decisions/fartlek-edge-life.md).
   */
  breakShare: 0.7,
  /**
   * The spike rule's 30 days (`spikeDays`) don't count days in a stretch of more than `RACE_PLAN.back.absorbDays` without a run,
   * when those come to this many or fewer: two weeks away don't drop the long run from before them; a longer stop is a real
   * break, and the long run starts again (docs/decisions/fartlek-edge-life.md).
   */
  spikeBreakDays: 21,
  /** Weeks under this km keep their threshold session shorter than the ladder's first rung (a new runner's small weeks). */
  floorFromKm: 20,
  /** Easy runs a week that end with strides (4 × 20 s): speed and economy for almost no load. */
  stridesPerWeek: 1,
} as const;

/** The ladder's rung `i` (the last one repeats). */
export const rung = (i: number): Thr => ({ ...NEXT.ladder[Math.max(0, Math.min(i, NEXT.ladder.length - 1))] });

/**
 * The rung of `L` a session's reps sit on: same number of reps, minutes within `RUNG_SLACK_MIN` (reps planned by distance are rounded,
 * 3 x 2 km at 4:15 reads 8.5 min); the nearest if several. -1 when none.
 */
const RUNG_SLACK_MIN = 0.6;
export function rungIndex(L: readonly Thr[], r: { reps: number; min: number }): number {
  let best = -1, gap = RUNG_SLACK_MIN + 1e-9;
  L.forEach((x, i) => { const d = Math.abs(x.min - r.min); if (x.reps === r.reps && d < gap) { best = i; gap = d; } });
  return best;
}

/** The threshold reps of a session: the first repeat at threshold, as reps and minutes (km reps at `pace` s/km). */
export function thresholdReps(s: WorkoutSteps | null, pace: number | null = null): { reps: number; min: number } | null {
  const r = s?.items.find((x) => x.kind === "repeat" && x.work.target?.kind === "threshold");
  if (!r || r.kind !== "repeat") return null;
  const min = r.work.min ?? (r.work.km != null && pace ? (r.work.km * pace) / 60 : null);
  return min != null ? { reps: r.times, min } : null;
}

/**
 * The rung after a session that was run: the next one when it is on the ladder, else the first rung with
 * more minutes at threshold than it had. Nothing to go on: the first rung.
 */
export function nextRung(s: WorkoutSteps | null, pace: number | null = null): number {
  const r = thresholdReps(s, pace);
  if (!r) return 0;
  const at = rungIndex(NEXT.ladder, r);
  if (at >= 0) return Math.min(at + 1, NEXT.ladder.length - 1);
  const more = NEXT.ladder.findIndex((x) => x.reps * x.min > r.reps * r.min);
  return more >= 0 ? more : NEXT.ladder.length - 1;
}

/** Whether a session has reps of `kind` (threshold, or the second session's undertröskel). */
export const hasReps = (s: WorkoutSteps, kind: "threshold" | "sub") => s.items.some((x) => x.kind === "repeat" && x.work.target?.kind === kind);

/** The reps of a session's first repeat at `kind`, as reps and minutes (km reps at `pace` s/km). */
function repsAt(s: WorkoutSteps | null, kind: "threshold" | "sub", pace: number | null): { reps: number; min: number } | null {
  const r = s?.items.find((x) => x.kind === "repeat" && x.work.target?.kind === kind);
  if (!r || r.kind !== "repeat") return null;
  const min = r.work.min ?? (r.work.km != null && pace ? (r.work.km * pace) / 60 : null);
  return min != null ? { reps: r.times, min } : null;
}

/** Outcomes of a threshold session that count as run, or still to run: a missed or struck one doesn't. */
const RAN = new Set<SessionView["outcome"]>(["done", "short", "to_do", "upcoming"]);

/**
 * The threshold rung for a session on `date`: the one after the last threshold session before it that was
 * run (matched to an activity) or is still to run. A missed one leaves the rung where it was, like a missed
 * long run leaves the long run's step. Race-phase sessions (tagged, planned as threshold) are not the ladder.
 */
export function rungBefore(date: ISODate, sessions: SessionView[], pace: number | null): number {
  // A session shorter than the first rung (a lighter week's 3 × 6, the race week's 4 × 3, a small week's) is not a step:
  // the ladder goes on from the session before it instead of starting over.
  const first = NEXT.ladder[0].reps * NEXT.ladder[0].min;
  const last = sessions
    .filter((s) => s.workout.type === "threshold" && !s.workout.blueprint && s.workout.steps && hasReps(s.workout.steps, "threshold") && s.workout.date < date && RAN.has(s.outcome))
    .filter((s) => { const r = thresholdReps(s.workout.steps, pace); return !r || r.reps * r.min >= first - 0.5; })
    .sort((a, b) => b.workout.date.localeCompare(a.workout.date))[0];
  return last ? nextRung(last.workout.steps, pace) : 0;
}

/**
 * The undertröskel rung for a session on `date`: the one after the last undertröskel session that was run or is still to run
 * (the last rung repeats); a session off the ladder counts as the first rung with more minutes. None yet: the first rung.
 */
export function subRungBefore(date: ISODate, sessions: SessionView[], pace: number | null): number {
  return undertroskelRungBefore(date, sessions, pace, false);
}

/** The same for the third session's short undertröskel reps (`NEXT.shortLadder`). */
export function shortRungBefore(date: ISODate, sessions: SessionView[], pace: number | null): number {
  return undertroskelRungBefore(date, sessions, pace, true);
}

function undertroskelRungBefore(date: ISODate, sessions: SessionView[], pace: number | null, short: boolean): number {
  const subPace = pace ? pace / SUB_SHARE : null;
  const last = sessions
    .filter((s) => s.workout.type === "threshold" && !s.workout.blueprint && s.workout.steps && hasReps(s.workout.steps, "sub") && s.workout.date < date && RAN.has(s.outcome))
    .filter((s) => { const r = repsAt(s.workout.steps, "sub", subPace); return !!r && (r.min <= NEXT.shortRepMaxMin + 1e-9) === short; })
    .sort((a, b) => b.workout.date.localeCompare(a.workout.date))[0];
  const r = last ? repsAt(last.workout.steps, "sub", subPace) : null;
  if (!r) return 0;
  const L = short ? NEXT.shortLadder : NEXT.subLadder, top = L.length - 1;
  const at = rungIndex(L, r);
  if (at >= 0) return Math.min(at + 1, top);
  const more = L.findIndex((x) => x.reps * x.min > r.reps * r.min);
  return more >= 0 ? more : top;
}

/**
 * The long run a week of `weekKm` can carry: the ladder's km, but not past the week's share (`longShareAt`)
 * unless the runner has already run that far (the ladder holds at the longest run instead of stepping further).
 * A lighter week has no such floor, so its long run shrinks with the week. `minShare`: the share the week may give the long run
 * at least (a marathon plan's build and race-phase weeks, RACE_PLAN.marathonLongShare).
 */
export const longFor = (ladderKm: number, weekKm: number, longestKm: number, lighter: boolean, minShare = 0) =>
  Math.min(ladderKm, Math.max(half(weekKm * Math.max(longShareAt(weekKm), minShare)), lighter ? 0 : longestKm));

export type LongWhy = "step" | "spike" | "ceiling" | "lighter";
export interface LongPlan { km: number; why: LongWhy; longestKm: number }

/** Most km a session may have after a longest run of `longestKm` in the last 30 days (rounded like the engine). */
export const spikeMax = (longestKm: number, limit: number = activeGuards().spike) => half(longestKm * (1 + limit));

/**
 * The long run on its ladder: the longest run of the last 30 days + 1 km, no more than 10 % over it, under the
 * ceiling (`marathon`: the longer time limit of a marathon plan); 70 % of it in a lighter week (`lighterShare`, 90 % right before the taper). A missed long run leaves the longest as it was, so the step repeats.
 * Null without a run in the window (the long run is then a share of the week).
 */
export function longRun(longestKm: number, lighter: boolean, easyPace: number | null, anyKm = longestKm, marathon = false, lighterShare = tune().lighter.long): LongPlan | null {
  if (longestKm <= 0) return null;
  let km: number, why: LongWhy;
  if (lighter) { km = half(longestKm * lighterShare); why = "lighter"; }
  else {
    // `anyKm`: the longest run of any kind, when it is known apart from the longest long run (a planned block).
    // The style's step (its knobs), held to the governor's spike rule.
    const step = longestKm + Math.max(tune().long.stepMinKm, longestKm * tune().long.stepShare), spike = longLimits(longestKm, anyKm, easyPace, marathon).spikeKm;
    km = half(Math.min(step, spike)); why = step <= spike ? "step" : "spike";
  }
  const ceiling = longLimits(longestKm, anyKm, easyPace, marathon).ceilingKm;
  if (km > ceiling) { km = floorHalf(ceiling); why = "ceiling"; }
  return { km: Math.max(NEXT.easyMinKm, km), why, longestKm };
}

export type SuggestType = "easy" | "long" | "threshold" | "fartlek" | "cross" | "strength";
/** Sessions planned in minutes, not km: other sports and gym. They count for no run km. */
export const isTimed = (type: SuggestType) => type === "cross" || type === "strength";
/** Minutes a planned gym session gets, for its load, when the runner hasn't said (`Settings.gymMin`, docs/decisions/fartlek-gym-cross-days.md). */
export const GYM_MIN = 60;

/**
 * The days the runner gyms and does other sport (docs/decisions/fartlek-gym-cross-days.md), weekdays 0 = Sunday. No run
 * goes on them, and a quality session is not put on the day after gym when another day will do.
 */
export interface ExtraDays { gym: number[]; cross: { day: number; min: number }[];
  /**
   * Whether a short easy run may go after gym ("gym"), after gym and cross-training ("all"), or also as a second run on a run day
   * ("runs", docs/decisions/fartlek-volume-doubles.md) when the run days don't hold the week.
   */
  doubles?: DoublesMode;
  /** Minutes of a gym session; missing = `GYM_MIN`. */
  gymMin?: number;
  /**
   * Load of rides, swims and the habit of them per day, counted beside the sessions but never suggested, moved or offered a day for
   * (docs/decisions/fartlek-triathlon.md): what the runner planned by hand, and the bike and swim days that hold nothing yet. The
   * server sets it, by date, so every week of a block has its own. Missing for a runner without other sports turned on.
   */
  beside?: Record<ISODate, DayLoad> }
export type DoublesMode = "off" | "gym" | "all" | "runs";

/** The days a double may go on this week: gym days, then cross-training days when allowed; never the day before the long run. */
export function doubleDays(seed: Pick<WeekSeed, "extra" | "longRunDay">, days: ISODate[], longDay: ISODate): ISODate[] {
  const x = seed.extra;
  if (!x?.doubles || x.doubles === "off") return [];
  const wds = [...x.gym, ...(x.doubles === "all" || x.doubles === "runs" ? x.cross.map((c) => c.day) : [])];
  const before = addDays(longDay, -1);
  const extra = wds.map((wd) => days.find((d) => weekday(d) === wd)).filter((d): d is ISODate => !!d);
  // "runs": every run day can take a short second run too, after the gym and cross-training days.
  const runs = x.doubles === "runs" ? days.filter((d) => !extra.includes(d)) : [];
  return [...extra, ...runs].filter((d) => d !== before && d !== longDay);
}
/** The weekdays an `ExtraDays` takes from running. */
export const extraDaysOf = (x: ExtraDays | null | undefined) => (x ? [...new Set([...x.gym, ...x.cross.map((c) => c.day)])] : []);
/** The load of a day beside its suggested sessions: the other-sports habit, and the rides and swims of the date. */
export const besideLoad = (x: ExtraDays | null | undefined, d: ISODate, habit: DayLoad): DayLoad => (x?.beside?.[d] ? plusLoad(habit, x.beside[d]) : habit);
export interface SuggestItem {
  date: ISODate; type: SuggestType; km: number; durationMin: number | null; steps: WorkoutSteps | null;
  /** Race-phase blueprint tag (shared/blueprints.ts), kept through writing, undo and copying. */
  blueprint?: string | null;
  /** A second session on a day that already has one (an easy run after gym): `markDoubles` sets it. */
  double?: boolean;
  /** An active recovery run: short, the day after a quality session with a key session the day after it (guards.ts `RECOVERY_RUN`). */
  recovery?: boolean;
  /** A shakeout: the short easy run the day before the long run (guards.ts `SHAKEOUT`). */
  shakeout?: boolean;
  /** VO2max intervals in a threshold session's place (`VO2`); `alt` is the threshold session it replaced, to go back to. */
  vo2?: boolean;
  alt?: WorkoutSteps | null;
  /** A base week's rotating session (`BASE_ROTATION`) in the threshold session's place; `alt` is that threshold session. */
  focus?: Focus;
  /** Hill repeats only: the same session as fartlek, for a runner with no hill to hand (docs/decisions/fartlek-phased-road.md). */
  swap?: WorkoutSteps | null;
  /** Hill repeats only: run on a treadmill at a 6–8 % incline (`BASE_ROTATION.hills.incline`), the same reps. */
  treadmill?: boolean;
  /** A long run's spice offers (`SPICE`): the steps for each choice; the runner's choice is kept in `spice`. */
  offers?: { progressive: WorkoutSteps; fastFinish: WorkoutSteps } | null;
  /** The spice chosen for a long run; absent = easy. */
  spice?: Spice;
  /** A cross session's sport and what kind of ride or swim it is, when it was planned with them. The engine never sets either. */
  sport?: CrossSport;
  effort?: Effort;
  /** When on the day the runner put it (shared/slot.ts). The engine never sets it; it is kept when a plan is edited. */
  slot?: Slot;
}

/** The short easy run of a double, after gym or cross-training. */
/** A double's km: after gym or cross-training, and as a second run on a run day ("runs"). */
export const DOUBLE = { km: 5, runKm: 8 } as const;

/**
 * Which session is a day's second: a gym or cross-training session stays the day's own, a run beside it is the double;
 * two runs on a day make the later one the double. The editors key a day's sessions on this.
 */
export function markDoubles(items: SuggestItem[]): SuggestItem[] {
  const out: SuggestItem[] = [];
  const dates = [...new Set(items.map((it) => it.date))].sort();
  for (const d of dates) {
    const on = items.filter((it) => it.date === d);
    const main = on.find((it) => isTimed(it.type)) ?? on.find((it) => !it.double) ?? on[0];
    for (const it of [main, ...on.filter((x) => x !== main)]) {
      const plain = { ...it };
      delete plain.double;
      out.push(it === main ? plain : { ...plain, double: true });
    }
  }
  return out;
}

export interface PastWeek { weekStart: ISODate; km: number; ctl: number; atl: number }
export interface WeekSeed {
  weekStart: ISODate;
  /** An A race plan's first build week (`BlockSeed.buildFrom`); absent without a plan. */
  buildFrom?: ISODate | null;
  /** `BlockSeed.rotate`. */
  rotate?: boolean;
  /** Fitness and fatigue at the end of the day before the week (planned load up to then included). */
  ctl: number;
  atl: number;
  /** Run km of the 3 weeks before, oldest first: the coach's ramp window. */
  kmBefore: number[];
  /** Up to 6 weeks before, oldest first, for the charts. */
  past: PastWeek[];
  runDays: number[];
  longRunDay: number;
  /** The day the week's threshold session goes on (settings `qualityDay`); null or absent = the run day furthest from the hard days. */
  qualityDay?: number | null;
  threshold: Threshold | null;
  refs: StepRefs;
  /** Minutes a week of other sports already counted (the runner's habit). */
  crossMin: number;
  /** Gym and other-sport days, placed as sessions (then `crossMin` is 0, so their load is not counted twice). */
  extra?: ExtraDays | null;
  /** A km target the runner set for the week, used instead of the ramp. */
  targetKm: number | null;
  /** A lighter week: asked for (a target noted "backoff") or form is heavy. A rhythm of build weeks is the block's job, not a reason here. */
  backoff: boolean;
  /** Why the week is lighter (`backoffWhy`); null when it isn't. */
  backoffWhy?: BackoffWhy | null;
  /** A hard session (threshold, intervals, long run or race) on the day before the week, for the adjacency check. */
  hardBefore?: boolean;
  /** The longest single run of the 30 days before the week, run or planned ahead (0 = none). */
  longestKm: number;
  /** The threshold ladder's rung for the week (after the last threshold session that wasn't skipped). */
  rung: number;
  /** The undertröskel ladder's rung (`subRungBefore`); 0 or left out = none yet. */
  subRung?: number;
  /** Step 3's short undertröskel ladder's rung (`shortRungBefore`); 0 or left out = none yet. */
  shortRung?: number;
  /** Pace (s/km) of a long run's faster finish: goal pace + 10 s near an A race, else threshold + 20 s; null without. */
  tempoPace: number | null;
  /** The load already handled (the block's tolerance: the best recent week, faded with time); 0 = none. */
  toleranceKm?: number;
  /** The race-specific phase, when an A marathon or half is within 8 weeks (docs/decisions/fartlek-race-specific-phase.md). */
  phase?: PhaseSeed;
  /** A race of 10 km+ whose recovery reaches this week (docs/decisions/fartlek-post-race-recovery.md). */
  recovery?: RecoveryRace | null;
}

export type WeekState = "under" | "ok" | "over";
export interface WeekEval {
  km: number;
  /** Change on the growth base (0.1 = +10 %), null without one. */
  growth: number | null;
  /** What growth is measured on: the week before, or the 3-week mean when that is higher (see weekCap). */
  growthBase: "week" | "mean";
  /** This week / mean of it and the 3 before. */
  acwr: number | null;
  /** Lowest form in the week, the day after it included (so a Sunday long run counts), and as a share of fitness. */
  low: number;
  lowPct: number;
  /** Form the day after the week, when its last session is in; the week is judged on it as a share of fitness. */
  form: number;
  formPct: number;
  ctl: number;
  atl: number;
  /** Form at the end of the week. */
  tsb: number;
  longKm: number;
  longShare: number;
  /** The longest run of the 30 days before the week, and the most km a session may have (10 % over it; null without one). */
  longestKm: number;
  spikeMax: number | null;
  /** The longest session of the week when it is over `spikeMax`. */
  spike: { km: number; date: ISODate } | null;
  /** Km in threshold reps / run km, and whether that is over the cap (`qualityMax`, the first rung always allowed). */
  qualityShare: number;
  qualityOver: boolean;
  hard: number;
  /** Two hard days (threshold or long) next to each other. */
  adjacent: boolean;
  state: WeekState;
}

/**
 * Why a week (or a block's first week) is lighter: the runner asked for it, the rhythm (three build weeks at a new
 * high: tendons and bones need a lighter week to adapt, however fresh the runner feels), or form (heavy: fatigue
 * well above fitness, near `FORM.heavy`). Only "form" means the runner is tired.
 */
export type BackoffWhy = "asked" | "form";

/** Form is heavy (within `NEXT.startRoom` of `FORM.heavy`, as a share of fitness): the week starts lighter whatever the km say. */
export const formHeavy = (ctl: number, atl: number) => ctl > 0 && formPct(ctl - atl, ctl) < FORM.heavy + NEXT.startRoom;

export type TryId = "volume" | "shorter" | "tempo" | "second" | "cross" | "lighter" | "easier" | "backoff" | "target" | "start";
export interface Try { id: TryId; km: number; form: number | null; state: WeekState | "skip"; params: Record<string, number | string> }
/**
 * What went from a week and why (docs/decisions/fartlek-phased-road.md, 6): the race phase's threshold maintenance when the run
 * days hold no third key session (`runDays`, with the week's `days`), or the quality session or long run of a week away (`away`).
 * The plan shows it as one line with the priority; never red, nothing to answer. `phase`: the week is in the race phase.
 */
export interface Went { sessions: ("long" | "quality" | "maintenance")[]; why: "runDays" | "away"; phase: boolean; days: number }

/** Why the week looks as it does, one line in the dialog. */
export interface Why { long: LongPlan | null; thr: Thr | null; rung: number | null; z2Km: number; tempo: boolean; moreDays?: boolean;
  /**
   * One or two quality sessions (docs/decisions/fartlek-second-threshold.md): the week's km and run days, from what km two fit
   * (null without a threshold pace) and the share of the week in quality. Left out in lighter and race-phase weeks.
   */
  second?: { on: boolean; three: boolean; km: number; days: number; fromKm: number | null; needDays: number; thirdFromKm: number | null; thirdDays: number; share: number } | null;
  /** The week climbs back to a load already handled (km), so it may grow more than +10 %. */
  reentryKm?: number | null;
  /** A key session the week dropped, and why (`Went`). */
  went?: Went }
export interface Suggestion { items: SuggestItem[]; targetKm: number; eval: WeekEval; tries: Try[]; chosen: TryId; before: { km: number; tsb: number }; why: Why }

/** The second session: reps × min undertröskel with jog between, warm-up and cool-down as a threshold session. */
export function subSteps(s: Thr, cool = THRESHOLD_WARM_COOL_MIN, warm = THRESHOLD_WARM_COOL_MIN): WorkoutSteps {
  return { v: 1, items: [
    { kind: "step", step: { min: warm, target: { kind: "easy" } } },
    { kind: "repeat", times: s.reps, work: { min: s.min, target: { kind: "sub" } }, rest: { min: s.rest, target: { kind: "jog" } } },
    { kind: "step", step: { min: cool, target: { kind: "easy" } } },
  ] };
}

/** The threshold session the engine and the builder start from: 10 min easy, reps × min at threshold with jog between, 10 min easy. */
export function thresholdSteps(reps: number, min: number, rest = 2, cool = THRESHOLD_WARM_COOL_MIN, warm = THRESHOLD_WARM_COOL_MIN): WorkoutSteps {
  return { v: 1, items: [
    { kind: "step", step: { min: warm, target: { kind: "easy" } } },
    { kind: "repeat", times: reps, work: { min, target: { kind: "threshold" } }, rest: { min: rest, target: { kind: "jog" } } },
    { kind: "step", step: { min: cool, target: { kind: "easy" } } },
  ] };
}

/**
 * A session's threshold and undertröskel reps in distance, for a runner who plans by distance (3 x 2 km, not 3 x 8 min): each rep's
 * minutes at the target's pace, rounded to 200 m (100 m under 1.2 km), the jog to 200 m. The engine still plans in minutes, so
 * the ladders and the load don't change; `rungIndex` reads the rounded reps back as the same rung.
 */
export function repsByKm(steps: WorkoutSteps, refs: StepRefs): WorkoutSteps {
  const tp = refs.thresholdPace;
  if (!refs.repsByKm || !tp) return steps;
  const near = (km: number, unit: number) => Math.round(km / unit) * unit;
  const round = (km: number) => r2(km < 1.2 ? near(km, 0.1) : near(km, 0.2));
  return { v: 1, items: steps.items.map((x) => {
    const kind = x.kind === "repeat" ? x.work.target?.kind : null;
    if (x.kind !== "repeat" || (kind !== "threshold" && kind !== "sub") || x.work.min == null) return x;
    const pace = kind === "sub" ? tp / SUB_SHARE : tp;
    const km = round((x.work.min * 60) / pace);
    if (km < 0.1) return x;
    const without = (d: StepDef): StepDef => { const c = { ...d }; delete c.min; return c; };
    let rest = x.rest;
    if (rest && rest.min != null) rest = { ...without(rest), km: Math.max(0.2, r2(near((rest.min * 60) / (easyPaceOf(refs) + 20), 0.2))) };
    return { ...x, work: { ...without(x.work), km }, rest };
  }) };
}

/** A long run with its last km at `pace` (s/km): a quarter of it, 3–5 km. Null when the run is too short for one. */
export function tempoLong(km: number, pace: number): WorkoutSteps | null {
  const T = NEXT.tempo;
  if (km < T.fromKm) return null;
  const fast = Math.min(T.maxKm, Math.max(T.minKm, half(km * T.share)));
  return { v: 1, items: [
    { kind: "step", step: { km: r1(km - fast), target: { kind: "easy" } } },
    { kind: "step", step: { km: fast, target: { kind: "pace", secPerKm: Math.round(pace) } } },
  ] };
}

export const stepsKm = (s: WorkoutSteps, refs: StepRefs) => r1(stepTotals(s, refs).km);

/** Run days a week of `km` calls for (3 up to 7). */
export const daysFor = (km: number) => {
  const f = tune().daysFromKm;
  return ([[4, f.d4], [5, f.d5], [6, f.d6], [7, f.d7]] as const).reduce((d, [days, from]) => (km >= from ? days : d), 3 as number);
};

/** One planned week as `daysAdvice` reads it: the km it was asked to have, and the sessions it got. */
export interface AdviceWeek { weekStart: ISODate; targetKm: number; lighter?: boolean; items: SuggestItem[] }
/**
 * "Add a run day": the plan needs more days than the runner has. `why` lists the signals: the biggest week
 * calls for more days (`peak`), and/or a week can't be spread over the days it has (`fit`, the easy runs
 * would have to be longer than the long run or break the 30-day rule). `free` lists the days that aren't run
 * days, the one furthest from the hard sessions first.
 */
export interface DaysAdvice { have: number; need: number; why: ("peak" | "fit")[]; peakKm: number; shortKm: number; free: number[];
  /** Allowing a short easy run after gym would settle it too (offered beside the days, or alone when no day is free). */
  doubles?: boolean }

const runKmOf = (weeks: AdviceWeek[]) => weeks.reduce((a, w) => a + w.items.filter((it) => !isTimed(it.type)).reduce((s, it) => s + it.km, 0), 0);
/** Run sessions in the biggest build week: what an extra day should raise for the `peak` signal to be worth a question. */
const peakSessions = (weeks: AdviceWeek[]) => {
  const builds = weeks.filter((w) => !w.lighter);
  const peak = (builds.length ? builds : weeks).reduce((m, w) => (w.targetKm > m.targetKm ? w : m), weeks[0]);
  return peak.items.filter((it) => !isTimed(it.type)).length;
};

/** Most km a week falls short of its target on the days it has. */
const shortOf = (weeks: AdviceWeek[]) => r1(Math.max(0, ...weeks.map((w) => w.targetKm - w.items.filter((it) => !isTimed(it.type)).reduce((s, it) => s + it.km, 0))));

/**
 * `trial` plans the same weeks again with a given set of run days. With it, the days the runner has are judged on
 * `trial(runDays)`, whole weeks from the same engine as the days tried, so a plan clipped to the days still ahead
 * (a running week, whose `targetKm` counts the days that are over) never reads as a week falling short. A signal
 * only becomes a question if some free day would settle it in that plan: for `fit`, the week no longer falls
 * short; for `peak`, the peak week gets another session or the plan more run km. `free` lists only those days,
 * so accepting the advice never leads to the same question again, and a day the engine would leave empty is never offered.
 */
export function daysAdvice(runDays: number[], longRunDay: number, weeks: AdviceWeek[], trial?: (runDays: number[]) => AdviceWeek[],
  o: { /** Gym and cross-training days: never offered. */ blocked?: number[]; /** The same weeks with doubles after gym allowed. */ doublesTrial?: () => AdviceWeek[] } = {}): DaysAdvice | null {
  const blocked = o.blocked ?? [];
  const have = new Set(runDays.length ? runDays : [longRunDay]).size;
  if (have >= 7 || !weeks.length) return null;
  if (trial) weeks = trial(runDays);
  if (!weeks.length) return null;
  const builds = weeks.filter((w) => !w.lighter);
  const peakKm = Math.max(0, ...(builds.length ? builds : weeks).map((w) => w.targetKm));
  const shortKm = shortOf(weeks);
  let why: DaysAdvice["why"] = [];
  const needPeak = daysFor(peakKm);
  if (needPeak > have) why.push("peak");
  if (shortKm > tune().shortKm) why.push("fit");
  if (!why.length) return null;
  const first = weeks[0];
  const hard = first.items.filter((it) => it.type === "threshold" || it.type === "long").map((it) => it.date);
  const gap = (wd: number) => {
    const d = Array.from({ length: 7 }, (_, i) => addDays(first.weekStart, i)).find((x) => weekday(x) === wd)!;
    return hard.length ? Math.min(...hard.map((h) => { const g = Math.abs(daysBetween(h, d)); return Math.min(g, 7 - g); })) : 7;
  };
  const taken = new Set(runDays.length ? runDays : [longRunDay]);
  const order = Array.from({ length: 7 }, (_, i) => weekday(addDays(first.weekStart, i)));
  // Gym and other-sport days are never offered as run days: the runner said those days are taken.
  let free = order.filter((wd) => !taken.has(wd) && !blocked.includes(wd)).sort((a, b) => gap(b) - gap(a) || order.indexOf(a) - order.indexOf(b));
  let doubles = false;
  if (trial) {
    const judge = (w: AdviceWeek[]) => ({ fits: shortOf(w) <= tune().shortKm, grows: r1(runKmOf(w) - runKmOf(weeks)) >= tune().shortKm || peakSessions(w) > peakSessions(weeks) });
    const tried = free.map((wd) => ({ wd, ...judge(trial([...taken, wd])) }));
    const dbl = o.doublesTrial ? judge(o.doublesTrial()) : null;
    // A shortfall no single day (nor a double) settles is not about days: it is not asked about.
    if (why.includes("fit") && !tried.some((x) => x.fits) && !dbl?.fits) why = why.filter((x) => x !== "fit");
    if (!why.length) return null;
    const settles = (x: { fits: boolean; grows: boolean }) => (why.includes("fit") ? x.fits : x.grows);
    free = tried.filter(settles).map((x) => x.wd);
    doubles = !!dbl && settles(dbl);
    if (!free.length && !doubles) return null;
  }
  return { have, need: Math.max(needPeak, why.includes("fit") ? have + 1 : 0), why, peakKm: r1(peakKm), shortKm, free, ...(doubles ? { doubles } : {}) };
}

/** The week's days in order, and which of them are run days and the long-run day. */
export function daysOf(seed: Pick<WeekSeed, "weekStart" | "runDays" | "longRunDay">) {
  const days = Array.from({ length: 7 }, (_, i) => addDays(seed.weekStart, i));
  const runDays = seed.runDays.length ? seed.runDays : [seed.longRunDay];
  const slots = days.filter((d) => runDays.includes(weekday(d)));
  const longDay = slots.find((d) => weekday(d) === seed.longRunDay) ?? slots.at(-1)!;
  return { days, slots, longDay };
}


/** Km run at or just under threshold in a session's reps: minutes at the target's pace, or the reps' own km. */
function workKm(it: SuggestItem, refs: StepRefs): number {
  return it.steps ? qualityKm(it.steps, refs) : it.km * 0.5;
}

/** Km in a session's reps at threshold or undertröskel (minutes at the target's pace, or the reps' own km). */
export function qualityKm(steps: WorkoutSteps, refs: StepRefs): number {
  let km = 0;
  for (const x of steps.items) {
    const t = x.kind === "repeat" ? x.work.target : null;
    if (x.kind !== "repeat" || !t || (t.kind !== "threshold" && t.kind !== "sub")) continue;
    const pace = t.kind === "sub" && refs.thresholdPace ? refs.thresholdPace / SUB_SHARE : refs.thresholdPace;
    const one = x.work.km ?? (x.work.min != null && pace ? (x.work.min * 60) / pace : 0);
    km += x.times * one;
  }
  return km;
}

/** Threshold-equivalent km of a week's quality sessions' reps (`loadKm`): what the governor's quality budget is judged in. */
export function qualityLoadKm(items: SuggestItem[], refs: StepRefs): number {
  let km = 0;
  for (const it of items) {
    if (!it.steps) { km += it.km * 0.5; continue; }
    for (const x of it.steps.items) {
      const t = x.kind === "repeat" ? x.work.target : null;
      if (x.kind !== "repeat" || !t || (t.kind !== "threshold" && t.kind !== "sub")) continue;
      const cls: IntensityClass = t.kind === "sub" ? "controlled" : "hard";
      const pace = t.kind === "sub" && refs.thresholdPace ? refs.thresholdPace / SUB_SHARE : refs.thresholdPace;
      const min = x.work.min ?? (x.work.km != null && pace ? (x.work.km * pace) / 60 : 0);
      km += loadKm(x.times, min, cls, refs);
    }
  }
  return km;
}

export function evaluate(seed: WeekSeed, items: SuggestItem[]): WeekEval {
  const { days } = daysOf(seed);
  let ctl = seed.ctl, atl = seed.atl, low = ctl - atl, lowPct = formPct(ctl - atl, ctl);
  const cross = crossLoadPerDay(seed.crossMin);
  // The shakeout (guards.ts `SHAKEOUT`, docs/decisions/fartlek-shakeout.md) counts as shared among the week's other easy runs,
  // as if the week were planned without its day: fatigue is a 7-day average that weighs the last days most, so the same km read
  // deeper at the week's end the day before the long run than on a Tuesday, and a fifth run day could cut the whole week.
  // `low`/`lowPct` keep the real day-by-day dip.
  const loadOf = (it: SuggestItem) => itemLoad({ type: it.type, km: it.km, durationMin: it.durationMin, steps: it.steps }, seed.threshold);
  const hosts = items.filter((it) => it.type === "easy" && !it.shakeout && !it.double);
  const shaken = hosts.length ? items.filter((it) => it.shakeout) : [];
  const share = shaken.reduce((s, it) => plusLoad(s, loadOf(it)), { fitness: 0, fatigue: 0 });
  const judged = (d: ISODate) => items.filter((it) => it.date === d && !shaken.includes(it)).reduce((s, it) => plusLoad(s, loadOf(it)), besideLoad(seed.extra, d, cross));
  let rc = ctl, ra = atl;
  for (const d of days) {
    const real = items.filter((it) => it.date === d).reduce((s, it) => plusLoad(s, loadOf(it)), besideLoad(seed.extra, d, cross));
    const n = hosts.filter((it) => it.date === d).length;
    const load = n ? plusLoad(judged(d), { fitness: (share.fitness * n) / hosts.length, fatigue: (share.fatigue * n) / hosts.length }) : judged(d);
    low = Math.min(low, rc - ra);
    lowPct = Math.min(lowPct, formPct(rc - ra, rc));
    ({ ctl, atl } = stepLoad(ctl, atl, load));
    ({ ctl: rc, atl: ra } = stepLoad(rc, ra, real));
  }
  low = Math.min(low, rc - ra);
  lowPct = Math.min(lowPct, formPct(rc - ra, rc));
  const runs = items.filter((it) => !isTimed(it.type));
  const km = r1(runs.reduce((s, it) => s + it.km, 0));
  const { base, on } = growthBase(seed.kmBefore);
  const win = [...seed.kmBefore.slice(-3), km];
  const chronic = win.reduce((a, b) => a + b, 0) / win.length;
  const longKm = r1(runs.filter((it) => it.type === "long").reduce((s, it) => s + it.km, 0));
  const byDay = days.map((d) => items.find((it) => it.date === d && isKeySession(it)));
  const quals = runs.filter((it) => it.type === "threshold");
  const { longDay } = daysOf(seed);
  const roomless = !roomBesideLong(seed.runDays.length ? seed.runDays : [seed.longRunDay], weekday(longDay));
  const hardCount = quals.length;
  const thrKm = runs.filter((it) => it.type === "threshold").reduce((s, it) => s + workKm(it, seed.refs), 0);
  const acwr = chronic > 0 && seed.kmBefore.some((k) => k > 0) ? r2(km / chronic) : null;
  const max = seed.longestKm > 0 ? spikeMax(seed.longestKm) : null;
  const top = runs.reduce<SuggestItem | null>((m, it) => (!m || it.km > m.km ? it : m), null);
  const form = ctl - atl, pct = formPct(form, ctl);
  // Judged like a block's deepest week: on the lowest form in the week, as a share of fitness. Form is a guard,
  // not a target (docs/decisions/fartlek-form-relative.md): "under" is a calm week, fine. The km ramp doesn't
  // count while the week stays within the load already handled (re-entry).
  const ramp = (acwr ?? 0) > COACH.rampRisk && km > (seed.toleranceKm ?? 0) + 0.05;
  const state: WeekState = underFloor(lowPct, COACH.floor + activeGuards().floorShift) || ramp ? "over" : lowPct > COACH.goal ? "under" : "ok";
  return {
    km, growth: base > 0 ? r2(km / base - 1) : null, growthBase: on, acwr, low: r1(low), lowPct: r1(lowPct), form: r1(form), formPct: r1(pct), ctl: r1(ctl), atl: r1(atl), tsb: r1(form),
    longKm, longShare: km ? r2(longKm / km) : 0, longestKm: seed.longestKm, spikeMax: max,
    spike: max != null && top && top.km > max + 0.05 ? { km: top.km, date: top.date } : null,
    qualityShare: km ? r2(thrKm / km) : 0,
    qualityOver: qualityLoadKm(quals, seed.refs) > qualityCapKm(km, seed.refs, quals.map(intensityOf)) + 0.05,
    hard: runs.filter((it) => it.type === "threshold").length,
    adjacent: byDay.some((h, i) => (i > 0 ? !!h && !!byDay[i - 1] && !(h.type === "long" && mayPrecedeLong(intensityOf(byDay[i - 1]!), intensityOf(h), hardCount))
      && !(byDay[i - 1]!.type === "long" && mayFollowLong(intensityOf(byDay[i - 1]!), intensityOf(h), roomless)) : !!h && !!seed.hardBefore)), state,
  };
}

/**
 * Most km the week can have: +10 % on the week before, or on the mean of the 3 weeks before when that is
 * higher (so one short week doesn't shrink the next), and always inside the ramp cap.
 */
/**
 * The km before a week with a lighter week counted at the level before it (docs/decisions/fartlek-peak-line.md): a week under
 * `LIGHTER_SHARE` of the week before it, alone (the last week, or one the next week climbs back from), is a step down to recover,
 * not a lower base. Several low weeks in a row are a new level, and a week of 0 (a break) stays 0.
 */
const LIGHTER_SHARE = 0.85;
export function liftLighter(kmBefore: number[]): number[] {
  const out = [...kmBefore];
  for (let j = 1; j < kmBefore.length; j++) {
    const low = (k: number) => k < kmBefore[j - 1] * LIGHTER_SHARE;
    // A lone low week: the last one, or one the next week climbs back from. Several low weeks in a row are a new level.
    if (kmBefore[j] > 0 && low(kmBefore[j]) && (j === kmBefore.length - 1 || !low(kmBefore[j + 1]))) out[j] = kmBefore[j - 1];
  }
  return out;
}

export function weekCap(before: number[]): number {
  const kmBefore = liftLighter(before);
  const s3 = kmBefore.slice(-3).reduce((a, b) => a + b, 0);
  const ramp = (COACH.rampCap * s3) / (4 - COACH.rampCap);
  const base = growthBase(kmBefore).base;
  const g = activeGuards();
  return Math.min(Math.max(base * g.weekGrowth, base + g.lowStepKm), ramp);
}

export function growthBase(kmBefore: number[]): { base: number; on: "week" | "mean" } {
  const last3 = kmBefore.slice(-3);
  const prev = last3.at(-1) ?? 0;
  const mean = last3.length ? last3.reduce((a, b) => a + b, 0) / last3.length : 0;
  return mean > prev ? { base: mean, on: "mean" } : { base: prev, on: "week" };
}

/**
 * Most km a week can have, for the week and the block alike. Up to the tolerated peak (`toleranceKm`) it is re-entry to a load already handled: up to
 * +30 % on the growth base and a ramp up to `rampRisk`. Above it the careful cap (+10 %, ramp 1.3) holds.
 */
export function weekCapWith(before: number[], tolKm: number): { cap: number; reentry: boolean } {
  const kmBefore = liftLighter(before);
  const last3 = kmBefore.slice(-3);
  const prev = last3.at(-1) ?? 0;
  // A week may always hold the level of the one before, even when a break keeps the ramp low.
  const normal = Math.max(weekCap(kmBefore), prev);
  if (tolKm > normal) {
    const s3 = last3.reduce((a, b) => a + b, 0);
    // After a break (an empty week in the window) the ramp says nothing about a load already handled.
    const breakIn = last3.some((k) => k <= 0);
    const ramp = breakIn ? Infinity : (COACH.rampRisk * s3) / (4 - COACH.rampRisk);
    // The first week after a short break (the week before empty, a run week in the three before) may be `breakShare` of the load
    // already handled: the empty weeks don't pull its base down. Back from a longer stop, or once back, the growth base rules.
    const firstBack = prev <= 0 && last3.some((k) => k > 0);
    const re = Math.min(tolKm, Math.max(growthBase(kmBefore).base * NEXT.reentryGrowth, firstBack ? tolKm * NEXT.breakShare : 0), Math.max(prev, ramp));
    if (re > normal) return { cap: re, reentry: true };
  }
  return { cap: normal, reentry: false };
}

/**
 * Most km a build or specific week of an A marathon's plan can have: `COACH.marathonGrowth` on the growth base, at most
 * `COACH.marathonTwoWeeks` over the growth base a week earlier, inside the km ramp; never under the careful cap (`weekCapWith`).
 */
export function marathonWeekCap(before: number[], tolKm: number): { cap: number; reentry: boolean } {
  const kmBefore = liftLighter(before);
  const careful = weekCapWith(kmBefore, tolKm);
  const last3 = kmBefore.slice(-3);
  const s3 = last3.reduce((a, b) => a + b, 0);
  // Two weeks back on the same growth base (a lighter week there is lifted by the mean, as in `growthBase`).
  const twoAgo = kmBefore.length > 1 ? growthBase(kmBefore.slice(0, -1)).base : 0;
  const ramp = last3.some((k) => k <= 0) ? Infinity : (COACH.rampCap * s3) / (4 - COACH.rampCap);
  const loose = Math.min(growthBase(kmBefore).base * activeGuards().marathonGrowth, twoAgo > 0 ? twoAgo * COACH.marathonTwoWeeks : Infinity, ramp);
  return loose > careful.cap ? { cap: loose, reentry: false } : careful;
}

/** Most km at threshold a week may have: `qualityMax` of its run km (`qualityMaxTwo` with two sessions), never less than the first rung. */
export function qualityCapKm(km: number, refs: Pick<StepRefs, "thresholdPace">, sessions: number | readonly IntensityClass[] = 1): number {
  const first = NEXT.ladder[0];
  const floor = refs.thresholdPace ? (first.reps * first.min * 60) / refs.thresholdPace : 0;
  // A count is Fartlek's mix: the threshold session first, then undertröskel ones.
  const classes: readonly IntensityClass[] = typeof sessions === "number" ? Array.from({ length: Math.max(1, sessions) }, (_, i) => (i === 0 ? "hard" : "controlled")) : sessions;
  return Math.max(qualityShareFor(classes) * km, floor);
}

/** Km of quality work in a threshold session and an undertröskel session at the threshold pace `pace`. */
const twoWorkKm = (main: Thr, sub: Thr, pace: number) => loadKm(main.reps, main.min, "hard", { thresholdPace: pace }) + loadKm(sub.reps, sub.min, "controlled", { thresholdPace: pace });

/** "Kvalitetspass i veckan" on Utveckling (server/quality.ts). */
export interface QualityView {
  /** Week km from which two sessions fit in `NEXT.qualityMaxTwo` (null without a threshold pace), and the run days they need. */
  fromKm: number | null;
  needDays: number;
  /** The running week as planned: its km (the week's target), the run days set in settings, the quality sessions planned. */
  week: { weekStart: ISODate; km: number | null; days: number; sessions: number; share: number | null };
  /** The undertröskel session's rung this week (0-based) and how many there are; null without one. */
  sub: { at: number; of: number } | null;
  /** Step 3: from what km (at the second session's rung now, else its last) and run days a third session comes in; its rung when planned. */
  thirdFromKm: number | null;
  thirdDays: number;
  short: { at: number; of: number } | null;
  /** The first week ahead in the plan to the next A race that reaches the next step's km (`fromKm`, or `thirdFromKm` with two sessions), with enough run days; null when none does. */
  forecast: { weekStart: ISODate; km: number; race: string } | null;
}

/** Where an undertröskel session sits on its ladder (index), or null when it has none or is off the ladder. */
export function subRungOf(steps: WorkoutSteps | null, thresholdPace: number | null = null): number | null {
  return ladderAt(steps, NEXT.subLadder, thresholdPace);
}

/** Where a short-rep undertröskel session (step 3) sits on its ladder, or null. */
export function shortRungOf(steps: WorkoutSteps | null, thresholdPace: number | null = null): number | null {
  return ladderAt(steps, NEXT.shortLadder, thresholdPace);
}

function ladderAt(steps: WorkoutSteps | null, L: readonly Thr[], thresholdPace: number | null): number | null {
  const r = repsAt(steps, "sub", thresholdPace ? thresholdPace / SUB_SHARE : null);
  const at = r ? rungIndex(L, r) : -1;
  return at >= 0 ? at : null;
}

/** The undertröskel ladder's rung `i` (the last one repeats). */
export const subRung = (i: number): Thr => ({ ...NEXT.subLadder[Math.max(0, Math.min(i, NEXT.subLadder.length - 1))] });

/** The short undertröskel ladder's rung `i` (the last one repeats). */
export const shortRung = (i: number): Thr => ({ ...NEXT.shortLadder[Math.max(0, Math.min(i, NEXT.shortLadder.length - 1))] });

/**
 * The week's km from which three quality sessions fit at the refs' threshold pace: 3 × 8, the second session where it stands
 * (`subAt`, by default its last rung, where it is by the time a week is that big; it never steps down for the third) and the
 * short reps' first rung.
 */
export function thirdFromKm(refs: Pick<StepRefs, "thresholdPace">, subAt = NEXT.subLadder.length - 1): number | null {
  const pace = refs.thresholdPace;
  if (!pace) return null;
  const x = shortRung(0);
  return Math.ceil((twoWorkKm(rung(0), subRung(subAt), pace) + loadKm(x.reps, x.min, "controlled", { thresholdPace: pace })) / NEXT.qualityMaxThree);
}

/** The week's km from which two quality sessions fit (the threshold session's first rung and undertröskel's), at the refs' threshold pace. */
export function secondFromKm(refs: Pick<StepRefs, "thresholdPace">): number | null {
  const pace = refs.thresholdPace;
  return pace ? Math.ceil(twoWorkKm(rung(0), subRung(0), pace) / NEXT.qualityMaxTwo) : null;
}

/**
 * The highest threshold rung at or under `at` that a week of `km` holds in its quality budget (`qualityCapKm`), never below
 * the first; the first rung without a threshold pace. The same fit `withinQuality` makes, for one session on the ladder.
 */
export function fitRung(at: number, km: number, refs: Pick<StepRefs, "thresholdPace">): number {
  const pace = refs.thresholdPace;
  if (!pace) return 0;
  const cap = qualityCapKm(km, refs) + 0.05;
  while (at > 0 && (rung(at).reps * rung(at).min * 60) / pace > cap) at--;
  return at;
}

/**
 * Fit the threshold sessions to the week's volume (`qualityCapKm`): a second session goes first, then the
 * main one steps down the ladder, never below its first rung. A session off the ladder (the lighter week's
 * 3 × 6) is left as it is. So the ladder only climbs as fast as the volume lets it. Without a threshold pace it holds
 * on the first rung.
 */
export function withinQuality(thr: Thr[], km: number, refs: StepRefs): Thr[] {
  const focus = thr[0]?.focus;
  // A base week's rotating session is sized from the rung it replaces: fitted as that rung, then put back in its place.
  if (focus) {
    const plain = withinQuality([{ reps: thr[0].reps, min: thr[0].min, rest: thr[0].rest }, ...thr.slice(1)], km, refs);
    return plain.length ? [{ ...plain[0], focus, alt: { ...plain[0] } }, ...plain.slice(1)] : plain;
  }
  const pace = refs.thresholdPace;
  if (!thr.length) return thr;
  let out = thr.map((x) => ({ ...x }));
  let at = NEXT.ladder.findIndex((x) => x.reps === out[0].reps && x.min === out[0].min);
  // Without a threshold pace the budget can't be counted, so the ladder holds on its first rung rather than climbing unchecked.
  if (!pace) return at > 0 ? [rung(0), ...out.slice(1)] : out;
  const cap = qualityCapKm(km, refs) + 0.05;
  const work = (xs: Thr[]) => xs.reduce((s, x) => s + (x.reps * x.min * 60) / pace, 0);
  if (out.length > 1 && work(out) > cap) out = out.slice(0, 1);
  while (at > 0 && work(out) > cap) out = [rung(--at), ...out.slice(1)];
  // A small week (a new runner's): under the first rung too, shorter reps (never under 5 min), then fewer (never under 2).
  if (km < NEXT.floorFromKm && at <= 0) {
    const small = (NEXT.qualityMax * km * pace) / 60 + 0.5;
    const m = out[0];
    while (m.reps * m.min > small && m.min > 5) m.min -= 1;
    while (m.reps * m.min > small && m.reps > 2) m.reps -= 1;
  }
  return out;
}

export interface Shape {
  km: number;
  /** The long run's km from its ladder; null = a share of the week. */
  longKm: number | null;
  /** Pace of the long run's faster finish; null = all easy. */
  tempo: number | null;
  thr: Thr[];
  /** The undertröskel session, placed after the threshold ones; null or left out = none. */
  sub?: Thr | null;
  /** Step 3's short undertröskel reps, placed last; null or left out = none. */
  short?: Thr | null;
  /** More controlled sessions after those (a style with three or more of them, docs/decisions/fartlek-training-styles.md). */
  extra?: Thr[];
  /** Most km any session may have (the 30-day rule); null = no limit. */
  maxKm?: number | null;
  /** One easy run, the one furthest from the long run, is a fartlek (a small week's session instead of quality). */
  fartlek?: boolean;
  /** The long run comes with the spice offers at this marathon pace (`SPICE`); null or left out = none. */
  spice?: number | null;
  /** Most km a quality session may have: the room the week leaves beside its long run (its warm-up and cool-down shorten first). */
  qualityMaxKm?: number | null;
  /** Easy runs with strides this week; default NEXT.stridesPerWeek (0 in the first days after a race, docs/decisions/fartlek-post-race-recovery.md). */
  strides?: number;
  /**
   * The race-specific phase's sessions (blueprints compiled to steps): the long run replaces the plain or faster-finish one,
   * and the quality sessions come before the threshold ones, typed `threshold` and tagged. A `date` is the day they are placed on.
   */
  phase?: { long: PhaseItem | null; quality: (PhaseItem & { date?: ISODate })[] };
}
export interface PhaseItem { steps: WorkoutSteps; blueprint: string }

/** The longest easy run: `NEXT.easyMaxMin` minutes at easy pace, in half km. */
export function easyMaxKm(refs: Pick<StepRefs, "easyPace">): number {
  return refs.easyPace ? half((NEXT.easyMaxMin * 60) / refs.easyPace) : NEXT.easyMaxFallbackKm;
}

/** The shortest easy run worth a day: `NEXT.easyFloorMin` minutes at easy pace, in half km. */
export function easyFloorKm(refs: Pick<StepRefs, "easyPace">): number {
  return refs.easyPace ? half((NEXT.easyFloorMin * 60) / refs.easyPace) : NEXT.easyFloorFallbackKm;
}

/**
 * The easy run before strides that keeps a session of `km` at `km` (strides and their jogs take the rest),
 * or null when that run would be under `NEXT.easyMinKm`.
 */
export function stridesRunKm(km: number, refs: StepRefs): number | null {
  const base = Math.floor((km - stepsKm({ v: 1, items: [stridesRepeat()] }, refs)) * 10 + 1e-9) / 10;
  return base >= NEXT.easyMinKm ? base : null;
}

/**
 * Strides on the first easy runs of the week (never the long run). The run before them shrinks by
 * what the strides and jogs add, so the week's km stay the same; a run too short for that keeps none.
 */
export function addStrides(items: SuggestItem[], refs: StepRefs, perWeek: number = NEXT.stridesPerWeek): void {
  let left = perWeek;
  for (const it of [...items].sort((a, b) => a.date.localeCompare(b.date))) {
    if (left <= 0) break;
    if (it.type !== "easy" || it.steps || it.double || it.recovery || it.shakeout) continue;
    const base = stridesRunKm(it.km, refs);
    if (base == null) continue;
    it.steps = withStrides({ km: base });
    it.km = stepsKm(it.steps, refs);
    left--;
  }
}

/** Why a built week looks as it does: the long run's step, the threshold rung, the zone 2 km. */
export function whyOf(items: SuggestItem[], long: LongPlan | null, thr: Thr | null, rungAt: number | null): Why {
  return {
    long, thr, rung: rungAt, tempo: items.some((it) => it.type === "long" && !!it.steps),
    z2Km: r1(items.filter((it) => it.type === "easy").reduce((s, it) => s + it.km, 0)),
  };
}

/*
 * "Föreslå veckan" is the block engine with one week (blockplan.ts `suggestWeek`): one engine for a week, a block and
 * any range (docs/decisions/fartlek-adaptive-engine.md). The rules for building a week live above; the search lives there.
 */
