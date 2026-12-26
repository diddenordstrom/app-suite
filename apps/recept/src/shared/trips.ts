import type { Meal, Period, Trip } from "./api";
import { addDays, daysBetween, mondayOf } from "./week";

/*
 * A period of one to four weeks, from a Monday, and its shops. The big one, the weekend before, has what keeps for all of
 * it and the fresh things until the Friday. On each Saturday between there is a small one, with the fresh things of the
 * week that comes, chilled meat too. How many weeks is all that differs: a single one has only the big shop.
 */

export const MAX_WEEKS = 4;
/** Every shop is on a Saturday, counted from the Monday. */
const BIG_DAY = -2;
const REFILL_DAY = 5;

export type Shown = Period & { planned: boolean };
/** The planned period `day` is in, or as many weeks as the household is used to from its Monday, but none that are planned. */
export function periodAt(periods: Period[], day: string, usual: number): Shown {
  const own = [...periods].sort((a, b) => a.start.localeCompare(b.start)).filter((p) => p.start <= day && day < endOf(p)).at(-1);
  if (own) return { ...own, planned: true };
  const start = mondayOf(day), next = periods.map((p) => p.start).filter((s) => s > day).sort()[0];
  return { start, weeks: next ? Math.min(usual, Math.max(1, Math.floor(daysBetween(start, next) / 7))) : usual, planned: false };
}
/** What to show when no day is asked for: where we are, or what is planned next when nothing is left here. */
export function periodNow(periods: Period[], meals: Meal[], today: string, usual: number): Shown {
  const here = periodAt(periods, today, usual), next = periods.filter((p) => p.start > today).sort((a, b) => a.start.localeCompare(b.start))[0];
  return here.planned || !next || meals.some((m) => m.date >= today && m.date < endOf(here)) ? here : { ...next, planned: true };
}
/** The first day after it. */
export const endOf = (p: Period): string => addDays(p.start, p.weeks * 7);
export const periodDays = (p: Period): string[] => Array.from({ length: p.weeks * 7 }, (_, n) => addDays(p.start, n));

/** Where the next period starts: the first Monday after what is planned, else the coming one (or today). */
export function nextStart(periods: Period[], today: string): string {
  const from = [today, ...periods.map(endOf)].sort().at(-1)!, monday = mondayOf(from);
  return monday === from ? from : addDays(monday, 7);
}

/** 0 = the big shop, 1 = the first Saturday between, and so on. */
const place = (trip: Trip): number => TRIP_NAMES.indexOf(trip as (typeof TRIP_NAMES)[number]);
const TRIP_NAMES = ["first", "refill", "refill2", "refill3"] as const;
export const tripsOf = (p: Shown): Trip[] => (p.planned ? TRIP_NAMES.slice(0, p.weeks) : ["all"]);
export const shopDay = (p: Period, trip: Trip): string => { const n = place(trip); return addDays(p.start, n > 0 ? REFILL_DAY + 7 * (n - 1) : BIG_DAY); };
/** The shop that is next, from the Friday before it. */
export function tripAt(p: Shown, today: string): Trip {
  const trips = tripsOf(p), n = Math.floor((daysBetween(p.start, today) - REFILL_DAY + 1) / 7) + 1;
  return trips[Math.min(trips.length - 1, Math.max(0, n))]!;
}

export interface Take { meal: Meal; /** What keeps, and what doesn't. */ keeps: boolean; fresh: boolean }

/** Which parts of which meals a shop is for. What was bought before is left out, and so are days that have been. */
export function takes(meals: Meal[], p: Period, trip: Trip, today: string): Take[] {
  const n = place(trip), end = endOf(p), from = n > 0 ? shopDay(p, trip) : p.start;
  // The days that this shop has the fresh things for: until the next one.
  const until = trip === "all" || n + 1 >= p.weeks ? end : addDays(p.start, REFILL_DAY + 7 * n);
  return meals.filter((m) => m.date >= today && m.date >= from && m.date < end).flatMap((meal) => {
    const near = meal.date < until, fresh = !meal.freshSent && near;
    // Put in the plan after the big shop: then all of it is bought at the small one.
    const keeps = !meal.sent && (n <= 0 || (near && today >= p.start));
    return keeps || fresh ? [{ meal, keeps, fresh }] : [];
  });
}

/** What of a shop is on a list already, to be put back when that list was thrown away. */
export function sentParts(meals: Meal[], p: Period, trip: Trip, today: string): Take[] {
  return takes(meals.map((m) => ({ ...m, sent: false, freshSent: false })), p, trip, today).flatMap((t) => {
    const m = meals.find((x) => x.id === t.meal.id)!;
    const keeps = t.keeps && m.sent && place(trip) <= 0, fresh = t.fresh && m.freshSent;
    return keeps || fresh ? [{ ...t, meal: m, keeps, fresh }] : [];
  });
}
