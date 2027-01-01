import type { Ingredient, Or } from "./api";

/** Ways to write a unit → the one spelling that is kept, so the same thing adds up in the shopping list. */
const SPELLINGS: Record<string, string[]> = {
  g: ["g", "gram", "gr"], kg: ["kg", "kilo", "kilogram"], hg: ["hg", "hekto"],
  ml: ["ml", "milliliter"], cl: ["cl", "centiliter"], dl: ["dl", "deciliter"], l: ["l", "liter", "litre"],
  krm: ["krm", "kryddmått"], tsk: ["tsk", "tesked", "teskedar", "tsp", "teaspoon", "teaspoons"], msk: ["msk", "matsked", "matskedar", "tbsp", "tablespoon", "tablespoons"],
  "": ["st", "st.", "styck", "stycken"],
  burk: ["burk", "burkar", "can", "cans", "tin", "tins"], paket: ["paket", "pkt", "pkt.", "förp", "förp.", "förpackning", "förpackningar"], påse: ["påse", "påsar"],
  klyfta: ["klyfta", "klyftor", "clove", "cloves"], kruka: ["kruka", "krukor"], ask: ["ask", "askar"], port: ["port", "port.", "portion", "portioner"], knippe: ["knippe", "knippen", "bunch"], bit: ["bit", "bitar"],
  kvist: ["kvist", "kvistar"], skiva: ["skiva", "skivor", "slice", "slices"], näve: ["näve", "nävar", "handful"], nypa: ["nypa", "nypor", "pinch"], cup: ["cup", "cups"], oz: ["oz"], lb: ["lb", "lbs"],
};
const UNIT = new Map(Object.entries(SPELLINGS).flatMap(([unit, ways]) => ways.map((w) => [w, unit] as const)));
const MANY: Record<string, string> = { burk: "burkar", påse: "påsar", klyfta: "klyftor", kruka: "krukor", ask: "askar", knippe: "knippen", bit: "bitar", kvist: "kvistar", skiva: "skivor", näve: "nävar", nypa: "nypor", cup: "cups" };

/** Measures of the same kind are added in one of them: 1 kg and 500 g is 1.5 kg. */
const BASE: Record<string, { unit: string; times: number }> = {
  kg: { unit: "g", times: 1000 }, hg: { unit: "g", times: 100 }, l: { unit: "dl", times: 10 }, cl: { unit: "dl", times: 0.1 }, ml: { unit: "dl", times: 0.01 },
};

/** "Matskedar" → "msk". A unit nobody has thought of is kept as it was written. */
export const foldUnit = (unit: string): string => { const u = unit.trim().toLocaleLowerCase("sv"); return UNIT.get(u) ?? u; };
export function toBase(amount: number, unit: string): { amount: number; unit: string } {
  const b = BASE[unit];
  return b ? { amount: amount * b.times, unit: b.unit } : { amount, unit };
}
/** Back to what one would say in a shop. */
export function fromBase(amount: number, unit: string): { amount: number; unit: string } {
  if (unit === "g" && amount >= 1000) return { amount: amount / 1000, unit: "kg" };
  if (unit === "dl" && amount >= 10) return { amount: amount / 10, unit: "l" };
  return { amount, unit };
}

const FRACTIONS: [number, string][] = [[0, ""], [1 / 4, "¼"], [1 / 3, "⅓"], [1 / 2, "½"], [2 / 3, "⅔"], [3 / 4, "¾"], [1, ""]];

/** A number as in a cookbook: "1½", "375", "0,1". */
export function formatNumber(n: number): string {
  if (n >= 20) return String(Math.round(n));
  const whole = Math.floor(n);
  const near = FRACTIONS.find(([f]) => Math.abs(n - whole - f) < 0.02);
  if (near) {
    const w = near[0] === 1 ? whole + 1 : whole;
    if (w || near[1]) return `${w || ""}${near[1]}`;
  }
  return String(Number(n.toPrecision(2))).replace(".", ",");
}

export function formatAmount(amount: number | null, unit: string): string {
  if (amount === null) return unit;
  return `${formatNumber(amount)} ${amount > 1 ? MANY[unit] ?? unit : unit}`.trim();
}

const GLYPHS: Record<string, string> = { "½": "1/2", "¼": "1/4", "¾": "3/4", "⅓": "1/3", "⅔": "2/3", "⅛": "1/8" };
const NUMBER = String.raw`\d+\s+\d+/\d+|\d+/\d+|\d+(?:[.,]\d+)?`;
const LEAD = new RegExp(String.raw`^(?:(?:ca|cirka|about)\.?\s+)?(${NUMBER})(?:\s*[-–—]\s*(${NUMBER}))?\s*(.*)$`, "i");

