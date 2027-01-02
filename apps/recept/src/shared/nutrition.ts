import { shopName, toBase } from "./amounts";
import type { Ingredient, Meal, Recipe } from "./api";
import { contentsOf, type Food } from "./foods";
import { buyName, buyUnit, fromSpoons, isPinch, packOf, packs } from "./packs";
import { courseOf } from "./planning";
import { used } from "./swaps";

/*
 * About what is in one serving, added up from the ingredients each time it is shown: nothing is saved, so it is right
 * as soon as a recipe is changed. It is an estimate, as nobody knows how big a helping is or how much fat stays in the pan.
 */

export interface Nutrition {
  kcal: number; protein: number; carbs: number; fat: number;
  /** What the recipe serves it with without saying how much, and the grams for each that are counted with. */
  assumed: { name: string; grams: number }[];
  /** What isn't counted, since nobody has said what is in it. */
  missing: string[];
}

/** More oil than this is for deep frying, and most of it stays in the pot. */
const DEEP_FRY = 350;
const FRIED_IN = 12;
/** What is served beside is told when it makes a difference. */
const TELL_KCAL = 75;

/** "burrata (à 125 g)" is for each, "4 filéer motsvarar ca 600 g" and "bacon, 140 g" for all of it. */
function saidGrams(name: string, amount: number): number | null {
  const m = /(à\s+(?:ca\s+)?)?(\d+)\s*g\b/i.exec(name);
  return m ? Number(m[2]) * (m[1] ? amount : 1) : null;
}

function gramsOf(i: Ingredient, food: Food): number | null {
  const written = buyUnit(i.name, i.unit), base = toBase(i.amount!, written), { amount, unit } = fromSpoons(base.amount, base.unit);
  if (unit === "g") return amount;
  const said = unit === "dl" ? null : saidGrams(i.name, amount);
  if (said !== null) return said;
  const own = (food.grams as Record<string, number | undefined>)[unit];
  if (own !== undefined) return amount * own;
  const pack = packOf(buyName(i.name)), part = pack?.has.g ? packs(pack, amount, unit) : null;
  return part === null ? null : part * pack!.has.g!;
}

/** Without it the sum would say nothing: more than a trifle of something, or nobody knows how much. */
function isMuch(i: Ingredient, servings: number): boolean {
  if (i.amount === null) return false;
  const base = toBase(i.amount, i.unit), { amount, unit } = fromSpoons(base.amount, base.unit);
  if (isPinch(unit)) return false;
  return unit === "g" ? amount / servings >= 30 : unit === "dl" ? amount / servings >= 0.25 : true;
}

/** null when the recipe has nothing to count, or something big that isn't known. */
export function nutritionOf(ingredients: Ingredient[], servings: number): Nutrition | null {
  const sum = [0, 0, 0, 0], assumed: Nutrition["assumed"] = [], missing: string[] = [];
  let counted = false;
  for (const i of ingredients) {
    const food = contentsOf(i.name);
    if (food === null) continue;
    let grams = food && (i.amount === null ? food.grams.port ?? null : gramsOf(i, food));
    if (!food || grams == null) {
      if (isMuch(i, servings)) return null;
      missing.push(shopName(i.name));
      continue;
    }
    if (i.amount !== null) { counted = true; grams = food.per100[3] > 99 && grams > DEEP_FRY ? FRIED_IN : grams / servings; }
    else if ((grams * food.per100[0]) / 100 >= TELL_KCAL) assumed.push({ name: shopName(i.name).split(" eller ")[0]!, grams });
    food.per100.forEach((n, k) => { sum[k]! += (n * grams) / 100; });
  }
  const [kcal, protein, carbs, fat] = sum as [number, number, number, number];
  return counted ? { kcal, protein, carbs, fat, assumed, missing } : null;
}

/** What the meals of a week give on average, for each serving that is made. Starters, desserts and breakfast are no dinner or lunch box, and don't count. null with fewer than two dishes: then the dish says it itself. */
export function averageOf(meals: Meal[], recipes: Recipe[]): { kcal: number; protein: number; counted: number; of: number } | null {
  let kcal = 0, protein = 0, servings = 0, counted = 0, of = 0;
  for (const m of meals) {
    const r = recipes.find((x) => x.id === m.recipeId), course = r && courseOf(m, r);
    if (!r || (course !== "main" && course !== "lunch")) continue;
    of++;
    const n = nutritionOf(r.ingredients.map((i) => used(i, m)), r.servings);
    if (!n) continue;
    counted++; servings += m.servings; kcal += n.kcal * m.servings; protein += n.protein * m.servings;
  }
  return counted > 1 ? { kcal: kcal / servings, protein: protein / servings, counted, of } : null;
}
/** To the nearest ten, as it isn't known better than that. */
export const roundKcal = (kcal: number): number => Math.round(kcal / 10) * 10;
