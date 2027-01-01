import { formatAmount } from "./amounts";
import type { Ingredient, Meal, Or } from "./api";

/*
 * What goes as well as an ingredient, written under it in the recipe. Using it is said for one meal at a time
 * (Meal.swapped) and forgotten the next time the dish is planned.
 */

type Swaps = Pick<Meal, "swapped">;
export const swapOf = (meal: Swaps, i: Ingredient) => (i.or ? meal.swapped.find((s) => s.name === i.name) : undefined);
/** The ingredient as it is used, in the same step: what goes as well in its place, when that was chosen. */
export function used(i: Ingredient, meal: Swaps): Ingredient {
  if (!i.or || !swapOf(meal, i)) return i;
  const { amount, unit, name } = i.or;
  return { amount, unit, name, step: i.step };
}
/** "3 msk gelésocker", for as many as it is made for. */
export const amountOf = (i: Pick<Or, "amount" | "unit">, servings: number, of: number): string => formatAmount(i.amount === null ? null : (i.amount * servings) / of, i.unit);
export const wordsFor = (i: Pick<Or, "amount" | "unit" | "name">, servings: number, of: number): string => `${amountOf(i, servings, of)} ${i.name}`.trim();
