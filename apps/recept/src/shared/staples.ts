import type { Prefs, Staple } from "./api";
import { shopName } from "./amounts";

const from = (names: string[], easy: boolean): Staple[] => names.map((name) => ({ name, easy, out: false }));
export const FIRST_PREFS: Prefs = {
  frozen: { chicken: true, mince: false, meat: false, cured: false, fish: true, seafood: true },
  people: 2, lunches: true, weeks: 2, lessWaste: true, avoid: [], lactoseFree: false, shopping: null,
  staples: [...from(["salt", "svartpeppar", "vetemjöl", "smör", "olja", "socker", "ris", "soja", "buljong"], false), ...from(["bröd", "ost", "ägg", "mjölk", "bakpulver", "sylt"], true)],
};

/** What is stored may be from before a setting was there. */
export const withDefaults = (p: Partial<Prefs> | null | undefined): Prefs => ({ ...FIRST_PREFS, ...p, frozen: { ...FIRST_PREFS.frozen, ...p?.frozen } });

/** Other words for the same thing in recipes. */
const ALSO: Record<string, string[]> = {
  salt: ["flingsalt", "salt och peppar", "salt & peppar"], svartpeppar: ["peppar", "salt och peppar", "salt & peppar"],
  olja: ["olivolja", "rapsolja", "matolja", "neutral olja"], smör: ["margarin", "svenskt smör från arla®", "smör- & rapsolja"], socker: ["strösocker"], soja: ["kinesisk soja", "japansk soja"],
};
const endsWith = new Set(["buljong", "buljongtärning", "buljongtärningar"]);

/** Is `name`, as written in a recipe, this staple? "smör eller margarin" is smör, "smördeg" is not. */
export function isStaple(name: string, staple: string): boolean {
  const own = staple.toLocaleLowerCase("sv"), ways = [own, ...(ALSO[own] ?? [])];
  return shopName(name).split(" eller ").some((n) => ways.includes(n) || (endsWith.has(own) && [...endsWith].some((e) => n.endsWith(e))));
}
