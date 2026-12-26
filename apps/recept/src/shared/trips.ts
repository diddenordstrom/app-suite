import { formatAmount, fromBase, shopName, toBase } from "./amounts";
import type { Ingredient, Meal, Recipe, Trip } from "./api";
import { addDays, sundayOf } from "./week";

/*
 * A fortnight, from a Sunday, and its two shops. The big one before it starts has the first week whole and what keeps for
 * the second, meat for the freezer included. The small one on the Saturday between has that day's dinner and the second
 * week's fresh things.
 */

export const PERIOD_DAYS = 14;
export const REFILL_DAY = 6;

/** The planned fortnight `day` is in, or two weeks from its Sunday. */
export function periodAt(periods: string[], day: string): { start: string; planned: boolean } {
  const start = [...periods].sort().filter((p) => p <= day && day < addDays(p, PERIOD_DAYS)).at(-1);
  return start ? { start, planned: true } : { start: sundayOf(day), planned: false };
}
export const periodDays = (start: string): string[] => Array.from({ length: PERIOD_DAYS }, (_, n) => addDays(start, n));

/** Where the next fortnight starts: after the last one planned, else the coming Sunday (or today). */
export function nextStart(periods: string[], today: string): string {
  const last = [...periods].sort().at(-1);
  if (last && addDays(last, PERIOD_DAYS) > today) return addDays(last, PERIOD_DAYS);
  const sunday = sundayOf(today);
  return sunday === today ? today : addDays(sunday, 7);
}

export type Kind = "meat" | "frozen" | "fresh" | "dry";
const FROZEN = /\bfrys(t|ta)\b|djupfryst/;
const KEEPS = /buljong|fond\b|krydd|sås\b|soja|krossad|passerad|puré|torkad|pulver|burk\b|konserv|inlagd|sylt|majonnäs|kokos|olja|vinäger|ättika|senap|majs|kräftost|mjukost|bakpotatismix|chips|gelé|juice|flakes|jordnöt|kräftstjärt|bambuskott|skorpsmul|ströbröd/;
const MEAT = /färs(?!k)|kyckling|kalkon|biff|högrev|fläsk|bacon|skinka|korv|salsiccia|chorizo|prosciutto|pancetta|salami|kött|karré|lamm|kalv|entrecôte|entrecote|oxfilé|lax|torsk|sej\b|fisk|räk|musslor|filé/;
const FRESH = /mjölk|grädde|\bfil\b|gräddfil|yoghurt|kvarg|fraiche|ost(ar)?\b|ricotta|mozzarella|burrata|halloumi|sallad|ruc+ola|tomat|gurka|paprika|lök|potatis|morot|morötter|kål|rabbi|broccoli|spenat|persilja|dill|basilika|koriander|timjan|rosmarin|mynta|selleri|svamp|champinjon|citron|lime|apelsin|äpple|banan|avokado|zucchini|squash|aubergine|bröd|pita|baguett|gnocchi|tofu|ingefära|bönskott|chili|sockerärt|groddar|haricots|sparris|fänkål|rödbet|palsternack/;
/** How a thing keeps, by its name. What is not known is taken to keep, which at worst puts it on the earlier list. */
export function kindOf(name: string): Kind {
  const n = shopName(name);
  // A dough in the chiller, whatever comes with it.
  if (/pizza(kit|deg)/.test(n)) return "fresh";
  return FROZEN.test(n) ? "frozen" : KEEPS.test(n) ? "dry" : MEAT.test(n) ? "meat" : FRESH.test(n) ? "fresh" : "dry";
}

export interface Take { meal: Meal; /** What keeps, and what doesn't. */ keeps: boolean; fresh: boolean; /** Its meat goes in the freezer. */ freeze: boolean }

/** Which parts of which meals a shop is for. What was bought before is left out, and so are days that have been. */
export function takes(meals: Meal[], start: string, trip: Trip, today: string): Take[] {
  const refill = addDays(start, REFILL_DAY), end = addDays(start, PERIOD_DAYS);
  return meals.filter((m) => m.date >= today && m.date >= start && m.date < end).flatMap((meal) => {
    const d = meal.date, keeps = !meal.sent, fresh = !meal.freshSent;
    const t = trip === "all" ? { keeps, fresh, freeze: false }
      : trip === "first" ? { keeps: keeps && d !== refill, fresh: fresh && d < refill, freeze: d > refill }
      // Put in the plan after the big shop: then all of it is bought now.
      : { keeps: keeps && (d === refill || (d > refill && today >= start)), fresh: fresh && d >= refill, freeze: false };
    return t.keeps || t.fresh ? [{ meal, ...t }] : [];
  });
}

/** What of a shop is on a list already, to be put back when that list was thrown away. */
export function sentParts(meals: Meal[], start: string, trip: Trip, today: string): Take[] {
  const refill = addDays(start, REFILL_DAY);
  return takes(meals.map((m) => ({ ...m, sent: false, freshSent: false })), start, trip, today).flatMap((t) => {
    const m = meals.find((x) => x.id === t.meal.id)!;
    const keeps = t.keeps && m.sent && (trip !== "refill" || m.date === refill), fresh = t.fresh && m.freshSent;
    return keeps || fresh ? [{ ...t, meal: m, keeps, fresh }] : [];
  });
}

const scaled = (i: Ingredient, m: Meal, r: Recipe): string => {
  if (i.amount === null) return "";
  const b = toBase((i.amount * m.servings) / r.servings, i.unit), said = fromBase(b.amount, b.unit);
  return formatAmount(said.amount, said.unit);
};
/** What to take out the evening before: the meat of a meal in a planned fortnight's second week. */
export function toThaw(meal: Meal, recipe: Recipe | undefined, periods: string[]): string[] {
  const p = periodAt(periods, meal.date);
  if (!recipe || !p.planned || meal.date <= addDays(p.start, REFILL_DAY)) return [];
  return recipe.ingredients.filter((i) => kindOf(i.name) === "meat").map((i) => `${scaled(i, meal, recipe)} ${shopName(i.name)}`.trim());
}
