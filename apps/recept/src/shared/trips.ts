import type { Meal, Trip } from "./api";
import { addDays, mondayOf } from "./week";

/*
 * A fortnight, from a Monday, and its two shops. The big one, the weekend before, has what keeps for all of it and the fresh
 * things until the Friday. The small one, on the Saturday between, has the fresh things from that day on, chilled meat too.
 */

export const PERIOD_DAYS = 14;
/** Both shops are on a Saturday, counted from the Monday. */
export const BIG_DAY = -2;
export const REFILL_DAY = 5;

/** The planned fortnight `day` is in, or two weeks from its Monday. */
export function periodAt(periods: string[], day: string): { start: string; planned: boolean } {
  const start = [...periods].sort().filter((p) => p <= day && day < addDays(p, PERIOD_DAYS)).at(-1);
  return start ? { start, planned: true } : { start: mondayOf(day), planned: false };
}
export const periodDays = (start: string): string[] => Array.from({ length: PERIOD_DAYS }, (_, n) => addDays(start, n));

/** Where the next fortnight starts: the first Monday after what is planned, else the coming one (or today). */
export function nextStart(periods: string[], today: string): string {
  const last = [...periods].sort().at(-1), end = last ? addDays(last, PERIOD_DAYS) : today;
  const from = end > today ? end : today, monday = mondayOf(from);
  return monday === from ? from : addDays(monday, 7);
}

export interface Take { meal: Meal; /** What keeps, and what doesn't. */ keeps: boolean; fresh: boolean }

/** Which parts of which meals a shop is for. What was bought before is left out, and so are days that have been. */
export function takes(meals: Meal[], start: string, trip: Trip, today: string): Take[] {
  const refill = addDays(start, REFILL_DAY), end = addDays(start, PERIOD_DAYS);
  return meals.filter((m) => m.date >= today && m.date >= start && m.date < end).flatMap((meal) => {
    const d = meal.date, keeps = !meal.sent, fresh = !meal.freshSent;
    const t = trip === "all" ? { keeps, fresh }
      : trip === "first" ? { keeps, fresh: fresh && d < refill }
      // Put in the plan after the big shop: then all of it is bought now.
      : { keeps: keeps && d >= refill && today >= start, fresh: fresh && d >= refill };
    return t.keeps || t.fresh ? [{ meal, ...t }] : [];
  });
}

/** What of a shop is on a list already, to be put back when that list was thrown away. */
export function sentParts(meals: Meal[], start: string, trip: Trip, today: string): Take[] {
  return takes(meals.map((m) => ({ ...m, sent: false, freshSent: false })), start, trip, today).flatMap((t) => {
    const m = meals.find((x) => x.id === t.meal.id)!;
    const keeps = t.keeps && m.sent && trip !== "refill", fresh = t.fresh && m.freshSent;
    return keeps || fresh ? [{ ...t, meal: m, keeps, fresh }] : [];
  });
}
