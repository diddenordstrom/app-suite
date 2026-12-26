import { formatAmount, fromBase, shopName, toBase } from "./amounts";
import type { Ingredient, Meal, Prefs, Recipe } from "./api";
import { groupOf, kindOf } from "./keeping";
import { FIRST_PREFS, isStaple } from "./staples";
import type { Take } from "./trips";

export type Shelf = "fresh" | "freezer" | "dry";
export interface Good {
  key: string;
  name: string;
  amount: string;
  /** The dishes that need it; none for a staple that is out. */
  dishes: string[];
  /** In most kitchens already, so not bought unless asked for. */
  staple: boolean;
  shelf: Shelf;
  /** What each dish takes of frozen meat or fish, when there are several: one bag for each. */
  bags: string[];
}

const FREE = new Set(["vatten", "water"]);
const whole = (meal: Meal): Take => ({ meal, keeps: true, fresh: true });
const say = (amount: number, unit: string) => { const b = fromBase(amount, unit); return formatAmount(b.amount, b.unit); };

/** What the meals need, added up where the name and the kind of measure are the same. Anything else gets a line of its own. */
export const shoppingList = (meals: Meal[], recipes: Recipe[], prefs: Prefs = { ...FIRST_PREFS, staples: [] }): Good[] => goodsFor(meals.map(whole), recipes, prefs);

/** The same for the parts of meals that one shop is for (trips.ts), with the staples that are out. */
export function goodsFor(parts: Take[], recipes: Recipe[], { staples, frozen }: Pick<Prefs, "staples" | "frozen">): Good[] {
  const byId = new Map(recipes.map((r) => [r.id, r]));
  const lines = new Map<string, { name: string; unit: string; sum: number | null; dishes: string[]; shelf: Shelf; bags: string[] }>();
  for (const { meal: m, keeps, fresh } of [...parts].sort((a, b) => a.meal.date.localeCompare(b.meal.date) || a.meal.id - b.meal.id)) {
    const r = byId.get(m.recipeId);
    if (!r) continue;
    for (const i of r.ingredients) {
      const name = shopName(i.name), kind = kindOf(i.name, frozen), cold = kind === "frozen";
      if (FREE.has(name) || !(kind === "fresh" ? fresh : keeps)) continue;
      const base = i.amount === null ? null : toBase((i.amount * m.servings) / r.servings, i.unit);
      const key = `${name}|${base ? base.unit : "-"}${cold ? "|frys" : ""}`;
      const line = lines.get(key) ?? { name, unit: base?.unit ?? "", sum: base && 0, dishes: [], shelf: cold ? "freezer" as const : kind === "dry" ? "dry" as const : "fresh" as const, bags: [] };
      if (base) { line.sum = (line.sum ?? 0) + base.amount; if (cold && groupOf(name)) line.bags.push(say(base.amount, base.unit)); }
      if (!line.dishes.includes(r.title)) line.dishes.push(r.title);
      lines.set(key, line);
    }
  }
  const goods = [...lines].map(([key, l]): Good => {
    const own = staples.filter((s) => isStaple(l.name, s.name));
    return { key, name: l.name, amount: l.sum === null ? "" : say(l.sum, l.unit), dishes: l.dishes, shelf: l.shelf, bags: l.bags.length > 1 ? l.bags : [], staple: own.some((s) => !s.easy) && !own.some((s) => s.out) };
  });
  const out = staples.filter((s) => s.out && !goods.some((g) => isStaple(g.name, s.name)));
  return [...goods, ...out.map((s): Good => ({ key: `slut|${s.name}`, name: s.name, amount: "", dishes: [], staple: false, shelf: kindOf(s.name, frozen) === "dry" ? "dry" : "fresh", bags: [] }))];
}

/** What it is called on a list that leaves the app, where no heading says that it is to be frozen. */
export const listName = (g: Good): string => `${g.name}${g.shelf === "freezer" && !/frys/i.test(g.name) ? " (fryst)" : ""}`;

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
