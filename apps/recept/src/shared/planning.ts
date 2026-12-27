import type { DayNote, Meal, Prefs, Recipe } from "./api";
import { alike, hurry, waste } from "./mix";
import { REST_DAYS } from "./recipes";
import { FIRST_PREFS } from "./staples";
import { BATCH, EASY, FRESH, QUICK, shownTags, WEEKDAY, WEEKEND } from "./tags";
import { addDays, daysBetween, mondayOf, weekday } from "./week";

/** From Sunday to Thursday: the dinners that become lunch at work the day after. */
export const PER_WEEK = [3, 4, 5] as const;
/** Days from Monday in the order they get a dish: with four Wednesday is open, with three Monday too. */
const ORDER = [6, 3, 1, 0, 2];
export const isTreatDay = (day: string): boolean => weekday(day) >= 5;

/** The days of a week, from its Monday, that are to have a dish when it should have `n`. Those that have one already count. */
export function dishDays(monday: string, n: number, taken: string[]): string[] {
  const days = ORDER.map((d) => addDays(monday, d));
  const own = days.filter((d) => taken.includes(d));
  return [...own, ...days.filter((d) => !taken.includes(d))].slice(0, Math.max(n, own.length)).sort();
}

/** Monday to Thursday after a Sunday that have no dish. A week that isn't planned yet is taken to be like the one before it. */
function openAfter(sunday: string, dishes: string[]): string[] {
  const open = (from: string) => [0, 1, 2, 3].map((n) => addDays(from, n)).filter((d) => !dishes.includes(d));
  const next = open(addDays(sunday, 1)), before = open(addDays(sunday, -6));
  return next.length < 4 ? next : before.length < 4 ? before.map((d) => addDays(d, 7)) : [];
}

/** Sunday to Thursday for lunch too; Sunday also for the lunches that next week's open weekdays give none to. */
export function servingsFor(day: string, prefs: Pick<Prefs, "people" | "lunches">, dishes: string[]): number {
  const { people, lunches } = prefs;
  if (!lunches || isTreatDay(day)) return people;
  const open = weekday(day) === 0 ? openAfter(day, dishes).length : 0;
  return people * (2 + open);
}
/** The days whose lunch a meal is: the day after, and with more servings the days after open evenings. */
export function lunchDays(meal: Meal, meals: Meal[], prefs: Pick<Prefs, "people" | "lunches">): string[] {
  if (!prefs.lunches || isTreatDay(meal.date)) return [];
  const boxes = Math.floor(meal.servings / prefs.people) - 1;
  const open = weekday(meal.date) === 0 ? openAfter(meal.date, meals.map((m) => m.date)) : [];
  return [meal.date, ...open].map((d) => addDays(d, 1)).slice(0, Math.max(0, boxes));
}

/** A theme that says how the food is goes for the whole week; a kitchen is for two or three evenings of it. */
const WHOLE = new Set(["protein", "billig", "vego", QUICK]);
/** Tags that already steer the plan, and so are no themes. */
const STEER = new Set([EASY, BATCH, WEEKEND, FRESH, "vardag"]);
export const isTheme = (tag: string): boolean => !STEER.has(tag);

/** What of the household's settings a plan goes by. */
export type Plans = Pick<Prefs, "people" | "lunches" | "frozen" | "lessWaste">;
/** So that a small cookbook with much of the same still gets what suits the day. */
const MAX_ALIKE = 3;
/** How much of what a dish would leave by itself is forgiven it. Tried on a real cookbook: at 0 dishes with cream were halved, at 1 most of the waste was still there. */
const ALONE = 0.8;

export interface Wish { day: string; /** After the first of the weeks that are planned. */ late: boolean; theme?: string }
/**
 * Dishes for a day, the best first: rested for two weeks, then the theme, then what keeps, then what suits the day, with
 * nothing advanced on a weekday, and nothing like the other dishes that week. Two things in common weigh as much as a dish
 * that doesn't suit the day. Then what leaves the least in opened packets, if the household wants that, and by chance among
 * equals. Never what is planned, left out by the household, or meant for evenings without a plan.
 */
