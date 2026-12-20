import { FORM, PLAN_IF, underFloor, plannedDayLoad, SPORT_FACTORS, type DayLoad } from "./load";
import type { WorkoutSteps } from "./steps";
import type { Threshold, WorkoutType } from "./types";

/*
 * The planning engine's safety limits: form bands, the weekly km ramp and growth, race-day form and other
 * sports' load. The week and block generators (nextweek.ts, blockplan.ts) and their dialogs judge plans on
 * these. The block text editor's coach these once served was removed (docs/decisions/fartlek-no-block-text.md).
 */

export const COACH = {
  /**
   * Form bands as a share of fitness (`formPct`, docs/decisions/fartlek-form-relative.md): the deepest build
   * week at `goal` (−10 %) or below is building; below `floor` (−30 %) is too hard. Above `goal` is calm, which
   * is fine: form is a guard against too much, not a target to reach.
   */
  goal: FORM.building,
  floor: FORM.heavy,
  /**
   * Weekly km ramp (week / mean of it and the 3 before): planned weeks stay under `rampCap`, above `rampRisk` is flagged.
   * The same 1.3 as Dagsform's acute:chronic deduction starts at (`READINESS.km.from`), but the engine's own value:
   * tuning Dagsform no longer moves the block's km cap.
   */
  rampCap: 1.3,
  rampRisk: 1.4,
  /** A planned week adds at most this much on the week before. */
  weekGrowth: 1.1,
  /**
   * A build or specific week of an A marathon's plan may grow this much on the growth base, and no more than
   * `marathonTwoWeeks` over the week two before it (docs/decisions/fartlek-marathon-weekly-growth.md). The spike rule
   * on single sessions, the km ramp and the form guard stay as they are.
   */
  marathonGrowth: 1.175,
  marathonTwoWeeks: 1.3,
  /**
   * Race mode: an A or B race inside the block or up to `afterDays` after it; race-day form goal in % of fitness (`formPct`), as
   * the other bands. It was read in points until 2026-12-10, which a runner with fitness far from 100 couldn't land; `high` is 35 %
   * because the shallow end of the taper range (`TAPER.depths`) lands steady runners at 16–33 % (docs/decisions/fartlek-race-form-pct.md).
   */
  race: { low: FORM.fresh, high: 35, afterDays: 28 },
  /** Other sports: the weeks of history the weekly habit is the mean of. It is loaded as a planned cross session (`PLAN_IF.cross`). */
  cross: { historyWeeks: 6 },
} as const;

/** Load of `min` minutes a week of other sports, per day: at a planned cross session's intensity, as "other". */
export const crossLoadPerDay = (min: number): DayLoad => {
  const load = ((min / 60) * PLAN_IF.cross ** 2 * 100) / 7;
  return { fitness: load * SPORT_FACTORS.other.fitness, fatigue: load * SPORT_FACTORS.other.fatigue };
};

/** A planned session's load: by its steps when it has them, else by its km or minutes. */
export function itemLoad(p: { type: WorkoutType; km: number; durationMin: number | null; steps: WorkoutSteps | null }, t: Threshold | null): DayLoad {
  return plannedDayLoad({ type: p.type, status: "planned", distanceKm: p.durationMin != null ? null : p.km, durationMin: p.durationMin, steps: p.steps }, t);
}

/**
 * A week in one word, from its form the day after it as a share of fitness (docs/decisions/fartlek-block-planner.md): calm above
 * `COACH.goal`, building down to `heavyFrom`, heavy down to the floor, too heavy under it (`underFloor`, as the engine judges).
 * Read on the whole percent the runner sees, so a week never reads differently from its number.
 */
export const WEEK_WORD = { heavyFrom: -25 } as const;
export type WeekWord = "calm" | "building" | "heavy" | "tooHeavy";
export function weekWord(formPct: number): WeekWord {
  const p = Math.round(formPct);
  if (underFloor(formPct, COACH.floor)) return "tooHeavy";
  if (p < WEEK_WORD.heavyFrom) return "heavy";
  if (p <= COACH.goal) return "building";
  return "calm";
}
