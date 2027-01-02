import { describe, expect, it } from "vitest";
import { ingredientLine, parseIngredient, parseIngredients, toMetric } from "./amounts";
import type { Meal, Prefs, Recipe, Span } from "./api";
import { byLongestSince, cooked, countTags, filterRecipes, suggest } from "./recipes";
import { courseOf, dishDays, easyDishes, FIRST_DAYS, ideasFor, lunchDays, nextFree, planFor, served, servingsBeside, servingsFor, traded, tradesWith } from "./planning";
import { goodsFor, listName, shoppingList, shopRows, usualUnits } from "./shopping";
import { buyName } from "./packs";
import { FIRST_PREFS, isStaple } from "./staples";
import { parseTag, shownTags, storedTags, tagColour, tagsInTitle, FIRST_TAGS } from "./tags";
import { kindOf, toThaw } from "./keeping";
import { nextStart, plannedWeeks, sentParts, spanFor, takes, waiting, weekNow } from "./trips";
import { addDays, daysBetween, isDay, mondayOf, today, weekNumber } from "./week";

const recipe = (id: number, title: string, lines: string[] = [], over: Partial<Recipe> = {}): Recipe => ({
  id, mine: true, title, minutes: 40, difficulty: null, servings: 4, tags: [], ingredients: lines.map((l) => parseIngredient(l)!), steps: [], source: "", sourceUrl: null, picture: null, excluded: false, unfit: null, favourite: false, remarks: [], createdAt: id, ...over,
});
const meal = (id: number, recipeId: number, date: string, over: Partial<Meal> = {}): Meal => ({ id, recipeId, date, servings: 4, course: null, sent: false, freshSent: false, thawed: false, swapped: [], ...over });