function toNumber(s: string): number {
  return s.trim().split(/\s+/).reduce((sum, part) => {
    const [a, b] = part.split("/");
    return sum + (b ? Number(a) / Number(b) : Number(a!.replace(",", ".")));
  }, 0);
}

/** One line as people write it: "1 ½ dl röda linser", "2-3 morötter", "salt". Of a span the larger is kept, so it is enough. */
export function parseIngredient(line: string): Ingredient | null {
  const text = line.replace(/[½¼¾⅓⅔⅛]/g, (g) => ` ${GLYPHS[g]} `).replace(/\s+/g, " ").replace(/^[-•*]\s+/, "").trim();
  if (!text) return null;
  const m = LEAD.exec(text);
  const amount = m ? toNumber(m[2] ?? m[1]!) : null;
  if (!m || amount === null || !Number.isFinite(amount) || amount <= 0 || !m[3]) return { amount: null, unit: "", name: text, step: null };
  const [first = "", ...rest] = m[3].split(" ");
  const unit = UNIT.get(first.toLocaleLowerCase("sv"));
  if (unit !== undefined && rest.length) return { amount, unit, name: rest.join(" "), step: null };
  return { amount, unit: "", name: m[3], step: null };
}

/** American measures in ours, rounded to what one can measure up: a cup is 2.4 dl. */
const FOREIGN: Record<string, { unit: string; times: number; to: number }> = { cup: { unit: "dl", times: 2.4, to: 0.25 }, oz: { unit: "g", times: 28.35, to: 5 }, lb: { unit: "g", times: 453.6, to: 10 } };
export const isForeign = (i: Pick<Ingredient, "amount" | "unit">): boolean => i.amount !== null && i.unit in FOREIGN;
export function toMetric<T extends Pick<Ingredient, "amount" | "unit">>(i: T): T {
  const f = FOREIGN[i.unit];
  if (!f || i.amount === null) return i;
  const n = i.amount * f.times;
  // A quarter of a cup is more than half a dl, and an eighth is spoons.
  if (f.unit === "dl" && n < 0.5) return { ...i, amount: Math.max(1, Math.round(n / 0.15)), unit: "msk" };
  return { ...i, amount: Math.max(f.to, Math.round(n / f.to) * f.to), unit: f.unit };
}

/** The line that parseIngredient reads back as the same thing. */
export const ingredientLine = (i: Ingredient): string => `${formatAmount(i.amount, i.unit)} ${i.name}`.trim();

const OR = /^(?:[-•*]\s+)?(?:eller|or)\s+(\S.*)$/i;
/** "eller 3 msk gelésocker: koka 30 sekunder": what goes as well as the ingredient on the line above, and after a colon what is done in another way. */
export function parseOr(line: string): Or | null {
  const text = OR.exec(line.trim())?.[1];
  if (!text) return null;
  const [, what, note] = /^(.*?)(?::(?:\s+(.*))?)?$/.exec(text)!;
  const i = parseIngredient(what!);
  return i && { amount: i.amount, unit: i.unit, name: i.name, note: note?.trim() ?? "" };
}
export const orLine = (o: Or): string => `eller ${formatAmount(o.amount, o.unit)} ${o.name}`.replace(/\s+/g, " ").trim() + (o.note && `: ${o.note}`);
/** All the lines of an ingredient, which parseIngredients reads back. */
export const ingredientLines = (i: Ingredient): string[] => [ingredientLine(i), ...(i.or ? [orLine(i.or)] : [])];
/** A whole list. An "eller" with nothing above it, or a second one, is kept as a line of its own, so that nothing written is lost. */
export function parseIngredients(lines: string[], one: (line: string) => Ingredient | null = parseIngredient, other: (line: string) => Or | null = parseOr): Ingredient[] {
  const all: Ingredient[] = [];
  for (const line of lines) {
    const or = other(line), last = all.at(-1);
    if (or && last && !last.or) { all[all.length - 1] = { ...last, or }; continue; }
    const i = one(line);
    if (i) all.push(i);
  }
  return all;
}

/** What it is called in a shop: "smör, till stekning" and "Smör (rumsvarmt)" are both smör. */
export const shopName = (name: string): string => name.replace(/\([^)]*\)/g, " ").split(",")[0]!.replace(/\s+/g, " ").trim().toLocaleLowerCase("sv") || name.trim().toLocaleLowerCase("sv");
