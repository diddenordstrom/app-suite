import { formatAmount, fromBase, shopName, toBase } from "./amounts";
import type { Ingredient, Meal, Prefs, Recipe } from "./api";
import { groupOf, kindOf } from "./keeping";
import { isDairy, lactoseFree } from "./diet";
import { aboutFor, buyName, buyUnit, fromSpoons, inSpoons, isJar, isLittle, isPinch, isSpice, packOf, packs, wholePacks } from "./packs";
import { FIRST_PREFS, isStaple } from "./staples";
import { swapOf, used, wordsFor } from "./swaps";
import type { Take } from "./trips";

export type Shelf = "fresh" | "freezer" | "dry";
export interface Good {
  key: string;
  name: string;
  /** What to buy, as one would say in a shop; empty when a measure says nothing there. */
  amount: string;
  /** What the recipes take, when that is said in another way. */
  need: string;
  /** The dishes that need it; none for a staple that is out. */
  dishes: string[];
  /** In most kitchens already, so not bought unless asked for. */
  staple: boolean;
  shelf: Shelf;
  /** What each dish takes of frozen meat or fish, when there are several: one bag for each. */
  bags: string[];
  /** Some of the amount is what such a thing usually takes, as the recipe gives none. */
  about: boolean;
  /** Bought without lactose. */
  free: boolean;
}

const FREE = new Set(["vatten", "water"]);
const whole = (meal: Meal): Take => ({ meal, keeps: true, fresh: true });
const say = (amount: number, unit: string) => { const b = fromBase(amount, unit); return formatAmount(b.amount, b.unit); };

interface Line { name: string; needs: Map<string, number>; unit: string; sum: number | null; packs: number; dishes: string[]; shelf: Shelf; bags: string[]; spice: boolean; about: boolean }
/** What the meals need, added up where the name and the kind of measure are the same, in packets where those are known. Anything else gets a line of its own. */
export const shoppingList = (meals: Meal[], recipes: Recipe[], prefs: Prefs = { ...FIRST_PREFS, staples: [] }): Good[] => goodsFor(meals.map(whole), recipes, prefs);

/** What of the settings a list goes by. */
export type ListPrefs = Pick<Prefs, "staples" | "frozen"> & Partial<Pick<Prefs, "lactoseFree">>;
/** The same for the parts of meals that one shop is for (trips.ts), with the staples that are out. */
export function goodsFor(parts: Take[], recipes: Recipe[], { staples, frozen, lactoseFree: free = false }: ListPrefs): Good[] {
  const byId = new Map(recipes.map((r) => [r.id, r]));
  const lines = new Map<string, Line>();
  for (const { meal: m, keeps, fresh } of [...parts].sort((a, b) => a.meal.date.localeCompare(b.meal.date) || a.meal.id - b.meal.id)) {
    const r = byId.get(m.recipeId);
    if (!r) continue;
    for (const wanted of r.ingredients) {
      if (swapOf(m, wanted)?.home) continue;
      const i = used(wanted, m);
      const name = buyName(i.name), kind = kindOf(i.name, frozen), cold = kind === "frozen";
      if (FREE.has(name) || !(kind === "fresh" ? fresh : keeps)) continue;
      const about = i.amount === null ? aboutFor(name, m.servings) : null;
      const written = about?.unit ?? buyUnit(i.name, i.unit), whole = about ? toBase(about.amount, about.unit) : i.amount === null ? null : toBase((i.amount * m.servings) / r.servings, written), base = whole && fromSpoons(whole.amount, whole.unit);
      const pack = cold ? undefined : packOf(name), part = pack && base ? packs(pack, base.amount, base.unit) : null;
      const unit = part !== null ? pack!.unit : base && !isPinch(base.unit) && !(kind === "dry" && isJar(name, base.unit)) ? base.unit : null;
      const key = `${name}|${unit ?? "-"}${cold ? "|frys" : ""}`;
      const line: Line = lines.get(key) ?? { name, needs: new Map<string, number>(), unit: unit ?? "", sum: unit === null || part !== null ? null : 0, packs: 0, dishes: [], shelf: cold ? "freezer" as const : kind === "dry" ? "dry" as const : "fresh" as const, bags: [], spice: true, about: false };
      line.about ||= about !== null;
      if (base) line.needs.set(base.unit, (line.needs.get(base.unit) ?? 0) + base.amount);
      if (part !== null) line.packs += part;
      else if (base && unit !== null) { line.sum = (line.sum ?? 0) + base.amount; if (cold && groupOf(name)) line.bags.push(say(base.amount, base.unit)); }
      line.spice &&= isSpice(name, base ? written : "");
      if (!line.dishes.includes(r.title)) line.dishes.push(r.title);
      lines.set(key, line);
    }
  }
  // "Salt" and "2 msk grädde" need no line of their own when the thing is bought by the measure anyway.
  for (const [key, l] of lines) {
    if (l.packs || (l.sum !== null && !isLittle(l.sum, l.unit))) continue;
    const other = [...lines.values()].find((o) => o !== l && o.name === l.name && o.shelf === l.shelf);
    if (!other) continue;
    for (const [unit, n] of l.needs) other.needs.set(unit, (other.needs.get(unit) ?? 0) + n);
    other.dishes.push(...l.dishes.filter((d) => !other.dishes.includes(d)));
    lines.delete(key);
  }
  const goods = [...lines].map(([key, l]): Good => {
    const own = staples.filter((s) => isStaple(l.name, s.name));
    const amount = l.spice ? "" : l.packs ? say(wholePacks(l.packs, l.unit), l.unit) : l.sum === null || isLittle(l.sum, l.unit) ? "" : say(l.unit === "" || l.unit === "paket" || l.unit === "burk" ? Math.ceil(l.sum - 0.1) : l.sum, l.unit), need = [...l.needs].map(([unit, n]) => { const x = isLittle(n, unit) ? inSpoons(n) : { amount: unit === "dl" ? Math.round(n * 20) / 20 : n, unit }; return say(x.amount, x.unit); }).join(" + ");
    return { key, name: l.name, amount, need: need === amount ? "" : need, dishes: l.dishes, shelf: l.shelf, bags: l.bags.length > 1 ? l.bags : [], staple: (l.spice || own.some((s) => !s.easy)) && !own.some((s) => s.out), about: l.about && amount !== "", free: free && isDairy(l.name) };
  });
  const out = staples.filter((s) => s.out && !goods.some((g) => isStaple(g.name, s.name)));
  return [...goods, ...out.map((s): Good => ({ key: `slut|${s.name}`, name: s.name, amount: "", need: "", dishes: [], staple: false, shelf: kindOf(s.name, frozen) === "dry" ? "dry" : "fresh", bags: [], about: false, free: free && isDairy(s.name) }))];
}

