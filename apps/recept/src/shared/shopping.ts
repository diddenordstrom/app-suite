import { formatAmount, fromBase, shopName, toBase } from "./amounts";
import type { Ingredient, Meal, Recipe } from "./api";

export interface Good {
  key: string;
  name: string;
  amount: string;
  /** The dishes that need it. */
  dishes: string[];
  /** In most kitchens already, so not bought unless asked for. */
  staple: boolean;
}

const FREE = new Set(["vatten", "water"]);
const STAPLES = new Set(["salt", "flingsalt", "peppar", "svartpeppar", "salt och peppar", "salt & peppar", "olja", "olivolja", "rapsolja", "neutral olja"]);

/** What the meals need, added up where the name and the kind of measure are the same. Anything else gets a line of its own. */
export function shoppingList(meals: Meal[], recipes: Recipe[]): Good[] {
  const byId = new Map(recipes.map((r) => [r.id, r]));
  const lines = new Map<string, { name: string; unit: string; sum: number | null; dishes: string[] }>();
  for (const m of [...meals].sort((a, b) => a.date.localeCompare(b.date) || a.id - b.id)) {
    const r = byId.get(m.recipeId);
    if (!r) continue;
    for (const i of r.ingredients) {
      const name = shopName(i.name);
      if (FREE.has(name)) continue;
      const base = i.amount === null ? null : toBase((i.amount * m.servings) / r.servings, i.unit);
      const key = `${name}|${base ? base.unit : "-"}`;
      const line = lines.get(key) ?? { name, unit: base?.unit ?? "", sum: base && 0, dishes: [] };
      if (base) line.sum = (line.sum ?? 0) + base.amount;
      if (!line.dishes.includes(r.title)) line.dishes.push(r.title);
      lines.set(key, line);
    }
  }
  return [...lines].map(([key, l]) => {
    const said = l.sum === null ? null : fromBase(l.sum, l.unit);
    return { key, name: l.name, amount: said ? formatAmount(said.amount, said.unit) : "", dishes: l.dishes, staple: STAPLES.has(l.name) };
  });
}

/** Meals still to shop for: not sent before, and not a day that has been. */
export const toShop = (meals: Meal[], days: string[], today: string): Meal[] => meals.filter((m) => !m.sent && m.date >= today && days.includes(m.date));

/** The measure each thing is mostly written in, to keep to the same one: grädde → dl. */
export function usualUnits(recipes: { ingredients: Ingredient[] }[]): Map<string, string> {
  const seen = new Map<string, Map<string, number>>();
  for (const i of recipes.flatMap((r) => r.ingredients)) {
    if (i.amount === null) continue;
    const { unit } = toBase(1, i.unit);
    const units = seen.get(shopName(i.name)) ?? new Map<string, number>();
    units.set(unit, (units.get(unit) ?? 0) + 1);
    seen.set(shopName(i.name), units);
  }
  return new Map([...seen].map(([name, units]) => [name, [...units].sort((a, b) => b[1] - a[1])[0]![0]]));
}

/** Ingredients written in another kind of measure than in the household's other recipes; they would not add up. */
export function oddUnits(ingredients: Ingredient[], usual: Map<string, string>): { name: string; unit: string; usual: string }[] {
  return ingredients.flatMap((i) => {
    if (i.amount === null) return [];
    const name = shopName(i.name), { unit } = toBase(1, i.unit), u = usual.get(name);
    return u === undefined || u === unit ? [] : [{ name, unit, usual: u }];
  });
}