describe("the shopping list", () => {
  const tomato = recipe(1, "Tomatsoppa", ["2 burkar krossade tomater", "2 dl grädde", "500 g potatis", "salt", "5 dl vatten"]);
  const stew = recipe(2, "Gryta", ["1 burk Krossade tomater", "1 burk grädde", "1 kg potatis, skalad", "salt"]);
  const list = (...m: Meal[]) => shoppingList(m, [tomato, stew]).map((g) => `${g.amount} ${g.name}`.trim());

  it("adds up what is written the same way, also over g and kg, and leaves the rest apart", () => {
    expect(list(meal(1, 1, "2026-12-28"), meal(2, 2, "2026-12-29"))).toEqual(["3 burkar krossade tomater", "2 dl grädde", "1½ kg potatis", "salt", "1 burk grädde"]);
  });
  it("follows the servings, and a dish that is there twice", () => {
    expect(list(meal(1, 1, "2026-12-28", { servings: 2 }))).toEqual(["1 burk krossade tomater", "1 dl grädde", "250 g potatis", "salt"]);
    expect(list(meal(1, 1, "2026-12-28"), meal(2, 1, "2026-12-30"))[1]).toBe("4 dl grädde");
  });
  it("says which dishes need a thing, and what most have at home", () => {
    const goods = shoppingList([meal(1, 1, "2026-12-28"), meal(2, 2, "2026-12-29")], [tomato, stew], FIRST_PREFS);
    expect(goods[0]!.dishes).toEqual(["Tomatsoppa", "Gryta"]);
    expect(goods.filter((g) => g.staple).map((g) => g.name)).toEqual(["salt"]);
  });
  it("says what one buys: packets, no spoons, and spices as at home", () => {
    const buy = (...lines: string[]) => shoppingList([meal(1, 1, "2026-12-28")], [recipe(1, "Kaka", lines)]).map((g) => [g.name, g.amount, g.need, g.staple]);
    expect(buy("5 dl socker", "2 msk socker", "12 dl strösocker")).toEqual([["socker", "2 paket", "1,7 l", false]]);
    expect(buy("1200 g pasta", "1 burk krossade tomater", "400 g krossade tomater", "4 dl kokosmjölk")).toEqual([["pasta", "3 paket", "1,2 kg", false], ["krossade tomater", "2 burkar", "1 burk + 400 g", false], ["kokosmjölk", "1 burk", "4 dl", false]]);
    expect(buy("1 tsk torkad oregano", "2 krm spiskummin", "2 lagerblad")).toEqual([["torkad oregano", "", "1 tsk", true], ["spiskummin", "", "2 krm", true], ["lagerblad", "", "2", true]]);
    // Not in every kitchen, so it is bought, but nobody looks for two spoons of it.
    expect(buy("2 msk gochujang", "3 klyftor vitlök", "2 msk röd currypasta")).toEqual([["gochujang", "", "2 msk", false], ["vitlök", "1", "3 klyftor", false], ["röd currypasta", "", "2 msk", false]]);
    // In a size that isn't known, or bought by weight, it stays as it is.
    expect(buy("2 dl grädde", "2 msk grädde", "100 g torkade tomater", "800 g potatis")).toEqual([["grädde", "2,3 dl", "", false], ["torkade tomater", "100 g", "", false], ["potatis", "800 g", "", false]]);
  });
  it("calls things what they are called in a shop", () => {
    const names = (...n: string[]) => n.map(buyName);
    expect(names("riven vitlöksklyfta", "Vitlöksklyftor", "Svenskt Smör från Arla®", "Arla Köket® Smör- & rapsolja", "port penne (eller annan kort pasta)", "Några droppar kinesisk soja")).toEqual(["vitlök", "vitlök", "smör", "smör", "penne", "kinesisk soja"]);
    expect(names("tunt skivade salladslökar", "rostade vita sesamfrön", "hackad färsk rosmarin alt torkad", "torkad rosmarin", "malen eller finstött kryddpeppar", "ev färsk koriander", "finrivet citronskal", "äggulor", "riven mozzarella", "färsk lax")).toEqual(["salladslök", "sesamfrön", "rosmarin", "torkad rosmarin", "kryddpeppar", "koriander", "citron", "ägg", "riven mozzarella", "färsk lax"]);
  });
  it("adds up what recipes measure in different ways", () => {
    const buy = (...lines: string[]) => shoppingList([meal(1, 1, "2026-12-28")], [recipe(1, "Allt", lines)]).map((g) => `${g.name} ${g.amount}`.trim());
    expect(buy("4 port penne", "45 g persilja", "2 msk hackad persilja", "2 salladslökar", "1 knippe salladslök", "½ gul lök", "2 gula lökar", "1 kg potatis", "2 potatis", "3 dl riven mozzarella", "4 dl rött vin", "1½ dl sweet chilisås")).toEqual(["penne 1 paket", "persilja 1 kruka", "salladslök 2 knippen", "gul lök 3", "potatis 1,2 kg", "riven mozzarella 120 g", "rödvin 4 dl", "sweet chilisås"]);
  });
  it("turns American measures into ours", () => {
    const to = (l: string) => ingredientLine(toMetric(parseIngredient(l)!));
    expect(["2 cups flour", "1/4 cup sugar", "1/8 cup oil", "8 oz cheese", "1 lb beef", "2 dl mjölk", "salt"].map(to)).toEqual(["4¾ dl flour", "½ dl sugar", "2 msk oil", "225 g cheese", "450 g beef", "2 dl mjölk", "salt"]);
  });
  it("knows the measure most recipes have a thing in", () => {
    const usual = usualUnits([tomato, tomato, stew]);
    expect([usual.get("grädde"), usual.get("potatis")]).toEqual(["dl", "g"]);
  });
  it("adds up spoons, dl and litres as one volume", () => {
    const buy = (...lines: string[]) => shoppingList([meal(1, 1, "2026-12-28")], [recipe(1, "Allt", lines)]).map((g) => [g.name, g.amount, g.need]);
    expect(buy("1 msk dijonsenap", "2 tsk dijonsenap", "1 tsk majsstärkelse", "½ dl majsstärkelse", "1 msk majsstärkelse")).toEqual([["dijonsenap", "", "1⅔ msk"], ["majsstärkelse", "", "0,7 dl"]]);
    expect(buy("2 dl grädde", "4 msk grädde", "5 cl grädde")).toEqual([["grädde", "3,1 dl", ""]]);
    expect(buy("2 msk crème fraiche", "1 msk citronjuice", "1 citron", "25 g färsk ingefära", "1 msk finriven ingefära")).toEqual([["crème fraiche", "", "2 msk"], ["citron", "2", "1 msk + 1"], ["ingefära", "25 g", "25 g + 1 msk"]]);
    expect(buy("250 g morot", "3 morötter", "1 paket morötter")).toEqual([["morötter", "990 g", "250 g + 3 + 1 paket"]]);
  });
});

