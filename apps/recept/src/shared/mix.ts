import { toBase } from "./amounts";
import type { Meal, Prefs, Recipe } from "./api";
import { groupOf, kindOf } from "./keeping";
import { buyName, buyUnit, fromSpoons, packOf, packs } from "./packs";
import { BATCH, EASY, FRESH, QUICK, shownTags, WEEKEND } from "./tags";
import { daysBetween, mondayOf } from "./week";

/*
 * How the dishes of a week go together: not the same kind of food twice, what keeps shortest first, and what is opened for
 * one dish used up by another. It only ever chooses between dishes that would do anyway (planning.ts).
 */

/** Tags that say how a dish is and not what it is, so that two of them are no repetition. */
const HOW = new Set([QUICK, EASY, BATCH, FRESH, WEEKEND, "vardag", "protein", "billig", "enkel", "barnvänlig", "favorit"]);
/** The tag and what is told by the ingredients are the same thing. */
const TAG_FOR: Record<string, string> = { chicken: "kyckling", fish: "fisk" };
const PASTA = /pasta|spaghett|penne|fusilli|rigatoni|tagliatelle|linguine|farfalle|makaron|lasagne/;

/** What kind of food it is: its tags, the meat or fish in it, and pasta. Bacon and the like is in too much to count. */
export function foodOf(r: Recipe): Set<string> {
  const out = new Set(shownTags(r).filter((t) => !HOW.has(t)));
  for (const i of r.ingredients) {
    const name = buyName(i.name), group = groupOf(i.name);
    if (group && group !== "cured") out.add(TAG_FOR[group] ?? group);
    if (PASTA.test(name)) out.add("pasta");
  }
  return out;
}

const sameWeek = (a: string, b: string) => mondayOf(a) === mondayOf(b) || Math.abs(daysBetween(a, b)) <= 2;
/** How much of a dish there is already around that day: one for each dish and each thing they have in common. A theme is meant to come again. */
export function alike(r: Recipe, day: string, meals: Meal[], recipes: Map<number, Recipe>, theme?: string): number {
  const own = foodOf(r);
  let n = 0;
  for (const m of meals) {
    const other = m.recipeId !== r.id && sameWeek(m.date, day) ? recipes.get(m.recipeId) : undefined;
    if (other) for (const x of foodOf(other)) if (x !== theme && own.has(x)) n++;
  }
  return n;
}

/** Fresh fish and mince keep a day or two, other fresh meat a little longer: 0 is to be cooked first. Frozen things can wait. */
export function hurry(r: Recipe, frozen: Prefs["frozen"]): 0 | 1 | 2 {
  if (r.tags.includes(FRESH)) return 0;
  const groups = r.ingredients.filter((i) => kindOf(i.name, frozen) === "fresh").map((i) => groupOf(i.name));
  return groups.some((g) => g === "fish" || g === "seafood" || g === "mince") ? 0 : groups.some((g) => g === "chicken" || g === "meat") ? 1 : 2;
}

/** What goes off once it is opened, in the usual sizes of a Swedish shop. */
const OPENED: { is: RegExp; unit: string; sizes: number[] }[] = [
  { is: /^(?:visp|matlagnings)?grädde$/, unit: "dl", sizes: [2.5, 3, 5] },
  { is: /^(?:lätt )?crème fraiche$/, unit: "dl", sizes: [2, 5] },
  { is: /^gräddfil$/, unit: "dl", sizes: [3, 5] },
  { is: /^kokosmjölk$/, unit: "dl", sizes: [4] },
  { is: /^(?:naturell )?färskost$/, unit: "g", sizes: [200] },
  { is: /^(?:persilja|koriander|basilika|dill|mynta)$/, unit: "kruka", sizes: [1] },
];
/** From the first dish that a packet is for to the last. Cream says four to five days on it. */
export const OPEN_DAYS = 4;
/** A trifle more than the packet is no reason for another one. */
const ENOUGH = 0.9;

/** What is left of the packets that `need` takes, bought so that it is as little as possible. */
function left(need: number, sizes: number[]): number {
  let least = Infinity;
  const buy = (sum: number, from: number): void => {
    if (sum >= need * ENOUGH) { least = Math.min(least, Math.max(0, sum - need)); return; }
    for (let i = from; i < sizes.length; i++) buy(sum + sizes[i]!, i);
  };
  buy(0, 0);
  return least;
}

interface Use { day: string; amount: number }
type Dish = Pick<Meal, "recipeId" | "date" | "servings">;
/** For each thing that is opened: how much of it the dishes take, by the day. */
function uses(dishes: Dish[], recipes: Map<number, Recipe>): Map<string, { sizes: number[]; by: Use[] }> {
  const out = new Map<string, { sizes: number[]; by: Use[] }>();
  for (const m of [...dishes].sort((a, b) => a.date.localeCompare(b.date))) {
    const r = recipes.get(m.recipeId);
    for (const i of r?.ingredients ?? []) {
      const name = buyName(i.name).replace(/^grädde$/, "vispgrädde"), thing = i.amount === null ? undefined : OPENED.find((o) => o.is.test(name));
      if (!thing) continue;
      const b = toBase((i.amount! * m.servings) / r!.servings, buyUnit(i.name, i.unit)), base = fromSpoons(b.amount, b.unit), pack = packOf(name);
      const amount = base.unit === thing.unit ? base.amount : pack?.unit === thing.unit ? packs(pack, base.amount, base.unit) : null;
      if (amount === null) continue;
      const line = out.get(name) ?? { sizes: thing.sizes, by: [] }, last = line.by.at(-1);
      if (last?.day === m.date) last.amount += amount; else line.by.push({ day: m.date, amount });
      out.set(name, line);
    }
  }
  return out;
}

/** The dishes in a row that share a packet, so that the least is left; for each, the first day of its packet. */
function shared({ sizes, by }: { sizes: number[]; by: Use[] }): { left: number; from: string[] } {
  const best: { left: number; from: string[] }[] = [{ left: 0, from: [] }];
  for (let to = 1; to <= by.length; to++) {
    let b = { left: Infinity, from: [] as string[] };
    for (let from = to; from >= 1 && daysBetween(by[from - 1]!.day, by[to - 1]!.day) <= OPEN_DAYS; from--) {
      const part = by.slice(from - 1, to), n = best[from - 1]!.left + left(part.reduce((s, x) => s + x.amount, 0), sizes);
      if (n < b.left - 0.01) b = { left: n, from: [...best[from - 1]!.from, ...part.map(() => part[0]!.day)] };
    }
    best.push(b);
  }
  return best.at(-1)!;
}

/** What goes to waste, in packets of the smallest size. */
export const waste = (dishes: Dish[], recipes: Map<number, Recipe>): number =>
  [...uses(dishes, recipes).values()].reduce((sum, u) => sum + shared(u).left / u.sizes[0]!, 0);

/** What a day's dish takes from a packet that an earlier one opened, and when that was. */
export function fromOpened(day: string, dishes: Dish[], recipes: Map<number, Recipe>): { name: string; day: string } | null {
  for (const [name, u] of uses(dishes, recipes)) {
    const at = u.by.findIndex((x) => x.day === day), first = at < 0 ? undefined : shared(u).from[at];
    if (first && first !== day) return { name, day: first };
  }
  return null;
}
