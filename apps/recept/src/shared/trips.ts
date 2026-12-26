import type { Meal, Trip } from "./api";
import { addDays, sundayOf } from "./week";

/*
 * A fortnight, from a Sunday, and its two shops. The big one before it starts has the first week whole and what keeps for
 * the second, frozen things included. The small one on the Saturday between has that day's dinner and the second week's
 * fresh things, chilled meat too.
 */

export const PERIOD_DAYS = 14;
export const REFILL_DAY = 6;

/** The planned fortnight `day` is in, or two weeks from its Sunday. */
export function periodAt(periods: string[], day: string): { start: string; planned: boolean } {
  const start = [...periods].sort().filter((p) => p <= day && day < addDays(p, PERIOD_DAYS)).at(-1);
  return start ? { start, planned: true } : { start: sundayOf(day), planned: false };
}
export const periodDays = (start: string): string[] => Array.from({ length: PERIOD_DAYS }, (_, n) => addDays(start, n));

/** Where the next fortnight starts: after the last one planned, else the coming Sunday (or today). */
export function nextStart(periods: string[], today: string): string {
  const last = [...periods].sort().at(-1);
  if (last && addDays(last, PERIOD_DAYS) > today) return addDays(last, PERIOD_DAYS);
  const sunday = sundayOf(today);
  return sunday === today ? today : addDays(sunday, 7);
}

export interface Take { meal: Meal; /** What keeps, and what doesn't. */ keeps: boolean; fresh: boolean }

/** Which parts of which meals a shop is for. What was bought before is left out, and so are days that have been. */
export function takes(meals: Meal[], start: string, trip: Trip, today: string): Take[] {
  const refill = addDays(start, REFILL_DAY), end = addDays(start, PERIOD_DAYS);
  return meals.filter((m) => m.date >= today && m.date >= start && m.date < end).flatMap((meal) => {
    const d = meal.date, keeps = !meal.sent, fresh = !meal.freshSent;
    const t = trip === "all" ? { keeps, fresh }
      : trip === "first" ? { keeps: keeps && d !== refill, fresh: fresh && d < refill }
      // Put in the plan after the big shop: then all of it is bought now.
      : { keeps: keeps && (d === refill || (d > refill && today >= start)), fresh: fresh && d >= refill };
    return t.keeps || t.fresh ? [{ meal, ...t }] : [];
  });
}

/** What of a shop is on a list already, to be put back when that list was thrown away. */
export function sentParts(meals: Meal[], start: string, trip: Trip, today: string): Take[] {
  const refill = addDays(start, REFILL_DAY);
  return takes(meals.map((m) => ({ ...m, sent: false, freshSent: false })), start, trip, today).flatMap((t) => {
    const m = meals.find((x) => x.id === t.meal.id)!;
    const keeps = t.keeps && m.sent && (trip !== "refill" || m.date === refill), fresh = t.fresh && m.freshSent;
    return keeps || fresh ? [{ ...t, meal: m, keeps, fresh }] : [];
  });
}
