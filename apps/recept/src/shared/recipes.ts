import type { Meal, Recipe } from "./api";
import { shownTags, WEEKDAY, WEEKEND } from "./tags";
import { addDays, isWeekend } from "./week";

/** When a dish was last on the table, and how often. A planned day counts once it is here. */
export function cooked(meals: Meal[], today: string): Map<number, { last: string; times: number }> {
  const out = new Map<number, { last: string; times: number }>();
  for (const m of meals) {
    if (m.date > today) continue;
    const c = out.get(m.recipeId);
    if (c) { c.times++; if (m.date > c.last) c.last = m.date; } else out.set(m.recipeId, { last: m.date, times: 1 });
  }
  return out;
}

/** Someone has said "not again", and nobody would gladly have it. */
export const isHidden = (r: Recipe): boolean => r.reviews.some((v) => v.verdict === "no") && !r.reviews.some((v) => v.verdict === "again");

/** What there was longest since comes first, never cooked before that. This order is all the suggesting there is. */
export function byLongestSince(recipes: Recipe[], meals: Meal[], today: string): Recipe[] {
  const c = cooked(meals, today);
  return [...recipes].sort((a, b) => (c.get(a.id)?.last ?? "").localeCompare(c.get(b.id)?.last ?? "") || b.createdAt - a.createdAt || b.id - a.id);
}

/** Every tag and every word have to fit; words are looked for in the title and the ingredients. */
export function filterRecipes(recipes: Recipe[], query: string, tags: string[]): Recipe[] {
  const words = query.toLocaleLowerCase("sv").split(/\s+/).filter(Boolean);
  return recipes.filter((r) => {
    const own = shownTags(r);
    if (!tags.every((t) => own.includes(t))) return false;
    const text = `${r.title} ${r.ingredients.map((i) => i.name).join(" ")}`.toLocaleLowerCase("sv");
    return words.every((w) => text.includes(w));
  });
}

/** Tags in `recipes` and how many have each, the most used first; those in `keep` always. */
export function countTags(recipes: Recipe[], keep: string[] = []): { tag: string; count: number }[] {
  const n = new Map<string, number>(keep.map((t) => [t, 0]));
  for (const t of recipes.flatMap(shownTags)) n.set(t, (n.get(t) ?? 0) + 1);
  return [...n].map(([tag, count]) => ({ tag, count }));
}

/** How long a dish rests before it is suggested again. */
export const REST_DAYS = 14;

/** What suits a day: from Friday to Sunday helg first, on the others quick and everyday dishes first and no helg at all. */
function suits(r: Recipe, day: string): "well" | "yes" | "no" {
  const treat = r.tags.includes(WEEKEND);
  if (isWeekend(day)) return treat ? "well" : "yes";
  return treat ? "no" : shownTags(r).some((t) => WEEKDAY.includes(t)) ? "well" : "yes";
}

/**
 * "Choose for me": by chance among the dishes that suit the day best, that the household hasn't had for two weeks, hasn't
 * planned and hasn't said no to. When those run out come the other dishes, and last the ones had lately.
 * `any` leaves out what suits the day, for when a tag was asked for.
 */
export function suggest(recipes: Recipe[], meals: Meal[], today: string, day: string, not: number[] = [], any = false, random = Math.random): Recipe | undefined {
  const from = addDays(today, -REST_DAYS);
  const planned = new Set([...not, ...meals.filter((m) => m.date >= today).map((m) => m.recipeId)]);
  const recent = new Set(meals.filter((m) => m.date >= from && m.date < today).map((m) => m.recipeId));
  const place = (r: Recipe) => (recent.has(r.id) ? 2 : 0) + (any || suits(r, day) === "well" ? 0 : 1) + random();
  return recipes.filter((r) => !isHidden(r) && !planned.has(r.id) && (any || suits(r, day) !== "no"))
    .map((r) => ({ r, at: place(r) })).sort((a, b) => a.at - b.at)[0]?.r;
}

/** Something for each of the days. The weekend chooses last, as it can have what the others can't. */
export function suggestDays(recipes: Recipe[], meals: Meal[], today: string, days: string[], not: number[] = []): Record<string, number> {
  const out: Record<string, number> = {};
  for (const day of [...days].sort((a, b) => Number(isWeekend(a)) - Number(isWeekend(b)))) {
    const r = suggest(recipes, meals, today, day, [...not, ...Object.values(out)]);
    if (r) out[day] = r.id;
  }
  return out;
}
