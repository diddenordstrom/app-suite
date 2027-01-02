import { shopName } from "./amounts";

/*
 * What a recipe measures and what one buys are different things: 5 dl sugar is a packet, "4 port penne" is pasta, and
 * nobody shops for a teaspoon of oregano. In a shop a thing has a name, and a weight, a volume, or a number of them.
 */

/** How it is prepared or how good it is, which goes before the name in recipes from the web. */
const BEFORE = /^(?:ev\.?|eventuellt|gärna|ca|några droppar|lite|port(?:ioner)?|(?:fin|grov|ny|tunt |stekt och )?(?:riven|rivet|rivna|hackad|hackat|hackade|skivad|skivade|skuren|skurna|malen|mald|malet|strimlad|strimlade|tärnad|tärnat|tärnade|pressad|krossad)|mortlade|finstött|finstötta|smält|rumsvarmt|kokta?|rostade|vita(?= sesam)|salta(?= grov)|konc(?:entrerad)?\.?|kallt|varmt|fast(?= potatis)|färska?(?= (?:ingefära|persilja|bladpersilja|koriander|basilika|dill|mynta|timjan|rosmarin|gräslök|oregano|salvia|dragon))|arla köket®?|svenskt(?= smör)) /;
const SIZES = /^(?:små|mellan|mellanstora|stora)$/;
/** Grated on the packet too, so that is what one looks for. */
const KEEPS_WORD = /^riven (?:mozzarella|ost|pizzaost)/;
/** Says how a thing is and not what: "rökt eller kokt skinka" is ham, and the first way of it. */
const HOW_ONLY = /^(?:färsk|fryst|rökt|kokt|torkad|röd|svart|grön|gul|vit|ljus|mörk|stark|mild)[at]?$/;
/** One name for the same thing, where a recipe has a plural or a part of it. */
const SAME: [RegExp, string][] = [
  [/^vitlöksklyft(?:a|or)$/, "vitlök"], [/^(?:finrivet )?citron(?:skal|saft|juice)$/, "citron"], [/^lime(?:skal|saft|juice)$/, "lime"], [/^ägg(?:ula|ulor|vita|vitor)$/, "ägg"],
  [/^gula lökar$/, "gul lök"], [/^rödlökar$/, "rödlök"], [/^salladslökar$/, "salladslök"], [/^schalottenlökar$/, "schalottenlök"], [/^morot$/, "morötter"], [/^tomat$/, "tomater"], [/^potatisar$/, "potatis"],
  [/^timjankvist(?:ar)?$/, "timjan"], [/^bladpersilja$/, "persilja"], [/^strösocker$/, "socker"], [/^vitvins vinäger$/, "vitvinsvinäger"], [/^parmesanost$/, "parmesan"], [/^chili flakes$/, "chiliflakes"], [/^rött vin$/, "rödvin"], [/^smör- & rapsolja$/, "smör"], [/^mozzarellaostar$/, "mozzarella"],
  [/^(?:kryddpepparkorn)$/, "kryddpeppar"],
];
function strip(name: string): string {
  while (!KEEPS_WORD.test(name) && BEFORE.test(name)) name = name.replace(BEFORE, "");
  return name;
}
/** What to look for in a shop: "finrivet citronskal" is a lemon, "Svenskt Smör från Arla®" is butter. Of "a eller b" it is the first. */
export function buyName(written: string): string {
  const [first = "", ...others] = shopName(written).split(/ eller | alt /);
  // "malen eller finstött kryddpeppar": the first is no thing of its own.
  const second = (others[0] ?? "").split(" ");
  let name = (HOW_ONLY.test(first) && second.length > 1 ? `${first} ${second.slice(1).join(" ")}` : others.length && (strip(`${first} `) === "" || SIZES.test(first)) ? others.at(-1)! : first).replace(/ från arla®?$/, "").replace(/®/g, "").trim();
  name = strip(name);
  return SAME.find(([is]) => is.test(name))?.[1] ?? name;
}
/** The unit, where the name has it: "4 port penne", "3 vitlöksklyftor". */
export const buyUnit = (written: string, unit: string): string => (unit ? unit : /^port(?:ioner)? /i.test(written) ? "port" : /vitlöksklyft/i.test(written) ? "klyfta" : unit);

