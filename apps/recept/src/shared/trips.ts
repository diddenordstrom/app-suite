import type { DayNote, Meal, Prefs, Shopping, Span } from "./api";
import { addDays, daysBetween, mondayOf } from "./week";

/*
 * The menu goes by calendar weeks, and shopping by days: from one day to another, whatever weeks they are in. What is
 * bought is remembered for each dish, so spans may overlap. Fresh things are bought for the nearest week only and the rest
 * waits for the next time, which is all it takes for a big shop now and then with small ones between.
 */

export const MAX_WEEKS = 4;
/** How long fresh things are bought for. */
export const FRESH_DAYS = 7;

/** The planned weeks that still have something on them. One that was emptied is to be planned again. */
export const plannedWeeks = ({ periods, meals, notes }: { periods: string[]; meals: Meal[]; notes: DayNote[] }): string[] =>
  periods.filter((p) => [...meals, ...notes].some((x) => mondayOf(x.date) === p));

/** The first Monday, from today on, of a week that isn't planned. */
export function nextStart(planned: string[], today: string): string {
  let monday = mondayOf(today) === today ? today : addDays(mondayOf(today), 7);
  while (planned.includes(monday)) monday = addDays(monday, 7);
  return monday;
}
/** The week to show when none is asked for: this one, or the next planned when there is nothing left of this. */
export function weekNow(planned: string[], meals: Meal[], today: string): string {
  const here = mondayOf(today), next = planned.filter((p) => p > today).sort()[0];
  return !next || planned.includes(here) || meals.some((m) => m.date >= today && m.date < addDays(here, 7)) ? here : next;
}

/** What to shop for when nothing is asked for: `weeks` from today, or from the first dish when there is none so soon. */
export function spanFor(meals: Meal[], today: string, weeks: number, shopping: Shopping | null = null): Span {
  if (shopping) return spanByShop(meals, today, shopping);
  const end = (from: string) => addDays(from, weeks * 7 - 1);
  const first = meals.filter((m) => m.date >= today && (!m.sent || !m.freshSent)).map((m) => m.date).sort()[0];
  const from = first && first > end(today) ? first : today;
  return { from, to: end(from) };
}

/** For who has a day for it: until the shop after the next. From the next one, when nothing is to be bought before it. */
function spanByShop(meals: Meal[], today: string, shopping: Shopping): Span {
  const shop = nextShop(shopping, today), to = addDays(shop, shopping.every * 7), early = meals.some((m) => m.date >= today && m.date <= shop && (!m.sent || !m.freshSent));
  return { from: early ? today : shop, to, freshTo: !early || daysBetween(today, shop) <= PLAN_AHEAD ? addDays(shop, FRESH_DAYS) : addDays(today, FRESH_DAYS - 1) };
}

export interface Take { meal: Meal; /** What keeps, and what doesn't. */ keeps: boolean; fresh: boolean }
const within = (meals: Meal[], { from, to }: Span, today: string) => meals.filter((m) => m.date >= today && m.date >= from && m.date <= to);
const isNear = (m: Meal, s: Span) => !!s.allFresh || (s.freshTo ? m.date <= s.freshTo : daysBetween(s.from, m.date) < FRESH_DAYS);

/** Which parts of which meals are to be bought. What was bought before is left out, and so are days that have been. */
export const takes = (meals: Meal[], s: Span, today: string): Take[] => within(meals, s, today)
  .map((meal) => ({ meal, keeps: !meal.sent, fresh: !meal.freshSent && isNear(meal, s) })).filter((t) => t.keeps || t.fresh);
/** The fresh part of the meals it is too early to buy it for. */
export const waiting = (meals: Meal[], s: Span, today: string): Take[] => within(meals, s, today)
  .filter((m) => !m.freshSent && !isNear(m, s)).map((meal) => ({ meal, keeps: false, fresh: true }));
/** What is on a list already, to be put back when that list was thrown away. */
export const sentParts = (meals: Meal[], s: Span, today: string): Take[] => within(meals, s, today)
  .map((meal) => ({ meal, keeps: meal.sent, fresh: meal.freshSent })).filter((t) => t.keeps || t.fresh);

/** The next day they shop, today included. */
export function nextShop({ from, every }: Shopping, today: string): string {
  const step = every * 7, gone = daysBetween(from, today);
  return gone <= 0 ? addDays(from, -Math.floor(-gone / step) * step) : addDays(from, Math.ceil(gone / step) * step);
}
/** How long before a shop it is time to plan. */
export const PLAN_AHEAD = 2;
/** Fewer dishes a week than this, and the days that are shopped for are not planned yet. */
const FEW = 2;
const daysWith = ({ meals, notes }: { meals: Meal[]; notes: DayNote[] }, from: string, days: number): number =>
  new Set([...meals, ...notes].map((x) => x.date).filter((d) => d >= from && daysBetween(from, d) < days)).size;
/** Each of the weeks that are shopped for has some dishes; one full week doesn't make up for an empty one. */
const isPlanned = (state: { meals: Meal[]; notes: DayNote[] }, shop: string, every: number): boolean => Array.from({ length: every }, (_, w) => addDays(shop, w * 7 + 1)).every((from) => daysWith(state, from, 7) >= FEW);
/** The shop that is to be planned for today, when its days have next to nothing on them. */
export function toPlanFor(shopping: Shopping | null, meals: Meal[], notes: DayNote[], today: string): string | null {
  if (!shopping) return null;
  const shop = nextShop(shopping, addDays(today, 1));
  if (daysBetween(today, shop) !== PLAN_AHEAD) return null;
  return isPlanned({ meals, notes }, shop, shopping.every) ? null : shop;
}

/** The days a menu is suggested for. `shop` is when the food for them is bought, if that is known. */
export interface PlanSpan { from: string; days: number; shop: string | null }
/** From the day after a shop until the next one, the first that isn't planned; or whole calendar weeks when they have said no day, or asked for one week. */
export function planSpan(state: { periods: string[]; meals: Meal[]; notes: DayNote[]; prefs: Pick<Prefs, "shopping" | "weeks"> }, today: string, week?: string): PlanSpan {
  const { shopping, weeks } = state.prefs;
  if (week) return { from: mondayOf(week), days: 7, shop: null };
  if (!shopping) return { from: nextStart(plannedWeeks(state), today), days: weeks * 7, shop: null };
  const days = shopping.every * 7;
  let shop = nextShop(shopping, today);
  while (isPlanned(state, shop, shopping.every)) shop = addDays(shop, days);
  return { from: addDays(shop, 1), days, shop };
}
