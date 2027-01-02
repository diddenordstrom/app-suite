import { formatAmount, fromBase, shopName, toBase } from "./amounts";
import type { ColdGroup, Ingredient, Meal, Prefs, Recipe } from "./api";
import { used } from "./swaps";

/*
 * How a thing is bought and kept, told by its name. What the recipe says goes first ("fryst kyckling", "färsk lax"); when
 * it says nothing, meat and fish are what the household usually has them as (Prefs.frozen).
 */

export type Kind = "frozen" | "fresh" | "dry";
type Usual = Prefs["frozen"];

const FROZEN = /\b(?:djup)?frys(?:t|ta|en|na)\b/;
const CHILLED = /\bfärsk(?:t|a)?\b|\bkyl(?:d|da|t)\b|\bfärdig|grillad|\bstekt\b/;
const KEEPS = /buljong|fond\b|krydd|sås\b|soja(?!bön)|krossad|passerad|puré|torkad|pulver|burk\b|konserv|inlagd|sylt|majonnäs|kokos|olja|vinäger|ättika|senap|majs|kräftost|mjukost|chips|gelé|juice|flakes|jordnöt|kräftstjärt|bambuskott|skorpsmul|ströbröd/;
/** In the order they are looked for: kycklingfärs is mince, laxfilé is fish. */
const GROUPS: [ColdGroup, RegExp][] = [
  ["mince", /färs(?!k)/],
  ["cured", /bacon|skinka|korv|salsiccia|chorizo|prosciutto|pancetta|salami|sidfläsk/],
  ["chicken", /kyckling|kalkon|\banka|ankbröst/],
  ["seafood", /räk|mussl|skaldjur|bläckfisk|kräft/],
  ["fish", /lax|torsk|\bsej|fisk|kolja|röding|tonfisk/],
  ["meat", /biff|högrev|fläsk|kött|karré|lamm|kalv|entrec[oô]te|filé|pork|revben/],
];
const FRESH = /mjölk|grädde|\bfil\b|gräddfil|yoghurt|kvarg|fraiche|ost(ar)?\b|ricotta|mozzarella|burrata|halloumi|sallad|ruc+ola|tomat|gurka|paprika|lök|potatis|morot|morötter|kål|rabbi|broccoli|spenat|persilja|dill|basilika|koriander|timjan|rosmarin|mynta|selleri|svamp|champinjon|citron|lime|apelsin|äpple|banan|avokado|zucchini|squash|aubergine|bröd|pita|baguett|gnocchi|tofu|ingefära|bönskott|chili|sockerärt|groddar|haricots|sparris|fänkål|rödbet|palsternack/;

export function groupOf(name: string): ColdGroup | null {
  const n = shopName(name);
  return KEEPS.test(n) ? null : GROUPS.find(([, words]) => words.test(n))?.[0] ?? null;
}
/** What is not known is taken to keep, which at worst puts it on the earlier list. */
export function kindOf(name: string, usual: Usual): Kind {
  // With what stands in brackets or after a comma: "kycklingfilé (fryst)".
  const all = name.toLocaleLowerCase("sv").replace(/(färsk[at]?|fryst[a]?) (?:eller|alt) (?:färsk[at]?|fryst[a]?)/, "$1"), n = shopName(name);
  if (FROZEN.test(all)) return "frozen";
  // A dough in the chiller, whatever comes with it.
  if (/pizza(kit|deg)/.test(n)) return "fresh";
  if (KEEPS.test(n)) return "dry";
  const group = groupOf(n);
  if (group) return !CHILLED.test(all) && usual[group] ? "frozen" : "fresh";
  return FRESH.test(n) ? "fresh" : "dry";
}

const scaled = (i: Ingredient, m: Pick<Meal, "servings">, r: Recipe): string => {
  if (i.amount === null) return "";
  const b = toBase((i.amount * m.servings) / r.servings, i.unit), said = fromBase(b.amount, b.unit);
  return formatAmount(said.amount, said.unit);
};
const THAWED = /\b(?:upp)?tina(?:d|de|t)\b/;
/** Peas and prawns often go in as they are, so other things than meat and fish only when the recipe wants them thawed. */
function wantsThawing(i: Ingredient, r: Recipe): boolean {
  const group = groupOf(i.name);
  if (group && group !== "seafood") return true;
  if (THAWED.test(i.name.toLocaleLowerCase("sv"))) return true;
  const word = shopName(i.name).split(" ").at(-1)!.slice(0, 5);
  return r.steps.some((s) => { const low = s.toLocaleLowerCase("sv"); return THAWED.test(low) && low.includes(word); });
}
/** What to take out of the freezer the evening before. */
export function toThaw(meal: Pick<Meal, "servings" | "swapped">, recipe: Recipe | undefined, usual: Usual): string[] {
  return recipe ? recipe.ingredients.map((i) => used(i, meal)).filter((i) => kindOf(i.name, usual) === "frozen" && wantsThawing(i, recipe)).map((i) => `${scaled(i, meal, recipe)} ${shopName(i.name)}`.trim()) : [];
}
