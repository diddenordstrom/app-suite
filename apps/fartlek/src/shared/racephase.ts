import { riegel } from "./bestefforts";
import { daysBetween, type ISODate } from "./dates";
import type { BlueprintId } from "./blueprints";
import { HALF_KM, hmpFromThreshold, MARATHON_KM, mpFromThreshold, raceKindOf } from "./distances";
import { READINESS, within } from "./recovery";
import type { PainEntry } from "./types";

/*
 * The race-specific phase before an A-race marathon or half (docs/decisions/fartlek-race-specific-phase.md).
 * The numbers of the phase live here; the blueprints they steer are in blueprints.ts.
 */

export const RACE_PHASE = {
  /** The weeks before the race, race week included, that make up the phase. */
  weeks: 8,
  /** Tolerated weekly km from which a third (ladder) session may stay and blueprints enter at `entryHigh`. */
  highKm: 60,
  /** A phase build week under `weekKm`, or a longest long run under `longKm`, warns (never refuses). */
  warn: { weekKm: 40, longKm: 25 },
  /** A predicted marathon pace is held to this share of critical speed at most. */
  mpCapOfCs: 0.94,
  /** Goal and prediction further apart than this share make the engine ask which to train for. */
  askPct: 0.03,
  /** Within this many days of the race no long run is moved; a missed one is dropped. */
  noMoveDays: 21,
  /** Form (%) the two build weeks before the taper aim at. */
  deepAim: -25,
  /** Under this share of judged work reps in target in a key session counts as missed paces. */
  paceMissShare: 0.5,
  /**
   * Pain that stops the phase's progression, on the limits Idag already uses: the veto level (`READINESS.painVeto`) once in
   * `windowDays`, or `READINESS.pain.level` on `repeatDays` different days of them (the days a pain counts for Idag).
   */
  injury: { level: READINESS.painVeto.level, repeatLevel: READINESS.pain.level, repeatDays: 3, windowDays: READINESS.pain.days },
} as const;

/**
 * Real injury, not daily form (docs/decisions/fartlek-race-specific-phase.md): pain at `RACE_PHASE.injury.level` or more
 * in the last `windowDays` days (today included), or at `repeatLevel` or more on `repeatDays` different days of them. It
 * holds the race phase's progression and offers a re-plan; a bad day on its own never does.
 */
export interface InjuryStop { reason: "severe" | "repeated"; /** The highest level that counted. */ level: number; dates: ISODate[] }
export function injuryStop(pain: PainEntry[], today: ISODate): InjuryStop | null {
  const L = RACE_PHASE.injury;
  const recent = pain.filter((p) => within(p.date, today, L.windowDays));
  const severe = recent.filter((p) => p.level >= L.level);
  if (severe.length) return { reason: "severe", level: Math.max(...severe.map((p) => p.level)), dates: [...new Set(severe.map((p) => p.date))].sort() };
  const some = recent.filter((p) => p.level >= L.repeatLevel);
  const dates = [...new Set(some.map((p) => p.date))].sort();
  return dates.length >= L.repeatDays ? { reason: "repeated", level: Math.max(...some.map((p) => p.level)), dates } : null;
}

/** The paces (sec/km) the phase trains at; null when no source gives one (targets then fall back to zones). */
export interface RacePaces { mp: number | null; hmp: number | null }

/* ---------- Marathon pace ---------- */


export type PaceSource = "prediction" | "capped" | "goal" | "threshold" | "none";
export type PaceChoice = "prediction" | "goal";

export interface RacePaceInput {
  /** The race's distance: within 1 km of the half or the marathon. */
  distanceKm: number;
  /** The predicted pace (sec/km) of a marathon and of a half; null when the prediction has no inputs. */
  predMp: number | null;
  predHmp: number | null;
  /** Critical speed, m/s. */
  csMps: number | null;
  goalSeconds: number | null;
  /** Threshold pace, sec/km. */
  thresholdPace: number | null;
  /** What the runner picked when asked; with none, the prediction is used and `ask` says whether to ask. */
  choice?: PaceChoice | null;
}
export interface RacePaceResult {
  mp: number | null; hmp: number | null; source: PaceSource;
  /** Goal and prediction differ by more than `RACE_PHASE.askPct`: the engine must ask which to train for. */
  ask: boolean;
  /** MP comes from a goal faster than the cap (94 % of CS): the engine warns. */
  overCap: boolean;
}

/** The pace at `toKm` of a runner who ran `paceSec` sec/km over `fromKm` (Riegel). */
const scaleTo = (paceSec: number, fromKm: number, toKm: number) => riegel(paceSec * fromKm, fromKm * 1000, toKm * 1000) / toKm;

/**
 * The paces the race phase trains at. Prediction first (it carries the least injury risk): MP is held to
 * `mpCapOfCs` of CS, HMP is not. A goal the runner picked wins over the cap and sets `overCap`; with no prediction
 * the goal is used, then threshold (`mpFromThreshold`, `hmpFromThreshold`: the inverse of `neededThreshold`), then none.
 * Goal and prediction more than `askPct` apart set `ask` until the runner has chosen.
 */
