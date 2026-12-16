/**
 * What one run changed beyond the race bid (docs/decisions/fartlek-race-bid-reveal.md): the personal bests it set
 * and whether it is the longest run in a long while. Pure, so the reveal after a sync and the run's own page agree.
 */
import { daysBetween, type ISODate } from "./dates";
import type { DatedDistanceEffort } from "./bestefforts";

/** Distances under this are not "personal bests" here: 400 and 800 m only exist from second-by-second data. */
export const PB_MIN_M = 1000;
export interface Pb { distanceM: number; timeS: number; prevS: number }
/** `weeks` back to the previous run at least as long, or null when it is the longest on record. */
export interface Longest { weeks: number | null }

export const LONGEST_MIN_M = 10_000;
export const LONGEST_MIN_WEEKS = 4;
/** Fewer earlier runs than this and "longest" says nothing. */
export const LONGEST_MIN_HISTORY = 5;

/** The distances where this run beat every earlier run (same day counts as earlier). A first-ever time is not a record. */
export function pbsOf(activityId: string, date: ISODate, all: DatedDistanceEffort[]): Pb[] {
  const out: Pb[] = [];
  for (const e of all) {
    if (e.activityId !== activityId || e.distanceM < PB_MIN_M) continue;
    const prev = all.filter((o) => o.distanceM === e.distanceM && o.activityId !== activityId && o.date <= date).map((o) => o.timeS);
    if (!prev.length) continue;
    const best = Math.min(...prev);
    if (e.timeS < best) out.push({ distanceM: e.distanceM, timeS: e.timeS, prevS: best });
  }
  return out.sort((a, b) => a.distanceM - b.distanceM);
}

export function longestOf(run: { date: ISODate; distanceM: number }, runs: { date: ISODate; distanceM: number }[]): Longest | null {
  if (run.distanceM < LONGEST_MIN_M) return null;
  const before = runs.filter((r) => r.date < run.date).sort((a, b) => a.date.localeCompare(b.date));
  if (before.length < LONGEST_MIN_HISTORY) return null;
  const longer = before.filter((r) => r.distanceM >= run.distanceM).at(-1);
  if (!longer) return { weeks: null };
  const weeks = Math.floor(daysBetween(longer.date, run.date) / 7);
  return weeks >= LONGEST_MIN_WEEKS ? { weeks } : null;
}