export function ideasFor(recipes: Recipe[], meals: Meal[], today: string, { day, late, theme }: Wish, not: number[], prefs: Plans = FIRST_PREFS, random = Math.random): Recipe[] {
  const from = addDays(today, -REST_DAYS), sunday = weekday(day) === 0, treat = isTreatDay(day);
  const planned = new Set([...not, ...meals.filter((m) => m.date >= today).map((m) => m.recipeId)]);
  const recent = new Set(meals.filter((m) => m.date >= from && m.date < today).map((m) => m.recipeId));
  const byId = new Map(recipes.map((r) => [r.id, r])), near = meals.filter((m) => Math.abs(daysBetween(m.date, day)) <= 7);
  const before = prefs.lessWaste ? waste(near, byId) : 0, servings = servingsFor(day, prefs, [...near.map((m) => m.date), day]);
  // Mostly what sharing a packet saves. If all that is left counted, no cream at all would be the best plan.
  const spill = (r: Recipe) => {
    if (!prefs.lessWaste) return 0;
    const dish = { recipeId: r.id, date: day, servings };
    return Math.max(-1, Math.min(1, waste([...near, dish], byId) - before - ALONE * waste([dish], byId)));
  };
  const place = (r: Recipe) => {
    const tags = shownTags(r), fresh = tags.includes(FRESH);
    const well = sunday ? tags.includes(BATCH) : treat ? tags.includes(WEEKEND) : r.difficulty === "easy" || WEEKDAY.some((t) => tags.includes(t));
    return (recent.has(r.id) ? 16 : 0) + (theme && !tags.includes(theme) ? 8 : 0) + (late && fresh ? 4 : 0) + (well ? 0 : 2) + (r.difficulty === "hard" && !sunday && !treat ? 2 : 0) - (!late && fresh && weekday(day) > 0 && weekday(day) < 4 ? 1 : 0)
      + Math.min(MAX_ALIKE, alike(r, day, near, byId, theme)) + (spill(r) + random()) / 2;
  };
  return recipes.filter((r) => !r.excluded && !planned.has(r.id) && !r.tags.includes(EASY) && (sunday || treat || !r.tags.includes(WEEKEND)))
    .map((r) => ({ r, at: place(r) })).sort((a, b) => a.at - b.at).map((x) => x.r);
}

/** Dishes that are chosen but not planned yet, as the days they would be. */
export function asMeals(dishes: Record<string, number>, prefs: Pick<Prefs, "people" | "lunches">, taken: string[] = []): Meal[] {
  const days = [...Object.keys(dishes), ...taken];
  return Object.entries(dishes).map(([date, recipeId]) => ({ id: -recipeId, recipeId, date, servings: servingsFor(date, prefs, days), sent: false, freshSent: false, thawed: false }));
}

/** From Monday to Thursday the days are alike, so within a week those dishes can change places: what keeps shortest is cooked first. */
function hurryFirst(dishes: Record<string, number>, recipes: Recipe[], frozen: Prefs["frozen"]): Record<string, number> {
  const out = { ...dishes }, byId = new Map(recipes.map((r) => [r.id, r]));
  const days = Object.keys(dishes).filter((d) => weekday(d) > 0 && !isTreatDay(d)).sort();
  for (const monday of new Set(days.map(mondayOf))) {
    const week = days.filter((d) => mondayOf(d) === monday), rank = (id: number) => hurry(byId.get(id)!, frozen);
    week.map((d) => dishes[d]!).sort((a, b) => rank(a) - rank(b)).forEach((id, i) => { out[week[i]!] = id; });
  }
  return out;
}

/** A dish for each day. Sundays choose first, since few dishes are made to last. */
export function planFor(recipes: Recipe[], meals: Meal[], today: string, days: string[], start: string, themes: (string | undefined)[], prefs: Plans = FIRST_PREFS, random = Math.random): Record<string, number> {
  const out: Record<string, number> = {};
  const left = themes.map((t, w) => (t && !WHOLE.has(t) ? Math.min(3, Math.ceil(days.filter((d) => Math.floor(daysBetween(start, d) / 7) === w).length / 2)) : Infinity));
  for (const day of [...days].sort((a, b) => Number(weekday(a) !== 0) - Number(weekday(b) !== 0) || a.localeCompare(b))) {
    const w = Math.floor(daysBetween(start, day) / 7), theme = left[w]! > 0 ? themes[w] : undefined;
    const r = ideasFor(recipes, [...meals, ...asMeals(out, prefs, days)], today, { day, late: w > 0, theme }, [], prefs, random)[0];
    if (!r) continue;
    out[day] = r.id;
    if (theme && shownTags(r).includes(theme)) left[w]!--;
  }
  return hurryFirst(out, recipes, prefs.frozen);
}

/** For an evening without a plan: nödrätter, then simple dishes, then quick ones. Those longest ago first, so they change. */
export function easyDishes(recipes: Recipe[], meals: Meal[], today: string): Recipe[] {
  const last = new Map<number, string>();
  for (const m of meals) if (m.date <= today && m.date > (last.get(m.recipeId) ?? "")) last.set(m.recipeId, m.date);
  const planned = new Set(meals.filter((m) => m.date >= today).map((m) => m.recipeId));
  const tier = (r: Recipe) => (r.tags.includes(EASY) ? 0 : r.difficulty === "easy" ? 1 : shownTags(r).includes(QUICK) ? 2 : 3);
  return recipes.filter((r) => tier(r) < 3 && !r.excluded && !planned.has(r.id))
    .sort((a, b) => tier(a) - tier(b) || (last.get(a.id) ?? "").localeCompare(last.get(b.id) ?? "") || a.id - b.id);
}

/** Where a dish goes when tonight's isn't made: the next day with nothing on it. */
export function nextFree(meals: Meal[], notes: DayNote[], today: string): string {
  let day = addDays(today, 1);
  while (meals.some((m) => m.date === day) || notes.some((n) => n.date === day)) day = addDays(day, 1);
  return day;
}