export function racePace(i: RacePaceInput): RacePaceResult {
  const marathon = raceKindOf(i.distanceKm) === "marathon";
  const goal = i.goalSeconds ? i.goalSeconds / i.distanceKm : null;
  const cap = i.csMps ? 1000 / (RACE_PHASE.mpCapOfCs * i.csMps) : null;
  const round = (x: number | null) => (x == null ? null : Math.round(x));
  const fromGoal = (): RacePaceResult => {
    const mp = marathon ? goal! : scaleTo(goal!, i.distanceKm, MARATHON_KM);
    const hmp = marathon ? scaleTo(goal!, i.distanceKm, HALF_KM) : goal!;
    return { mp: round(mp), hmp: round(hmp), source: "goal", ask: false, overCap: cap != null && mp < cap - 0.5 };
  };
  if (i.choice === "goal" && goal) return fromGoal();

  const ownPred = marathon ? i.predMp : i.predHmp;
  if (ownPred != null || i.predMp != null || i.predHmp != null) {
    let mp = i.predMp ?? scaleTo(i.predHmp!, HALF_KM, MARATHON_KM);
    const hmp = i.predHmp ?? scaleTo(i.predMp!, MARATHON_KM, HALF_KM);
    let source: PaceSource = "prediction";
    if (cap != null && mp < cap) { mp = cap; source = "capped"; }
    const ask = !i.choice && goal != null && ownPred != null && Math.abs(goal - ownPred) / ownPred > RACE_PHASE.askPct;
    return { mp: round(mp), hmp: round(hmp), source, ask, overCap: false };
  }
  if (goal) return fromGoal();
  if (i.thresholdPace) return { mp: round(mpFromThreshold(i.thresholdPace)), hmp: round(hmpFromThreshold(i.thresholdPace)), source: "threshold", ask: false, overCap: false };
  return { mp: null, hmp: null, source: "none", ask: false, overCap: false };
}

/* ---------- What the server shows ---------- */

export interface PaceView { mp: number | null; hmp: number | null; source: PaceSource; overCap: boolean }
export interface PaceQuestion {
  /** "choose": goal and prediction are far apart. "recalc": a B race was run since the paces were locked. */
  kind: "choose" | "recalc";
  current: PaceView | null; prediction: PaceView; goal: PaceView | null;
}
export interface RacePaceView {
  raceId: number; name: string; date: ISODate; kind: "marathon" | "half"; wip: number;
  paces: PaceView; locked: boolean; lockedOn: ISODate | null; question: PaceQuestion | null;
  /** Real injury now: the phase holds every step and offers a re-plan. */
  injury: InjuryStop | null;
}

/* ---------- The phase in the planner ---------- */

/** What the planner needs to plan the race-specific phase; set on the seed when an A marathon or half is within 8 weeks. */
export interface PhaseSeed {
  race: { date: ISODate; kind: "marathon" | "half" };
  /** The paces the sessions are trained at (locked, else the proposal). */
  paces: RacePaces;
  paceSource: PaceSource;
  /** The step each blueprint starts at for the first week planned (`stepFor`): what was done before decides it. */
  steps: Record<BlueprintId, number>;
  /** The runner backed off (pain or missed paces): no deep aim (build plan step 6). */
  backOff: boolean;
  /** Real injury: every step is held and the deep aim is off (build plan step 5). */
  injury: boolean;
}

/** Weeks in phase for a week: `floor(days from the week's start to the race / 7) + 1`, so the race week is 1. */
export const wipOf = (weekStart: ISODate, raceDate: ISODate): number => Math.floor(daysBetween(weekStart, raceDate) / 7) + 1;

/** What the phase warns about (never a refusal): a build week under `warn.weekKm`, a longest long run under `warn.longKm`. */
export interface PhaseWarnings { lowWeek: { weekStart: ISODate; km: number } | null; shortLong: { km: number } | null }

/** `weeks`: the planned weeks, with their role, run km and long runs; weeks outside the phase and the race week don't count. */
export function phaseWarnings(weeks: { weekStart: ISODate; build: boolean; km: number; longKm: number | null }[], phase: PhaseSeed): PhaseWarnings {
  const inPhase = weeks.filter((w) => { const wip = wipOf(w.weekStart, phase.race.date); return wip >= 2 && wip <= RACE_PHASE.weeks; });
  const low = inPhase.filter((w) => w.build && w.km < RACE_PHASE.warn.weekKm).sort((a, b) => a.km - b.km)[0];
  const longs = inPhase.map((w) => w.longKm).filter((k): k is number => k != null);
  const longest = longs.length ? Math.max(...longs) : null;
  return {
    lowWeek: low ? { weekStart: low.weekStart, km: low.km } : null,
    shortLong: longest != null && longest < RACE_PHASE.warn.longKm ? { km: longest } : null,
  };
}