describe("shopping when something else goes as well", () => {
  const list = (id: number, title: string, lines: string[]) => recipe(id, title, [], { ingredients: parseIngredients(lines) });
  const pudding = list(1, "Pannacotta", ["4 gelatinblad", "eller 3 msk gelésocker: koka", "2 dl grädde", "eller 2 dl fryst havregrädde"]), mousse = list(2, "Mousse", ["2 gelatinblad"]);
  const parts = (...m: Meal[]) => m.map((x) => ({ meal: x, keeps: true, fresh: true }));
  const swapped = (name: string, home: boolean) => ({ swapped: [{ name, home }] });
  const prefs = { ...FIRST_PREFS, staples: [] };
  const goods = (...m: Meal[]) => goodsFor(parts(...m), [pudding, mousse], prefs).map((g) => `${g.amount} ${g.name}`.trim());
  const rows = (...m: Meal[]) => shopRows(parts(...m), [pudding, mousse], prefs).filter((r) => r.good.name !== "grädde").map((r) => [r.good.name, r.good.amount, r.gone, r.offers.map((o) => o.what), r.taken.map((o) => o.what)]);
  it("buys what the recipe says, or the other thing, or neither when that is at home", () => {
    expect(goods(meal(1, 1, "2026-12-28"))).toEqual(["4 gelatinblad", "2 dl grädde"]);
    expect(goods(meal(1, 1, "2026-12-28", swapped("gelatinblad", false)))).toEqual(["gelésocker", "2 dl grädde"]);
    expect(goods(meal(1, 1, "2026-12-28", swapped("gelatinblad", true)))).toEqual(["2 dl grädde"]);
  });
  it("leaves the part of other dishes, and other days, on the list", () => {
    expect(goods(meal(1, 1, "2026-12-28", swapped("gelatinblad", true)), meal(2, 2, "2026-12-29"), meal(3, 1, "2026-12-30", { servings: 2 }))).toContain("4 gelatinblad");
    expect(rows(meal(1, 1, "2026-12-28", swapped("gelatinblad", true)), meal(2, 2, "2026-12-29"))).toEqual([["gelatinblad", "2", false, [], ["3 msk gelésocker"]]]);
  });
  it("offers it for as many as the meals are for, and keeps the place of what is not bought", () => {
    expect(rows(meal(1, 1, "2026-12-28"), meal(3, 1, "2026-12-30", { servings: 8 }))).toEqual([["gelatinblad", "12", false, ["9 msk gelésocker"], []]]);
    expect(rows(meal(1, 1, "2026-12-28", swapped("gelatinblad", true)))).toEqual([["gelatinblad", "4", true, [], ["3 msk gelésocker"]]]);
    expect(rows(meal(1, 1, "2026-12-28", swapped("gelatinblad", false)))).toEqual([["gelésocker", "", false, [], []]]);
  });
  it("offers nothing for what is on a list already, and goes by how each thing keeps", () => {
    const at = (keeps: boolean, fresh: boolean, over = {}) => shopRows([{ meal: meal(1, 1, "2026-12-28", over), keeps, fresh }], [pudding], prefs).map((r) => [r.good.name, r.offers.length]);
    expect([at(false, true), at(true, false)]).toEqual([[["grädde", 1]], [["gelatinblad", 1]]]);
    expect(at(true, false, swapped("grädde", false))).toEqual([["gelatinblad", 1], ["fryst havregrädde", 0]]);
  });
  it("ignores a swap the recipe no longer has, and thaws what is really used", () => {
    expect(goods(meal(2, 2, "2026-12-28", swapped("gelatinblad", true)))).toEqual(["2 gelatinblad"]);
    const stew = list(3, "Gryta", ["500 g fryst kyckling", "eller 300 g tofu"]);
    expect([toThaw({ servings: 4, swapped: [] }, stew, prefs.frozen), toThaw({ servings: 4, ...swapped("fryst kyckling", false) }, stew, prefs.frozen)]).toEqual([["500 g fryst kyckling"], []]);
  });
});

describe("finding something to eat", () => {
  const a = recipe(1, "Kålpudding", ["1 vitkål"], { tags: ["helg"] }), b = recipe(2, "Misosoppa", [], { minutes: 20, tags: ["soppa"] }), c = recipe(3, "Tacos", [], { tags: ["soppa"] });
  it("puts what was longest ago first, and never cooked before that", () => {
    const meals = [meal(1, 3, "2026-11-01"), meal(2, 1, "2026-03-14"), meal(3, 1, "2026-01-01"), meal(4, 2, "2027-01-01")];
    expect(byLongestSince([a, b, c], meals, "2026-12-26").map((r) => r.title)).toEqual(["Misosoppa", "Kålpudding", "Tacos"]);
    expect(cooked(meals, "2026-12-26").get(1)).toEqual({ last: "2026-03-14", times: 2 });
    expect(cooked(meals, "2026-12-26").has(2)).toBe(false);
  });
  it("finds mince by färs, without all that is färsk", () => {
    const beef = recipe(1, "Biffar", ["500 g nötfärs"]), lamb = recipe(2, "Lammfärsbiffar"), basil = recipe(3, "Pesto", ["1 kruka färsk basilika"]), both = recipe(4, "Lasagne", ["1 kruka färsk basilika", "500 g blandfärs"]), all = [beef, lamb, basil, both];
    expect(filterRecipes(all, "färs", [])).toEqual([beef, lamb, both]);
    expect(filterRecipes(all, "Köttfärs", [])).toEqual([beef, both]);
    expect(filterRecipes(all, "färsk", [])).toEqual([basil, both]);
  });
  it("needs every tag and every word", () => {
    expect(filterRecipes([a, b, c], "", ["soppa", "snabb"])).toEqual([b]);
    expect(filterRecipes([a, b, c], "vitkål PUDDING", [])).toEqual([a]);
    expect(countTags([a, b, c], ["fisk"])).toEqual([{ tag: "fisk", count: 0 }, { tag: "helg", count: 1 }, { tag: "snabb", count: 1 }, { tag: "soppa", count: 2 }]);
  });
  describe("choosing by chance", () => {
    const d = recipe(4, "Lax"), e = recipe(5, "Blodpudding", [], { excluded: true });
    const saturday = "2027-01-02", tuesday = "2026-12-29";
    /** Every dish in the order they would be offered. */
    const order = (from: Recipe[], meals: Meal[], day: string, any = false) => { const out: number[] = []; for (let r; (r = suggest(from, meals, "2026-12-26", day, out, any)); ) out.push(r.id); return out; };
    it("takes what has rested first, and never what is planned or left out", () => {
      // Tacos was 14 days ago to the day: still resting, like the pudding.
      const meals = [meal(1, 1, "2026-12-20"), meal(2, 2, "2026-12-29"), meal(3, 3, "2026-12-12")];
      for (let i = 0; i < 20; i++) { const got = order([a, b, c, d, e], meals, saturday); expect([got[0], got.slice(1).sort()]).toEqual([4, [1, 3]]); }
    });
    it("takes quick and everyday dishes first from Monday to Thursday, and no helg", () => {
      const f = recipe(6, "Gryta", [], { tags: ["vardag"] });
      for (let i = 0; i < 20; i++) { const got = order([a, b, c, d, f], [], tuesday); expect([got.slice(0, 2).sort(), got.slice(2).sort()]).toEqual([[2, 6], [3, 4]]); }
      const treat = order([a, b, c, d, f], [], saturday);
      expect([treat[0], treat.slice(1).sort()]).toEqual([1, [2, 3, 4, 6]]);
      expect(order([a, b], [], "2027-01-01")[0]).toBe(1);
      expect(order([a], [], tuesday)).toEqual([]);
      expect(order([a], [], tuesday, true)).toEqual([1]);
      // Rested before quick: something else rather than the same soup again.
      expect(order([b, d], [meal(1, 2, "2026-12-22")], tuesday)).toEqual([4, 2]);
    });
  });
});

