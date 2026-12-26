import type { Meal, Recipe } from "./api";
import { shownTags } from "./tags";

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