/** Measures that say nothing in a shop. Spoons are volume, and added up with it. */
const PINCHES = new Set(["nypa", "klyfta", "kvist", "näve"]);
export const isPinch = (unit: string): boolean => PINCHES.has(unit);
/** In dl: 1, 5 and 15 ml. */
const SPOONS: Record<string, number> = { krm: 0.01, tsk: 0.05, msk: 0.15 };
export const isSpoon = (unit: string): boolean => unit in SPOONS;
export const fromSpoons = (amount: number, unit: string): { amount: number; unit: string } => (isSpoon(unit) ? { amount: amount * SPOONS[unit]!, unit: "dl" } : { amount, unit });
/** Less than half a dl: bought all the same, but nobody looks at how much. */
export const isLittle = (amount: number, unit: string): boolean => unit === "dl" && amount < 0.495;
/** So little volume in spoons again, for reading. */
export const inSpoons = (dl: number): { amount: number; unit: string } => (dl >= 0.145 ? { amount: dl / 0.15, unit: "msk" } : dl >= 0.024 ? { amount: dl / 0.05, unit: "tsk" } : { amount: dl / 0.01, unit: "krm" });

/** How it is sold, and how much of each measure is in one. The sizes are the usual ones in a Swedish shop. */
interface Pack { is: RegExp; unit: string; has: Record<string, number> }
const ONE = { paket: 1, burk: 1, påse: 1, förp: 1 };
const dry = (is: RegExp, unit: string, g: number, dl?: number, port?: number): Pack => ({ is, unit, has: { ...ONE, g, ...(dl && { dl }), ...(port && { port }) } });
const PACKS: Pack[] = [
  dry(/^socker$/, "paket", 1000, 11), dry(/^(?:florsocker|farinsocker)$/, "paket", 500, 8), dry(/^vetemjöl(?: special)?$/, "paket", 2000, 33),
  dry(/^(?:(?:jasmin|basmati|arborio|risotto|avorio|långkornigt |rundkornigt )?ris)$/, "paket", 1000, 12, 13), dry(/^svart ris$/, "paket", 500, 6, 7),
  dry(/^(?:bulgur|couscous|matvete|quinoa|(?:röda |gröna |svarta |torkade )?linser)$/, "paket", 500, 6, 6),
  dry(/^(?:torkad )?(?:pasta|spaghett?i|penne|fusilli|rigatoni|tagliatelle|linguine|farfalle|makaroner|lasagneplattor)$/, "paket", 500, undefined, 5), dry(/^(?:ägg|ris|glas|udon)?nudlar$/, "paket", 250, undefined, 4),
  dry(/^(?:krossade|finkrossade|hela|konserverade) tomater/, "burk", 400, 4), dry(/^passerade tomater/, "paket", 500, 5), dry(/^kokosmjölk$/, "burk", 400, 4),
  dry(/^(?:kikärtor|kidneybönor|(?:svarta|vita|stora vita) bönor)$/, "burk", 400), dry(/^majs$/, "burk", 150), dry(/^tacokrydda$/, "påse", 28),
  { is: /^(?:persilja|koriander|basilika|dill|mynta|timjan|rosmarin|gräslök|oregano|salvia|dragon)$/, unit: "kruka", has: { kruka: 1, knippe: 1, påse: 1, ask: 1, "": 1, g: 50, dl: 2 } },
  { is: /^salladslök$/, unit: "knippe", has: { knippe: 1, påse: 1, paket: 1, "": 6 } },
  { is: /^(?:rucola|babyspenat|bladspenat)$/, unit: "påse", has: { påse: 1, paket: 1, g: 65, dl: 10 } }, { is: /^bacon$/, unit: "paket", has: { paket: 1, g: 140 } }, { is: /^(?:vit|röd|spets)kål$/, unit: "", has: { "": 1, g: 1000, dl: 15 } },
  { is: /^vitlök$/, unit: "", has: { "": 1, klyfta: 10 } },
  // Bought by the weight, also when a recipe counts them.
  { is: /^potatis$/, unit: "g", has: { g: 1, "": 0.01 } }, { is: /^morötter$/, unit: "g", has: { g: 1, "": 0.0125, paket: 0.002 } },
  { is: /^smör$/, unit: "g", has: { g: 1, dl: 0.0107 } },
  { is: /^citron$/, unit: "", has: { "": 1, dl: 0.5 } }, { is: /^lime$/, unit: "", has: { "": 1, dl: 0.3 } },
  { is: /^(?:riven |lagrad |lagrad riven )?(?:ost|mozzarella|parmesan|gruyère|cheddar|prästost|västerbottensost|pizzaost)$/, unit: "g", has: { g: 1, dl: 0.025 } },
];