it("finds tags in a title, inside words too", () => {
  expect(["Krämig tomatpasta med citron", "Fisksoppa", "Snabb KYCKLING", "Scones"].map((x) => tagsInTitle(x))).toEqual([["pasta"], ["soppa", "fisk"], ["kyckling"], []]);
  expect(tagsInTitle("Barn vänlig gryta", ["barn-vänlig", "gryta", "gr"])).toEqual(["barn-vänlig", "gryta"]);
});

it("reads tags, and gives snabb by the time alone", () => {
  expect(["#Storkok ", "barn vänlig", "", "a,b", "x".repeat(31)].map(parseTag)).toEqual(["storkok", "barn-vänlig", null, null, null]);
  expect(shownTags({ tags: ["soppa"], minutes: 30 })).toEqual(["snabb", "soppa"]);
  expect(shownTags({ tags: ["snabb"], minutes: null })).toEqual(["snabb"]);
  expect(storedTags(["snabb", "soppa", "soppa"], 45)).toEqual(["soppa"]);
  expect(new Set(FIRST_TAGS.map(tagColour)).size).toBe(FIRST_TAGS.length);
  expect(tagColour("barnvänlig")).toBe(tagColour("barnvänlig"));
});

it("counts weeks", () => {
  expect([weekNumber("2026-12-28"), weekNumber("2027-01-03"), weekNumber("2027-01-04"), weekNumber("2026-01-01"), weekNumber("2024-12-30")]).toEqual([53, 53, 1, 1, 1]);
  expect([mondayOf("2027-01-03"), mondayOf("2026-12-28"), addDays("2026-12-31", 1)]).toEqual(["2026-12-28", "2026-12-28", "2027-01-01"]);
  expect([isDay("2026-02-30"), isDay("2026-02-28"), isDay(5)]).toEqual([false, true, false]);
  expect(today(new Date("2026-12-26T23:30:00Z"), "Europe/Stockholm")).toBe("2026-12-27");
});

