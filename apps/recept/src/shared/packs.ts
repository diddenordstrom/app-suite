import { shopName } from "./amounts";

/*
 * What a recipe measures and what one buys are different things: 5 dl sugar is a packet, and nobody shops for a teaspoon
 * of oregano. The sizes are the usual ones in a Swedish shop, and only for things that nearly always come in one size.
 */

/** So little that the measure says nothing in a shop. */
const PINCHES = new Set(["krm", "tsk", "msk", "nypa", "klyfta", "kvist"]);
export const isPinch = (unit: string): boolean => PINCHES.has(unit);
/** In dl, for what comes in packets. */
const SPOONS: Record<string, number> = { krm: 0.01, tsk: 0.05, msk: 0.15 };

interface Pack { is: RegExp; unit: "paket" | "burk"; g: number; dl?: number }
const PACKS: Pack[] = [
  { is: /^(strö)?socker$/, unit: "paket", g: 1000, dl: 11 },
  { is: /^florsocker$/, unit: "paket", g: 500, dl: 8 },
  { is: /^vetemjöl( special)?$/, unit: "paket", g: 2000, dl: 33 },
  { is: /^((jasmin|basmati|långkornigt |rundkornigt )?ris|(arborio|risotto|avorio)ris)$/, unit: "paket", g: 1000, dl: 12 },
  { is: /^(bulgur|couscous|matvete|quinoa|(röda |gröna |svarta |torkade )?linser)$/, unit: "paket", g: 500, dl: 6 },
  { is: /^(torkad )?(pasta|spaghett?i|penne|fusilli|rigatoni|tagliatelle|linguine|farfalle|makaroner|lasagneplattor)$/, unit: "paket", g: 500 },
  { is: /^(krossade|finkrossade|hela|konserverade) tomater$/, unit: "burk", g: 400, dl: 4 },
  { is: /^kokosmjölk$/, unit: "burk", g: 400, dl: 4 },
  { is: /^(kikärtor|kidneybönor|(svarta|vita|stora vita) bönor)$/, unit: "burk", g: 400 },
];

/** Which packet a thing comes in, or none when that isn't known. */
export const packOf = (name: string): Pack | undefined => PACKS.find((p) => p.is.test(shopName(name)));
/** How much of a packet an amount is; null when it can't be told, for a unit that is in neither weight nor volume. */
export function packs(p: Pack, amount: number, unit: string): number | null {
  if (unit === p.unit) return amount;
  if (unit === "g") return amount / p.g;
  const dl = unit === "dl" ? amount : SPOONS[unit] === undefined ? null : amount * SPOONS[unit]!;
  return dl === null || !p.dl ? null : dl / p.dl;
}
/** Whole ones. A trifle over is no reason to buy one more. */
export const wholePacks = (n: number): number => Math.max(1, Math.ceil(n - 0.1));

const SPICE = /\btorkad(e|t)? |krydd(a|or|blandning|mix)\b|\boregano\b|kummin|\bcurry\b|gurkmeja|\bkanel(stång|stänger)?\b|kardemumma|muskot|nejlik|peppar(korn)?\b|cayenne|lagerblad|(fänkåls|koriander|senaps)frön?\b|flakes|garam masala|(paprika|chili|lök|vitlöks|ingefärs)pulver|vaniljsocker|bikarbonat|bakpulver|maizena|majsstärkelse|örtsalt|flingsalt/;
/** A jar in the spice rack: taken to be at home, like a staple, when it is asked for by the spoon. */
export const isSpice = (name: string, unit: string): boolean => (unit === "" || isPinch(unit)) && SPICE.test(shopName(name));
