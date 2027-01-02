import type { Ingredient, Recipe } from "./api";

/*
 * What a household doesn't eat. Told by words, like how things keep (keeping.ts), so it can miss something a recipe calls
 * by another name. It looks at the title, the tags and every ingredient, and rather takes away one dish too many.
 */

export const DIETS = ["fish", "seafood", "nuts", "egg", "cheese", "pork"] as const;
export type Diet = (typeof DIETS)[number];
export const MAX_AVOIDED = 30;

const WORDS: Record<Diet, RegExp> = {
  fish: /fisk|lax|torsk|kolja|röding|(?<!per)sill|strömming|makrill|ansjovis|sardell|sardin|kaviar|rom(?![a-zåäöé])|(?<![a-zåäö])(?:sej|sik|ål|gös)|abborr|piggvar|flundra|rödspätta|öring|gädda|surimi|worcester|dashi|bonito|caesar/,
  seafood: /räk(?!na)|kräft|hummer|krabb|mussl|skaldjur|bläckfisk|ostron|scampi|pilgrims|surimi/,
  nuts: /nötter|nötssmör|jordnöt|valnöt|hasselnöt|cashew|mandel(?!potatis)|pistage|pistasch|pekan|pinjen|nougat|nutella|satay|pesto/,
  egg: /(?<![a-zåäö])ägg|majonnäs|aioli|maräng|pavlova|hollandaise|bearnaise|remoulad/,
  cheese: /ost(?:ar|en|sås|bitar)?(?![a-zåäö])|mozzarella|parmesan|halloumi|burrata|ricotta|chèvre|gruy|gorgonzola|pecorino|mascarpone|cheddar|(?<![a-zåäö])(?:brie|feta|grana)|västerbotten/,
  pork: /fläsk|bacon|skinka|pancetta|prosciutto|chorizo|salsiccia|korv|pork|karré|salami|kotlett|blandfärs/,
};
export const isDiet = (v: string): v is Diet => (DIETS as readonly string[]).includes(v);

/** The first of what the household avoids that is in the dish: one of DIETS, or a word of their own. */
export function unfitFor(r: Pick<Recipe, "title" | "tags"> & { ingredients: Ingredient[] }, avoid: string[]): string | null {
  if (!avoid.length) return null;
  const text = [r.title, ...r.tags, ...r.ingredients.map((i) => i.name)].join("\n").toLocaleLowerCase("sv");
  return avoid.find((a) => (isDiet(a) ? WORDS[a].test(text) : text.includes(a))) ?? null;
}
/** Not among the suggestions: left out by the household, or with something in it that they don't eat. */
export const isOut = (r: Pick<Recipe, "excluded" | "unfit">): boolean => r.excluded || !!r.unfit;

/** Milk and what is made of it, as it is called in a shop. */
const DAIRY = /mjölk|grädde|fraiche|gräddfil|(?<![a-zåäö])fil(?![a-zåäö])|yoghurt|kvarg|smetana|smör|ost(?:ar)?(?![a-zåäö])|mozzarella|parmesan|halloumi|burrata|ricotta|gorgonzola/;
const NO_DAIRY = /kokos|havre|soja|ris(?:mjölk|dryck)|mandel|jordnöt|nötssmör|laktosfri|kakaosmör|vegansk/;
export const isDairy = (name: string): boolean => DAIRY.test(name) && !NO_DAIRY.test(name);
/** "laktosfri grädde", "laktosfritt smör". */
export const lactoseFree = (name: string): string => `${/smör$/.test(name) ? "laktosfritt" : "laktosfri"} ${name}`;