/** Something that goes as well as one of the things to buy, for one of the dishes that need it. */
export interface Offer { /** The ingredient's name in the recipe. */ name: string; dish: string; /** "3 msk gelésocker Multi" */ what: string; meals: number[] }
export interface Row {
  good: Good;
  /** None of it is bought: what goes as well is at home. */
  gone: boolean;
  offers: Offer[];
  /** Those that were taken. Of a thing that other dishes need too, the rest is still bought. */
  taken: Offer[];
}
/** The goods as they are shown when something else may do. What is used from home instead keeps its place, so that it can be taken back. */
export function shopRows(parts: Take[], recipes: Recipe[], prefs: ListPrefs): Row[] {
  const goods = goodsFor(parts, recipes, prefs);
  const before = goodsFor(parts.map((p) => ({ ...p, meal: { ...p.meal, swapped: p.meal.swapped.filter((s) => !s.home) } })), recipes, prefs);
  const rows = [...before.map((b) => { const good = goods.find((g) => g.key === b.key); return { good: good ?? b, gone: !good, dishes: b.dishes, offers: [] as Offer[], taken: [] as Offer[] }; }),
    ...goods.filter((g) => !before.some((b) => b.key === g.key)).map((good) => ({ good, gone: false, dishes: good.dishes, offers: [] as Offer[], taken: [] as Offer[] }))];
  const found = new Map<string, { i: Ingredient; r: Recipe; home: boolean; servings: number; meals: number[] }>();
  for (const { meal: m, keeps, fresh } of parts) {
    const r = recipes.find((x) => x.id === m.recipeId);
    for (const i of r?.ingredients ?? []) {
      const swap = swapOf(m, i);
      if (!i.or || (swap && !swap.home) || !(kindOf(i.name, prefs.frozen) === "fresh" ? fresh : keeps)) continue;
      const key = `${r!.id}|${!!swap}|${i.name}`, f = found.get(key);
      if (!f) found.set(key, { i, r: r!, home: !!swap, servings: m.servings, meals: [m.id] });
      else if (!f.meals.includes(m.id)) { f.servings += m.servings; f.meals.push(m.id); }
    }
  }
  for (const { i, r, home, servings, meals } of found.values()) {
    const shelf = { frozen: "freezer", fresh: "fresh", dry: "dry" }[kindOf(i.name, prefs.frozen)], name = buyName(i.name);
    const row = rows.find((x) => x.good.name === name && x.good.shelf === shelf && x.dishes.includes(r.title));
    if (row) (home ? row.taken : row.offers).push({ name: i.name, dish: r.title, what: wordsFor(i.or!, servings, r.servings), meals });
  }
  return rows.map(({ good, gone, offers, taken }) => ({ good, gone, offers, taken }));
}

/** With what the household needs it to be. */
export const goodName = (g: Good): string => (g.free ? lactoseFree(g.name) : g.name);
/** What it is called on a list that leaves the app, where no heading says that it is to be frozen. */
export const listName = (g: Good): string => `${goodName(g)}${g.shelf === "freezer" && !/frys/i.test(g.name) ? " (fryst)" : ""}`;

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
