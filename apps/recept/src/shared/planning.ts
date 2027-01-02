import { type Course, COURSES, type DayNote, type Meal, type Prefs, type Recipe } from "./api";
import { isOut } from "./diet";
import { toThaw } from "./keeping";
import { alike, hurry, waste } from "./mix";
import { cooked, REST_DAYS } from "./recipes";
import { FIRST_PREFS } from "./staples";
import { BATCH, DESSERT, EASY, EVERYDAY, FRESH, isSide, QUICK, shownTags, STARTER, WEEKDAY, WEEKEND } from "./tags";
import { addDays, daysBetween, mondayOf, weekDays, weekday } from "./week";

/** The days that get a dish until the household says otherwise, counted from Monday: dinners that are lunch the day after, with Wednesday open. */
export const FIRST_DAYS = [0, 1, 3, 6];
export const isTreatDay = (day: string): boolean => weekday(day) >= 5;

/** The chosen days (0 = Monday) of the week that starts on `monday`. */
export const dishDays = (monday: string, on: number[]): string[] => weekDays(monday).filter((_, n) => on.includes(n));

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
const STEER = new Set([EASY, BATCH, WEEKEND, FRESH, EVERYDAY, DESSERT, STARTER]);
export const isTheme = (tag: string): boolean => !STEER.has(tag);

/** What of the household's settings a plan goes by. */
export type Plans = Pick<Prefs, "people" | "lunches" | "frozen" | "lessWaste">;
/** So that a small cookbook with much of the same still gets what suits the day. */
const MAX_ALIKE = 3;
/** How much of what a dish would leave by itself is forgiven it. Tried on a real cookbook: at 0 dishes with cream were halved, at 1 most of the waste was still there. */
const ALONE = 0.8;

/** Longer than most have after work. */
const LONG_EVENING = 60;
const isLong = (r: Recipe) => r.minutes !== null && r.minutes > LONG_EVENING;

export interface Wish { day: string; /** After the first of the weeks that are planned. */ late: boolean; theme?: string }
/** A dish that was just had weighs more than one that doesn't suit the day, so that in time the whole cookbook gets its turn. After this many days it weighs the least. */
const LONG_AGO = 180;
/** Suggested for a planned day at all. A nödrätt that is everyday food too is dinner like any other. */
const isDinner = (r: Recipe) => !isOut(r) && !isSide(r) && (!r.tags.includes(EASY) || r.tags.includes(EVERYDAY));
/**
 * Dishes for a day, the best first: rested for two weeks, then the theme, then what keeps, then what suits the day, with
 * nothing advanced on a weekday, and nothing like the other dishes that week. Two things in common weigh as much as a dish
 * that doesn't suit the day. What was never cooked goes before
 * what was, and that by how long ago. Then what leaves the least in opened packets, if the household wants that, and by
 * chance among equals. Never what is planned, left out by the household, a starter or dessert, or only for evenings without a plan.
 */
export function ideasFor(recipes: Recipe[], meals: Meal[], today: string, { day, late, theme }: Wish, not: number[], prefs: Plans = FIRST_PREFS, random = Math.random): Recipe[] {
  const from = addDays(today, -REST_DAYS), sunday = weekday(day) === 0, treat = isTreatDay(day);
  const planned = new Set([...not, ...meals.filter((m) => m.date >= today).map((m) => m.recipeId)]);
  const recent = new Set(meals.filter((m) => m.date >= from && m.date < today).map((m) => m.recipeId));
  const had = cooked(meals, today);
  // By chance among those never cooked; the others wait their turn, with a little chance so that a week planned anew can differ.
  const turn = (r: Recipe) => { const last = had.get(r.id)?.last; return last ? 1 + 2 * Math.max(0, 1 - daysBetween(last, today) / LONG_AGO) + random() / 5 : random() / 2; };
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
    const well = sunday ? tags.includes(BATCH) : treat ? tags.includes(WEEKEND) : !isLong(r) && ((r.difficulty === "easy" && r.minutes !== null) || WEEKDAY.some((t) => tags.includes(t)));
    return (recent.has(r.id) ? 16 : 0) + (theme && !tags.includes(theme) ? 8 : 0) + (late && fresh ? 4 : 0) + (well ? 0 : 2) + ((r.difficulty === "hard" || isLong(r)) && !sunday && !treat ? 2 : 0) - (!late && fresh && weekday(day) > 0 && weekday(day) < 4 ? 1 : 0)
      + Math.min(MAX_ALIKE, alike(r, day, near, byId, theme)) + turn(r) + spill(r) / 2;
  };
  return recipes.filter((r) => isDinner(r) && !planned.has(r.id) && (sunday || treat || !r.tags.includes(WEEKEND)))
    .map((r) => ({ r, at: place(r) })).sort((a, b) => a.at - b.at).map((x) => x.r);
}

