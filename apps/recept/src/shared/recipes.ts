import type { Meal, Recipe } from "./api";
import { shownTags, WEEKEND } from "./tags";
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

/**
 * "Choose for me": any dish the household hasn't had for two weeks, hasn't planned and hasn't said no to, by chance.
 * When there are too few of those the rest goes too, as long as it isn't planned. No weights, on purpose.
 */
export function suggest(recipes: Recipe[], meals: Meal[], today: string, count: number, not: number[] = [], random = Math.random): Recipe[] {
  const from = addDays(today, -REST_DAYS);
  const planned = new Set([...not, ...meals.filter((m) => m.date >= today).map((m) => m.recipeId)]);
  const recent = new Set(meals.filter((m) => m.date >= from && m.date < today).map((m) => m.recipeId));
  const free = recipes.filter((r) => !isHidden(r) && !planned.has(r.id));
  const shuffled = free.map((r) => ({ r, at: random() + (recent.has(r.id) ? 1 : 0) })).sort((a, b) => a.at - b.at);
  return shuffled.slice(0, count).map((x) => x.r);
}

/** Something for each of the days. A dish tagged helg waits for the weekend; the other days choose first, so there is something left for it. */
export function suggestDays(recipes: Recipe[], meals: Meal[], today: string, days: string[], not: number[] = [], random = Math.random): Record<string, number> {
  const out: Record<string, number> = {};
  for (const day of [...days].sort((a, b) => Number(isWeekend(a)) - Number(isWeekend(b)))) {
    const [r] = suggest(fitsDay(recipes, day), meals, today, 1, [...not, ...Object.values(out)], random);
    if (r) out[day] = r.id;
  }
  return out;
}
export const fitsDay = (recipes: Recipe[], day: string): Recipe[] => (isWeekend(day) ? recipes : recipes.filter((r) => !r.tags.includes(WEEKEND)));
