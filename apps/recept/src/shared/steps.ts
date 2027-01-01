import { shopName } from "./amounts";
import type { Ingredient } from "./api";

/** "löken", "potatisen", "morötterna": how a thing is spoken of once it is known. */
const ENDING = "(?:e?n|e?t|a|na|erna|arna|orna)?";
const says = (step: string, word: string) => new RegExp(`(?<!\\p{L})${word.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}${ENDING}(?!\\p{L})`, "iu").test(step);

/**
 * Puts each ingredient with the first step that names it, for recipes that don't say (those from links). The whole name
 * is looked for first, then its last word: röda linser → linser. How strong or fat it is doesn't count: ättika 12% → ättika. What no step names stays loose. Only for showing, never
 * saved; a recipe where someone has said which step uses what is left as it is.
 */
export function withSteps(ingredients: Ingredient[], steps: string[]): Ingredient[] {
  if (ingredients.some((i) => i.step !== null)) return ingredients;
  return ingredients.map((i) => {
    const names = shopName(i.name).replace(/\s*\d+(?:[.,]\d+)?\s*%/g, "").split(/ (?:eller|or) /);
    for (const words of [names, names.map((n) => n.split(" ").at(-1)!)]) {
      const step = steps.findIndex((s) => words.some((w) => w.length > 1 && says(s, w)));
      if (step >= 0) return { ...i, step };
    }
    return i;
  });
}