/** Dishes that are chosen but not planned yet, as the days they would be. */
export function asMeals(dishes: Record<string, number>, prefs: Pick<Prefs, "people" | "lunches">, taken: string[] = []): Meal[] {
  const days = [...Object.keys(dishes), ...taken];
  return Object.entries(dishes).map(([date, recipeId]) => ({ id: -recipeId, recipeId, date, servings: servingsFor(date, prefs, days), course: null, sent: false, freshSent: false, thawed: false, swapped: [] }));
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

/**
 * The favourite of a week and its day: the one had longest ago that has rested, on the day it fits best. None when there is
 * one that week already, when none has rested, or when it would take a day that the week's theme needs (`themed` of them).
 */
function favouriteFor(recipes: Recipe[], meals: Meal[], today: string, days: string[], monday: string, late: boolean, theme: string | undefined, themed: number, prefs: Plans, random: () => number): { day: string; id: number } | undefined {
  const byId = new Map(recipes.map((r) => [r.id, r])), had = cooked(meals, today), from = addDays(today, -REST_DAYS);
  if (meals.some((m) => m.date >= monday && daysBetween(monday, m.date) < 7 && byId.get(m.recipeId)?.favourite)) return undefined;
  const last = (r: Recipe) => had.get(r.id)?.last ?? "";
  const fits = (r: Recipe) => r.favourite && last(r) < from && !(late && r.tags.includes(FRESH)) && (!theme || days.length > themed || shownTags(r).includes(theme));
  // Its place among all the dishes of a day, so that one made to last gets the Sunday.
  const all = days.flatMap((day) => ideasFor(recipes, meals, today, { day, late, theme }, [], prefs, random).map((r, at) => ({ day, r, at })));
  const best = all.filter((x) => fits(x.r)).sort((a, b) => last(a.r).localeCompare(last(b.r)) || a.at - b.at)[0];
  return best && { day: best.day, id: best.r.id };
}

/** A dish for each day: a favourite for each week first, then the Sundays, since few dishes are made to last. */
export function planFor(recipes: Recipe[], meals: Meal[], today: string, days: string[], start: string, themes: (string | undefined)[], prefs: Plans = FIRST_PREFS, random = Math.random): Record<string, number> {
  const out: Record<string, number> = {};
  const left = themes.map((t, w) => (t && !WHOLE.has(t) ? Math.min(3, Math.ceil(days.filter((d) => Math.floor(daysBetween(start, d) / 7) === w).length / 2)) : Infinity));
  const weekOf = (d: string) => Math.floor(daysBetween(start, d) / 7);
  const take = (day: string, r: Recipe) => { const w = weekOf(day), theme = themes[w]; out[day] = r.id; if (theme && shownTags(r).includes(theme)) left[w]!--; };
  for (const w of new Set(days.map(weekOf))) {
    const f = favouriteFor(recipes, [...meals, ...asMeals(out, prefs, days)], today, days.filter((d) => weekOf(d) === w), addDays(start, w * 7), w > 0, themes[w], left[w] ?? 0, prefs, random);
    if (f) take(f.day, recipes.find((r) => r.id === f.id)!);
  }
  for (const day of days.filter((d) => !out[d]).sort((a, b) => Number(weekday(a) !== 0) - Number(weekday(b) !== 0) || a.localeCompare(b))) {
    const w = weekOf(day), theme = left[w]! > 0 ? themes[w] : undefined;
    const r = ideasFor(recipes, [...meals, ...asMeals(out, prefs, days)], today, { day, late: w > 0, theme }, [], prefs, random)[0];
    if (r) take(day, r);
  }
  return hurryFirst(out, recipes, prefs.frozen);
}

/** For an evening without a plan: nödrätter, then simple dishes, then quick ones. Those longest ago first, so they change. */
export function easyDishes(recipes: Recipe[], meals: Meal[], today: string): Recipe[] {
  const last = new Map<number, string>();
  for (const m of meals) if (m.date <= today && m.date > (last.get(m.recipeId) ?? "")) last.set(m.recipeId, m.date);
  const planned = new Set(meals.filter((m) => m.date >= today).map((m) => m.recipeId));
  const tier = (r: Recipe) => (r.tags.includes(EASY) ? 0 : r.difficulty === "easy" ? 1 : shownTags(r).includes(QUICK) ? 2 : 3);
  return recipes.filter((r) => tier(r) < 3 && !isOut(r) && !isSide(r) && !planned.has(r.id))
    .sort((a, b) => tier(a) - tier(b) || (last.get(a.id) ?? "").localeCompare(last.get(b.id) ?? "") || a.id - b.id);
}

/** What a dish is that day: what was said, or else by its category. */
export const courseOf = (m: Pick<Meal, "course">, r: { tags: string[] }): Course => m.course ?? (r.tags.includes(STARTER) ? "starter" : r.tags.includes(DESSERT) ? "dessert" : "main");
/** Eaten in the evening. */
export const isEvening = (x: { meal: Meal; recipe: Recipe }): boolean => !["breakfast", "lunch"].includes(courseOf(x.meal, x.recipe));
/** The dishes of a day in the order they are eaten, and those of the same course as they were put there. */
export function served(day: string, meals: Meal[], recipes: Recipe[]): { meal: Meal; recipe: Recipe }[] {
  const place = (x: { meal: Meal; recipe: Recipe }) => COURSES.indexOf(courseOf(x.meal, x.recipe));
  return meals.filter((m) => m.date === day).flatMap((meal) => { const recipe = recipes.find((r) => r.id === meal.recipeId); return recipe ? [{ meal, recipe }] : []; })
    .sort((a, b) => place(a) - place(b));
}
/** What a dish changes places with when it is dragged to `day`: the only dish there, when it is the only one of its own day too and both are the same course. Else it is put beside what is there. */
export function tradesWith(meal: Meal, day: string, meals: Meal[], recipes: Recipe[]): { meal: Meal; recipe: Recipe } | null {
  const [here, there] = [served(meal.date, meals, recipes), served(day, meals, recipes)];
  const [a, b] = [here[0], there[0]];
  return here.length === 1 && there.length === 1 && a && b && courseOf(a.meal, a.recipe) === courseOf(b.meal, b.recipe) ? b : null;
}
/** Two dishes on each other's days. How many it is made for belongs to the day, for lunches or guests, but not once something is bought for it. */
export function traded(a: Meal, b: Meal): [Meal, Meal] {
  const bought = [a, b].some((m) => m.sent || m.freshSent);
  return [{ ...a, date: b.date, course: null, servings: bought ? a.servings : b.servings }, { ...b, date: a.date, course: null, servings: bought ? b.servings : a.servings }];
}
/** One dish of the day gives the lunches; what comes beside it is for those who eat then. */
export const servingsBeside = (r: Recipe, day: string, state: { meals: Meal[]; recipes: Recipe[]; prefs: Prefs }): number =>
  isSide(r) || served(day, state.meals, state.recipes).some((x) => courseOf(x.meal, x.recipe) === "main") ? state.prefs.people : servingsFor(day, state.prefs, state.meals.map((m) => m.date));

/** Where a dish goes when tonight's isn't made: the next day with nothing on it. */
export function nextFree(meals: Meal[], notes: DayNote[], today: string): string {
  let day = addDays(today, 1);
  while (meals.some((m) => m.date === day) || notes.some((n) => n.date === day)) day = addDays(day, 1);
  return day;
}

/**
 * When tonight's dinner isn't made. What keeps waits for the next empty day. What is thawed or fresh is for tomorrow, and it is
 * tomorrow's dinner that waits instead. The moves in the order they are to be made.
 */
export function putOff(state: { meals: Meal[]; notes: DayNote[]; recipes: Recipe[]; prefs: Prefs }, today: string): { meal: Meal; recipe: Recipe; to: string }[] {
  const { meals, notes, recipes, prefs } = state, evening = (day: string) => served(day, meals, recipes).filter(isEvening);
  const tonight = evening(today), free = nextFree(meals, notes, today), to = (day: string) => (x: { meal: Meal; recipe: Recipe }) => ({ ...x, to: day });
  const hurries = tonight.some((x) => x.meal.thawed || toThaw(x.meal, x.recipe, prefs.frozen).length > 0 || hurry(x.recipe, prefs.frozen) < 2);
  let next = addDays(today, 1);
  while (next < free && !evening(next).length) next = addDays(next, 1);
  // Not further than what is thawed can wait, and no better than the empty day when that is as near.
  if (!hurries || next >= free || daysBetween(today, free) <= 1 || daysBetween(today, next) > 2) return tonight.map(to(free));
  return [...evening(next).map(to(free)), ...tonight.map(to(next))];
}

/** Chance that is the same for everyone with the same words, so that all phones of a household get the same suggestion. */
export function chanceOf(words: string): () => number {
  let h = 2166136261;
  for (const c of words) h = Math.imul(h ^ c.codePointAt(0)!, 16777619);
  return () => { h = (h + 0x6d2b79f5) | 0; let x = Math.imul(h ^ (h >>> 15), 1 | h); x = (x + Math.imul(x ^ (x >>> 7), 61 | x)) ^ x; return ((x ^ (x >>> 14)) >>> 0) / 4294967296; };
}