/** How a thing is sold, or none when that isn't known. Dried herbs are not in pots. */
export const packOf = (name: string): Pack | undefined => PACKS.find((p) => p.is.test(name));
/** How much of a packet an amount is; null when it can't be told. */
export function packs(p: Pack, amount: number, unit: string): number | null {
  const has = p.has[unit];
  return has ? amount / has : null;
}
/** Whole ones. A trifle over is no reason to buy one more. */
export const wholePacks = (n: number, unit: string): number => (unit === "g" ? n : Math.max(1, Math.ceil(n - 0.2)));

/** In a jar, a bottle or a bag that lasts, so that dl says nothing in the shop. Wine is bought by how much there is. */
export const isJar = (name: string, unit: string): boolean => unit === "dl" && !/vin$|öl$|juice$|dryck$/.test(name);

const SPICE = /\btorkad(?:e|t)? |krydd(?:a|or|blandning|mix|peppar)(?![a-zåäö])|^oregano$|kummin|^curry$|gurkmeja|^kanel|kardemumma|muskot|nejlika|peppar(?:korn)?$|cayenne|lagerblad|(?:fänkåls|koriander|senaps)frön?$|flakes|garam masala|(?:paprika|chili|lök|vitlöks|ingefärs)pulver|vaniljsocker|bikarbonat|bakpulver|maizena|örtsalt/;
/** A jar in the spice rack: taken to be at home, like a staple, when it is asked for by the spoon. */
export const isSpice = (name: string, unit: string): boolean => (unit === "" || isPinch(unit) || isSpoon(unit)) && SPICE.test(name);

/** What goes with a dish when the recipe gives no amount: for each serving, or once for the dish. About, so that there is enough. */
const ABOUT: { is: RegExp; amount: number; unit: string; once?: boolean }[] = [
  { is: /potatis$/, amount: 250, unit: "g" }, { is: /^(?:pasta|spaghett?i|tagliatelle|penne)$/, amount: 90, unit: "g" },
  { is: /^(?:couscous|bulgur|matvete|quinoa)$/, amount: 0.75, unit: "dl" }, { is: /nudlar$/, amount: 62, unit: "g" },
  { is: /(?:hamburger|korv|pita)bröd$/, amount: 1, unit: "" }, { is: /tortilla(?:bröd|s)?$/, amount: 2, unit: "" }, { is: /bröd$|baguett/, amount: 1, unit: "", once: true }, { is: /chips$/, amount: 1, unit: "påse", once: true },
  { is: /^(?:körsbärs|cocktail)tomater$/, amount: 60, unit: "g" }, { is: /^(?:kvist)?tomat(?:er)?$/, amount: 1, unit: "" }, { is: /^morötter$/, amount: 1, unit: "" }, { is: /^(?:ägg)$/, amount: 1, unit: "" },
  { is: /^(?:avokado|(?:röd |gul |grön )?paprika)$/, amount: 0.5, unit: "" }, { is: /^(?:gurka|rödlök|gul lök|citron|lime)$/, amount: 0.25, unit: "" },
  { is: /^(?:krisp|isbergs|roman|huvud)sallad$/, amount: 0.25, unit: "kruka" }, { is: /^(?:rucola|babyspenat|bladspenat)$/, amount: 15, unit: "g" },
  { is: /^(?:persilja|koriander|basilika|dill|mynta|gräslök)$/, amount: 0.5, unit: "kruka", once: true },
  { is: /^(?:riven )?(?:parmesan|lagrad ost)$/, amount: 15, unit: "g" }, { is: /^(?:(?:lätt )?crème fraiche|gräddfil|matyoghurt|turkisk yoghurt)$/, amount: 0.25, unit: "dl" },
];
export function aboutFor(name: string, servings: number): { amount: number; unit: string } | null {
  const a = ABOUT.find((x) => x.is.test(name));
  return a ? { amount: a.once ? a.amount : a.amount * servings, unit: a.unit } : null;
}
