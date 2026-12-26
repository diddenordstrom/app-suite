import type { Prefs, Staple } from "./api";
import { shopName } from "./amounts";

const from = (names: string[], easy: boolean): Staple[] => names.map((name) => ({ name, easy, out: false }));
export const FIRST_PREFS: Prefs = {
  people: 2, lunches: true,
  staples: [...from(["salt", "svartpeppar", "vetemjöl", "smör", "olja", "socker", "ris", "soja", "buljong"], false), ...from(["bröd", "ost", "ägg", "mjölk", "bakpulver", "sylt"], true)],
};

/** Other words for the same thing in recipes. */
const ALSO: Record<string, string[]> = {
  salt: ["flingsalt", "salt och peppar", "salt & peppar"], svartpeppar: ["peppar", "salt och peppar", "salt & peppar"],
  olja: ["olivolja", "rapsolja", "neutral olja"], smör: ["margarin", "svenskt smör från arla®", "smör- & rapsolja"], socker: ["strösocker"], soja: ["kinesisk soja", "japansk soja"],
};
const endsWith = new Set(["buljong", "buljongtärning"]);

/** Is `name`, as written in a recipe, this staple? "smör eller margarin" is smör, "smördeg" is not. */
export function isStaple(name: string, staple: string): boolean {
  const own = staple.toLocaleLowerCase("sv"), ways = [own, ...(ALSO[own] ?? [])];
  return shopName(name).split(" eller ").some((n) => ways.includes(n) || (endsWith.has(own) && [...endsWith].some((e) => n.endsWith(e))));
}
