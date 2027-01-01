import { addDays, daysBetween, type ISODate } from "./dates";
import type { AwayPeriod } from "./away";
import type { PauseReason } from "./pause";
import { REPEAT, scaleWeek, type RepeatRefs } from "./repeatweek";
import { sportEffortOf } from "./sports";
import { RUN_WORKOUT_TYPES, type Workout } from "./types";

/*
 * The first week back after a pause (docs/decisions/fartlek-sick-mode.md): the seven days after it at 70 %, offered on Idag as
 * before → after and never applied by itself. The sessions keep their days; the hard ones in the first days become easy.
 */

export const BACK = {
  days: 7,
  /** A shorter pause than this (days) takes nothing from the week after it. A fever and an injury always get the offer. */
  minDays: { sickHead: 4, sickBody: 1, injury: 1, tired: 4 } as Record<PauseReason, number>,
  /** Hard sessions in this many first days back become easy ones. */
  easyDays: 3,
} as const;

/** What the easing changes on a session, and what undo puts back. */
export type BackFields = Pick<Workout, "type" | "distanceKm" | "durationMin" | "steps" | "blueprint" | "focus" | "treadmill" | "effort">;
export interface BackItem { id: number; from: BackFields; to: BackFields }
/** The runner's answer, kept on the pause: `eased` holds what it wrote, so undo survives a reload. */
export type BackAnswer = { answer: "kept" } | { answer: "eased"; items: BackItem[]; targets: { weekStart: ISODate; from: number; to: number }[] };

export const backFields = (w: Workout): BackFields => ({
  type: w.type, distanceKm: w.distanceKm, durationMin: w.durationMin, steps: w.steps, blueprint: w.blueprint,
  focus: w.focus ?? null, treadmill: !!w.treadmill, effort: w.effort ?? null,
});

/** The latest pause that is over, while its first week back is on; null while paused again, or when it was too short to matter. */
export function backAfter(periods: AwayPeriod[], today: ISODate): (AwayPeriod & { reason: PauseReason }) | null {
  const pauses = periods.filter((p): p is AwayPeriod & { reason: PauseReason } => !!p.reason && p.from <= today);
  const last = pauses.sort((a, b) => b.to.localeCompare(a.to))[0];
  if (!last || last.to >= today || daysBetween(last.to, today) > BACK.days) return null;
  return daysBetween(last.from, last.to) + 1 >= BACK.minDays[last.reason] ? last : null;
}

const isHard = (w: Workout) => ["threshold", "intervals", "fartlek"].includes(w.type) || ["threshold", "intervals"].includes(sportEffortOf(w) ?? "");

/** The planned sessions of the first week back, eased. `firstDay` is the day after the pause. Only the sessions that change are returned. */
export function easeBack(week: Workout[], firstDay: ISODate, refs: RepeatRefs): BackItem[] {
  // A hard session turned easy first loses its reps, so its size is eased as an easy session's.
  const calm = week.map((w): Workout => (isHard(w) && w.date < addDays(firstDay, BACK.easyDays)
    ? { ...w, type: RUN_WORKOUT_TYPES.includes(w.type) ? "easy" : w.type, effort: w.effort ? "easy" : w.effort, steps: null, blueprint: null, focus: null, treadmill: false } : w));
  const eased = scaleWeek(calm, "light", refs);
  return week.map((w, i) => ({ id: w.id, from: backFields(w), to: backFields(eased[i]) }))
    .filter((x) => JSON.stringify(x.from) !== JSON.stringify(x.to));
}

/** The share of the week the easing keeps, for the text. */
export const BACK_SHARE = REPEAT.light;