describe("weeks and shopping", () => {
  const START = "2027-01-04", TWO: Span = { from: START, to: "2027-01-17" }, before = "2027-01-01", prefs = { people: 2, lunches: true };
  const taco = recipe(1, "Tacogryta", ["500 g nötfärs", "2 dl crème fraiche", "1 burk krossade tomater", "1 tsk salt", "2 msk smör"]), wok = recipe(2, "Wok", ["400 g ryggbiff", "1 broccoli"]);
  const all = [taco, wok];
  const goods = (meals: Meal[], span: Span = TWO, today = before, own: Partial<Prefs> = {}) => goodsFor(takes(meals, span, today), all, { ...FIRST_PREFS, ...own }).filter((g) => !g.staple).map((g) => `${g.shelf}: ${g.amount} ${g.name}`);

  const frozen = { ...FIRST_PREFS.frozen, mince: true };
  const kinds = (names: string[]) => names.map((n) => kindOf(n, frozen));
  it("tells what keeps by its name", () => {
    expect(kinds(["kycklingbuljong", "krossade tomater", "färskpressad juice", "torkad timjan", "fiskbuljongtärning", "kokosmjölk", "linguine", "ostronsås", "chiliflakes", "jordnötssmör"])).toEqual(Array(10).fill("dry"));
    expect(kinds(["vispgrädde", "gul lök", "naturell färskost", "färsk gnocchi", "babyspenat", "körsbärstomater", "röd chili", "sockerärtor", "pizzakit med tomatsås"])).toEqual(Array(9).fill("fresh"));
    expect(kinds(["fryst spenat", "frysta skalade räkor", "pitabröd fryst"])).toEqual(Array(3).fill("frozen"));
  });
  it("goes by the word in the recipe, and by what the household is used to when there is none", () => {
    expect(kinds(["kycklingfilé", "nötfärs", "kycklingfärs", "laxfilé", "högrev", "bacon"])).toEqual(["frozen", "frozen", "frozen", "frozen", "fresh", "fresh"]);
    expect(kinds(["färsk kycklingfilé", "kycklingfilé (färsk)", "färska salsicciakorvar", "fryst högrev", "högrev, fryst", "hel färdiggrillad kyckling", "stekt och skivad kycklingfilé"])).toEqual(["fresh", "fresh", "fresh", "frozen", "frozen", "fresh", "fresh"]);
    expect(["kycklingfilé", "nötfärs"].map((n) => kindOf(n, { ...frozen, chicken: false, mince: false }))).toEqual(["fresh", "fresh"]);
  });
  it("buys what keeps for all of the days, and what is fresh for the nearest week", () => {
    const m = [meal(1, 2, START), meal(2, 1, "2027-01-12")];
    expect(goods(m, TWO, before, { frozen })).toEqual(["fresh: 400 g ryggbiff", "fresh: 1 broccoli", "freezer: 500 g nötfärs", "dry: 1 burk krossade tomater"]);
    expect(waiting(m, TWO, before).map((w) => w.meal.id)).toEqual([2]);
    // The next time, what keeps is there already.
    expect(goods([{ ...m[1]!, sent: true }], { from: "2027-01-10", to: "2027-01-16" }, "2027-01-10", { frozen })).toEqual(["fresh: 2 dl crème fraiche"]);
    expect([waiting(m, { ...TWO, allFresh: true }, before), goods(m, { ...TWO, allFresh: true }, before, { frozen })].map((x) => x.length)).toEqual([0, 5]);
    // Bought chilled, the meat waits too.
    expect(goods([m[1]!])).toEqual(["dry: 1 burk krossade tomater"]);
  });
  it("buys from a Sunday what the week that comes needs, the Sunday too", () => {
    const m = ["2027-01-09", "2027-01-10", "2027-01-16", "2027-01-17"].map((d, i) => meal(i, 2, d));
    expect(takes(m, spanFor(m, "2027-01-10", 1), "2027-01-10").map((x) => x.meal.date)).toEqual(["2027-01-10", "2027-01-16"]);
  });
  it.each([1, 2, 3, 4])("buys everything exactly once when one shops for %i weeks, then a week at a time", (weeks) => {
    let m = Array.from({ length: weeks * 7 }, (_, i) => meal(i, 1, addDays(START, i)));
    const keeps: number[] = [], fresh: number[] = [];
    for (let w = 0; w < weeks; w++) {
      const day = addDays(START, w * 7), got = takes(m, { from: day, to: addDays(day, weeks * 7 - 1) }, day);
      for (const x of got) { if (x.keeps) keeps.push(x.meal.id); if (x.fresh) { fresh.push(x.meal.id); expect(daysBetween(day, x.meal.date)).toBeLessThan(7); } }
      m = m.map((x) => { const t = got.find((g) => g.meal.id === x.id); return { ...x, sent: x.sent || !!t?.keeps, freshSent: x.freshSent || !!t?.fresh }; });
    }
    expect([keeps, fresh]).toEqual([m.map((x) => x.id), m.map((x) => x.id)]);
  });
  it("starts from today, or from the first dish when that is far off", () => {
    expect(spanFor([], before, 1)).toEqual({ from: before, to: "2027-01-07" });
    expect(spanFor([meal(1, 1, START)], before, 2)).toEqual({ from: before, to: "2027-01-14" });
    expect(spanFor([meal(1, 1, "2027-01-02", { sent: true, freshSent: true }), meal(2, 1, "2027-01-18")], before, 1)).toEqual({ from: "2027-01-18", to: "2027-01-24" });
    expect(goods([meal(1, 2, START)], TWO, "2027-01-05")).toEqual([]);
  });
  it("adds up what is frozen, with a bag for each dish, and says so on a list that leaves the app", () => {
    const g = goodsFor(takes([meal(1, 1, "2027-01-04"), meal(3, 1, "2027-01-13", { servings: 6 })], TWO, before), all, { staples: [], frozen });
    const mince = g.find((x) => x.name === "nötfärs")!;
    expect([mince.shelf, mince.amount, mince.bags, listName(mince)]).toEqual(["freezer", "1¼ kg", ["500 g", "750 g"], "nötfärs (fryst)"]);
    expect(listName({ ...mince, name: "fryst spenat" })).toBe("fryst spenat");
  });
  it("puts a staple that is out on the list, once, and takes the others to be at home", () => {
    const staples = FIRST_PREFS.staples.map((s) => ({ ...s, out: ["smör", "ägg"].includes(s.name) }));
    const got = goods([meal(1, 1, "2027-01-04")], TWO, before, { staples });
    expect(got.filter((x) => /smör|ägg|salt/.test(x))).toEqual(["dry: 28 g smör", "dry:  ägg"]);
    expect([isStaple("smör eller margarin", "smör"), isStaple("smördeg", "smör"), isStaple("Olivolja, till stekning", "olja"), isStaple("hönsbuljongtärning", "buljong"), isStaple("rismjöl", "ris"), isStaple("Svenskt Smör från Arla®", "smör")]).toEqual([true, false, true, true, false, true]);
  });
  it("can put back what is on a list", () => {
    const m = [meal(1, 2, START, { sent: true, freshSent: true }), meal(2, 1, "2027-01-12", { sent: true }), meal(3, 1, "2027-01-13"), meal(4, 1, "2027-01-18", { sent: true })];
    expect(sentParts(m, TWO, before).map((p) => [p.meal.id, p.keeps, p.fresh])).toEqual([[1, true, true], [2, true, false]]);
  });
  it("says what to take out: frozen meat and fish, and other things when the recipe wants them thawed", () => {
    const out = (lines: string[], steps: string[] = [], servings = 4) => toThaw({ servings, swapped: [] }, { ...recipe(9, "X", lines), steps }, frozen);
    expect(out(["500 g nötfärs", "300 g färsk lax", "2 dl grädde"], [], 2)).toEqual(["250 g nötfärs"]);
    expect(out(["500 g fryst spenat"], ["Tillsätt den tinade spenaten."])).toEqual(["500 g fryst spenat"]);
    expect(out(["500 g fryst spenat", "400 g frysta skalade räkor"], ["Lägg räkorna i soppan och låt de tina."])).toEqual([]);
    expect(out(["2 dl frysta tinade sojabönor"])).toEqual(["2 dl frysta tinade sojabönor"]);
    expect(toThaw({ swapped: [], servings: 4 }, taco, { ...frozen, mince: false })).toEqual([]);
  });
  it("finds the next week to plan, and the one to show", () => {
    expect([nextStart([], "2026-12-26"), nextStart([], "2026-12-28"), nextStart([START], "2027-01-04"), nextStart(["2026-12-28", START, "2027-01-18"], "2026-12-26")]).toEqual(["2026-12-28", "2026-12-28", "2027-01-11", "2027-01-11"]);
    expect([weekNow([], [], before), weekNow([START], [], before), weekNow([START], [meal(1, 1, "2027-01-02")], before), weekNow([START], [], "2027-01-06")]).toEqual(["2026-12-28", START, "2026-12-28", START]);
  });

  it("takes a planned week that was emptied as one to plan", () => {
    const emptied = { periods: ["2026-12-28", START], meals: [meal(1, 1, "2026-12-31"), meal(2, 1, "2027-01-11")], notes: [] };
    expect(plannedWeeks(emptied)).toEqual(["2026-12-28"]);
    expect(nextStart(plannedWeeks(emptied), "2026-12-30")).toBe(START);
    expect(plannedWeeks({ ...emptied, notes: [{ date: "2027-01-10", kind: "out" }] })).toEqual(["2026-12-28", START]);
  });
  it("gives a dish to the days that are chosen", () => {
    expect(dishDays(START, [6, 0, 4])).toEqual(["2027-01-04", "2027-01-08", "2027-01-10"]);
    expect(dishDays(START, [])).toEqual([]);
  });
  it.each([[3, [1, 3, 6]], [4, FIRST_DAYS], [5, [0, 1, 2, 3, 6]]])("has lunch for every working day from the first Sunday with %i dishes a week", (n, on) => {
    const days = [0, 7, 14].flatMap((w) => dishDays(addDays(START, w), on)), meals = days.map((d, i) => meal(i, 1, d, { servings: servingsFor(d, prefs, days) }));
    expect(meals.filter((m) => m.date === "2027-01-10")[0]!.servings).toBe(4 + 2 * (5 - n));
    const lunches = meals.flatMap((m) => lunchDays(m, meals, prefs)).filter((d) => d >= "2027-01-11" && d < "2027-01-25").sort();
    expect(lunches).toEqual([11, 12, 13, 14, 15, 18, 19, 20, 21, 22].map((d) => `2027-01-${d}`));
    // The last Sunday, with nothing planned after it, is as large as the others.
    expect(meals.at(-1)!.servings).toBe(4 + 2 * (5 - n));
  });
  it("suggests for Friday and Saturday too, what is for the weekend first", () => {
    const monday = "2027-01-11", friday = "2027-01-15";
    const recipes = Array.from({ length: 12 }, (_, n) => recipe(n + 1, `Rätt ${n}`, [], { tags: n < 3 ? ["helg"] : [] }));
    const plan = planFor(recipes, [], "2027-01-04", dishDays(monday, [0, 1, 2, 3, 4, 5, 6]), monday, []);
    expect(new Set(Object.values(plan)).size).toBe(7);
    expect([plan[friday]!, plan["2027-01-16"]!].every((id) => id <= 3)).toBe(true);
  });
  it("cooks for two at the weekend, and without lunches always", () => {
    expect([servingsFor("2027-01-08", prefs, []), servingsFor("2027-01-10", { people: 3, lunches: false }, []), servingsFor("2027-01-10", prefs, [])]).toEqual([2, 3, 4]);
  });
  it("suggests storkok on Sundays, never a nödrätt, and what keeps for the second week", () => {
    const stew = recipe(3, "Gryta", [], { tags: ["storkok"] }), toast = recipe(4, "Toast", [], { tags: ["nödrätt"], minutes: 10 }), fish = recipe(5, "Fisk", [], { tags: ["färskt", "vardag"] }), pie = recipe(6, "Paj"), roast = recipe(7, "Stek", [], { tags: ["helg"] });
    const from = [toast, fish, pie, roast, stew];
    for (let i = 0; i < 20; i++) {
      expect(ideasFor(from, [], before, { day: "2027-01-10", late: false }, [])[0]).toBe(stew);
      expect(ideasFor(from, [], before, { day: "2027-01-12", late: true }, []).map((r) => r.id).slice(-1)).toEqual([5]);
      expect(ideasFor(from, [], before, { day: "2027-01-05", late: false }, [])[0]).toBe(fish);
      expect(ideasFor(from, [], before, { day: "2027-01-05", late: false }, []).map((r) => r.id)).not.toContain(7);
      expect(ideasFor(from, [], before, { day: "2027-01-08", late: false }, [])[0]).toBe(roast);
    }
  });
  it("has nothing advanced on a weekday when there is something else", () => {
    const hard = recipe(3, "Svår", [], { difficulty: "hard" }), other = recipe(4, "Annan"), easy = recipe(5, "Enkel", [], { difficulty: "easy" });
    for (let i = 0; i < 20; i++) expect(ideasFor([hard, other, easy], [], before, { day: "2027-01-05", late: false }, []).map((r) => r.id)).toEqual([5, 4, 3]);
    expect(filterRecipes([hard, other, easy], "", [], "hard")).toEqual([hard]);
  });
  it("gives a theme's kitchen half of its week, and no dish twice", () => {
    const many = Array.from({ length: 14 }, (_, i) => recipe(10 + i, `Rätt ${i}`, [], { tags: i < 6 ? ["grekiskt"] : [] }));
    const days = [...dishDays(START, FIRST_DAYS), ...dishDays("2027-01-11", FIRST_DAYS)];
    for (let i = 0; i < 20; i++) {
      const got = planFor(many, [], before, days, START, [undefined, "grekiskt"]);
      expect(new Set(Object.values(got)).size).toBe(8);
      expect(days.slice(4).filter((d) => got[d]! < 16).length).toBeGreaterThanOrEqual(2);
    }
  });
  it("plans one favourite a week, the one had longest ago, and never one just had", () => {
    const many = Array.from({ length: 20 }, (_, i) => recipe(10 + i, `Rätt ${i}`, [], { difficulty: "easy" }));
    const love = (id: number, over: Partial<Recipe> = {}) => recipe(id, `Favorit ${id}`, [], { favourite: true, difficulty: "medium", ...over });
    const days = [...dishDays(START, FIRST_DAYS), ...dishDays("2027-01-11", FIRST_DAYS)], had = [meal(1, 50, "2026-11-01"), meal(2, 51, "2026-10-01"), meal(3, 52, "2026-12-28")];
    const got = (favourites: Recipe[], meals: Meal[] = had, themes: (string | undefined)[] = []) => {
      const plan = planFor([...many, ...favourites], meals, before, days, START, themes);
      expect(Object.keys(plan)).toHaveLength(8);
      return [0, 4].map((n) => days.slice(n, n + 4).map((d) => plan[d]!).filter((id) => id >= 50));
    };
    for (let i = 0; i < 20; i++) {
      expect(got([love(50), love(51), love(52)])).toEqual([[51], [50]]);
      expect(got([love(50)])).toEqual([[50], []]);
      expect(got([love(52)])).toEqual([[], []]);
      expect(got([love(50, { tags: ["färskt"] }), love(51)])).toEqual([[51], []]);
      // One is there already, and a theme for the whole week goes before it.
      expect(got([love(50), love(51)], [...had, meal(4, 51, "2027-01-08")])).toEqual([[], [50]]);
      expect(got([love(50)], had, ["vego", "vego"])).toEqual([[], []]);
    }
    const stew = love(53, { tags: ["storkok"] });
    expect(planFor([...many, stew], [], before, dishDays(START, FIRST_DAYS), START, [])["2027-01-10"]).toBe(53);
  });
  it("goes through the cookbook: never cooked first, then what was longest ago", () => {
    const all = [recipe(1, "Ny"), recipe(2, "Nyss", [], { difficulty: "easy" }), recipe(3, "Länge sedan", [], { difficulty: "easy" })];
    for (let i = 0; i < 20; i++) expect(ideasFor(all, [meal(1, 2, "2026-12-10"), meal(2, 3, "2026-07-01")], before, { day: "2027-01-05", late: false }, []).map((r) => r.id)).toEqual([3, 1, 2]);
    for (let i = 0; i < 20; i++) expect(ideasFor(all, [meal(1, 2, "2026-12-10"), meal(2, 3, "2026-11-20")], before, { day: "2027-01-05", late: false }, [])[0]!.id).toBe(1);
  });
  it("takes any number of dishes a day, starters first and desserts last, and makes lunch of one", () => {
    const main = recipe(1, "Stek"), second = recipe(2, "Fisk"), pie = recipe(3, "Paj", [], { tags: ["efterrätt"] }), toast = recipe(4, "Skagen", [], { tags: ["förrätt"] }), recipes = [main, second, pie, toast];
    const day = "2027-01-05", meals = [3, 1, 4, 2].map((id, i) => meal(i, id, day)), prefs = { ...FIRST_PREFS, people: 2, lunches: true };
    expect(served(day, [...meals, meal(9, 1, "2027-01-06")], recipes).map((x) => x.recipe.title)).toEqual(["Skagen", "Stek", "Fisk", "Paj"]);
    const n = (r: Recipe, there: Meal[]) => servingsBeside(r, day, { meals: there, recipes, prefs });
    expect([n(main, []), n(toast, []), n(main, [meal(1, 4, day)]), n(second, [meal(1, 1, day)])]).toEqual([4, 2, 4, 2]);
    expect(ideasFor([toast], [], before, { day, late: false }, [])).toEqual([]);
  });
  it("trades two dinners that are alone on their days, and puts anything else beside", () => {
    const recipes = [recipe(1, "Stek"), recipe(2, "Fisk"), recipe(3, "Paj", [], { tags: ["efterrätt"] })], [thu, fri, sat] = ["2027-01-07", "2027-01-08", "2027-01-09"] as const;
    const steak = meal(1, 1, thu, { servings: 4 }), fish = meal(2, 2, fri, { servings: 2 }), pie = meal(3, 3, sat);
    expect(tradesWith(steak, fri, [steak, fish], recipes)?.meal).toBe(fish);
    expect(tradesWith(steak, sat, [steak, fish], recipes)).toBeNull();
    expect(tradesWith(pie, fri, [fish, pie], recipes)).toBeNull();
    expect(tradesWith(steak, fri, [steak, fish, { ...pie, date: thu }], recipes)).toBeNull();
    // For as many as each day is for, unless it is bought already.
    expect(traded(steak, fish).map((m) => [m.id, m.date, m.servings])).toEqual([[1, fri, 2], [2, thu, 4]]);
    expect(traded({ ...steak, sent: true }, fish).map((m) => m.servings)).toEqual([4, 2]);
  });
  it("takes a dish as what it was said to be that day, or else by its category", () => {
    const day = "2027-01-05", recipes = [recipe(1, "Stek"), recipe(2, "Langos"), recipe(3, "Paj", [], { tags: ["efterrätt"] }), recipe(4, "Gröt")];
    const meals = [meal(1, 1, day), meal(2, 2, day, { course: "starter" }), meal(3, 3, day), meal(4, 4, day, { course: "breakfast" })];
    expect(served(day, meals, recipes).map((x) => [x.recipe.title, courseOf(x.meal, x.recipe)])).toEqual([["Gröt", "breakfast"], ["Langos", "starter"], ["Stek", "main"], ["Paj", "dessert"]]);
    // A breakfast doesn't take the lunch boxes from dinner.
    expect(servingsBeside(recipes[0]!, day, { meals: [meals[3]!], recipes, prefs: { ...FIRST_PREFS, people: 2, lunches: true } })).toBe(4);
  });
  it("never has a dessert for dinner, and a nödrätt only when it is everyday food too", () => {
    const pie = recipe(1, "Paj", [], { tags: ["efterrätt", "helg"], difficulty: "easy" }), toast = recipe(2, "Toast", [], { tags: ["nödrätt"] }), scones = recipe(3, "Scones", [], { tags: ["nödrätt", "vardag"] });
    for (const day of ["2027-01-05", "2027-01-08", "2027-01-10"]) expect(ideasFor([pie, toast, scones], [], before, { day, late: false }, [])).toEqual([scones]);
    expect(easyDishes([pie, toast, scones], [], before)).toEqual([toast, scones]);
    expect(suggest([pie], [], before, "2027-01-08")).toBeUndefined();
    expect(suggest([pie], [], before, "2027-01-08", [], true)).toBe(pie);
  });
  it("has nödrätter first for an open evening, and finds where a dish can wait", () => {
    const toast = recipe(4, "Toast", [], { tags: ["nödrätt"] }), scones = recipe(5, "Scones", [], { tags: ["nödrätt"] }), quick = recipe(6, "Snabb", [], { minutes: 20 });
    const plain = recipe(8, "Enkel", [], { difficulty: "easy" });
    expect(easyDishes([quick, plain, toast], [], before).map((r) => r.title)).toEqual(["Toast", "Enkel", "Snabb"]);
    expect(easyDishes([quick, toast, scones, recipe(7, "Lång")], [meal(1, 4, "2026-12-30")], before).map((r) => r.title)).toEqual(["Scones", "Toast", "Snabb"]);
    expect(nextFree([meal(1, 1, "2027-01-02")], [{ date: "2027-01-03", kind: "out" }], before)).toBe("2027-01-04");
  });
});
