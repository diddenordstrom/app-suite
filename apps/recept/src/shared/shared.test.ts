import { describe, expect, it } from "vitest";
import { ingredientLine, parseIngredient, toMetric } from "./amounts";
import type { Meal, Prefs, Recipe, Trip } from "./api";
import { byLongestSince, cooked, countTags, filterRecipes, isHidden, suggest } from "./recipes";
import { dishDays, easyDishes, ideasFor, lunchDays, nextFree, planFor, servingsFor } from "./planning";
import { goodsFor, listName, shoppingList, usualUnits } from "./shopping";
import { buyName } from "./packs";
import { FIRST_PREFS, isStaple } from "./staples";
import { parseTag, shownTags, storedTags, tagColour, tagsInTitle, FIRST_TAGS } from "./tags";
import { kindOf, toThaw } from "./keeping";
import { nextStart, periodAt, periodDays, periodNow, sentParts, shopDay, takes, tripAt, tripsOf } from "./trips";
import { addDays, daysBetween, isDay, mondayOf, today, weekNumber } from "./week";

const recipe = (id: number, title: string, lines: string[] = [], over: Partial<Recipe> = {}): Recipe => ({
  id, mine: true, title, minutes: 40, difficulty: null, servings: 4, tags: [], ingredients: lines.map((l) => parseIngredient(l)!), steps: [], source: "", sourceUrl: null, picture: null, reviews: [], createdAt: id, ...over,
});
const meal = (id: number, recipeId: number, date: string, over: Partial<Meal> = {}): Meal => ({ id, recipeId, date, servings: 4, sent: false, freshSent: false, thawed: false, ...over });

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

describe("finding something to eat", () => {
  const a = recipe(1, "Kålpudding", ["1 vitkål"], { tags: ["helg"] }), b = recipe(2, "Misosoppa", [], { minutes: 20, tags: ["soppa"] }), c = recipe(3, "Tacos", [], { tags: ["soppa"] });
  it("puts what was longest ago first, and never cooked before that", () => {
    const meals = [meal(1, 3, "2026-11-01"), meal(2, 1, "2026-03-14"), meal(3, 1, "2026-01-01"), meal(4, 2, "2027-01-01")];
    expect(byLongestSince([a, b, c], meals, "2026-12-26").map((r) => r.title)).toEqual(["Misosoppa", "Kålpudding", "Tacos"]);
    expect(cooked(meals, "2026-12-26").get(1)).toEqual({ last: "2026-03-14", times: 2 });
    expect(cooked(meals, "2026-12-26").has(2)).toBe(false);
  });
  it("needs every tag and every word", () => {
    expect(filterRecipes([a, b, c], "", ["soppa", "snabb"])).toEqual([b]);
    expect(filterRecipes([a, b, c], "vitkål PUDDING", [])).toEqual([a]);
    expect(countTags([a, b, c], ["fisk"])).toEqual([{ tag: "fisk", count: 0 }, { tag: "helg", count: 1 }, { tag: "snabb", count: 1 }, { tag: "soppa", count: 2 }]);
  });
  describe("choosing by chance", () => {
    const d = recipe(4, "Lax"), e = recipe(5, "Blodpudding", [], { reviews: [{ userId: 1, verdict: "no", comment: "" }] });
    const saturday = "2027-01-02", tuesday = "2026-12-29";
    /** Every dish in the order they would be offered. */
    const order = (from: Recipe[], meals: Meal[], day: string, any = false) => { const out: number[] = []; for (let r; (r = suggest(from, meals, "2026-12-26", day, out, any)); ) out.push(r.id); return out; };
    it("takes what has rested first, and never what is planned or disliked", () => {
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
  it("hides what someone does not want and nobody else loves", () => {
    const no = { userId: 1, verdict: "no" as const, comment: "" }, again = { userId: 2, verdict: "again" as const, comment: "" };
    expect(isHidden({ ...a, reviews: [no] })).toBe(true);
    expect(isHidden({ ...a, reviews: [no, again] })).toBe(false);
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

describe("two weeks and their shops", () => {
  const START = "2027-01-04", TWO = { start: START, weeks: 2 }, before = "2027-01-01", prefs = { people: 2, lunches: true };
  const taco = recipe(1, "Tacogryta", ["500 g nötfärs", "2 dl crème fraiche", "1 burk krossade tomater", "1 tsk salt", "2 msk smör"]), wok = recipe(2, "Wok", ["400 g ryggbiff", "1 broccoli"]);
  const all = [taco, wok];
  const goods = (meals: Meal[], trip: Trip, today = before, own: Partial<Prefs> = {}, weeks = 2) => goodsFor(takes(meals, { start: START, weeks }, trip, today), all, { ...FIRST_PREFS, ...own }).filter((g) => !g.staple).map((g) => `${g.shelf}: ${g.amount} ${g.name}`);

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
  it("buys the first week whole, and for the second what keeps", () => {
    const m = [meal(1, 2, "2027-01-04"), meal(2, 1, "2027-01-12")];
    expect(goods(m, "first", before, { frozen })).toEqual(["fresh: 400 g ryggbiff", "fresh: 1 broccoli", "freezer: 500 g nötfärs", "dry: 1 burk krossade tomater"]);
    expect(goods(m, "refill", before, { frozen })).toEqual(["fresh: 2 dl crème fraiche"]);
    // Bought chilled, it waits for the refill.
    expect([goods(m, "first").includes("freezer: 500 g nötfärs"), goods(m, "refill")]).toEqual([false, ["fresh: 500 g nötfärs", "fresh: 2 dl crème fraiche"]]);
  });
  it("buys the weekend between fresh on its Saturday, and what keeps for it before", () => {
    const m = [meal(1, 2, "2027-01-09"), meal(2, 1, "2027-01-10")];
    expect(goods(m, "first", before, { frozen })).toEqual(["freezer: 500 g nötfärs", "dry: 1 burk krossade tomater"]);
    expect(goods(m, "refill", before, { frozen })).toEqual(["fresh: 400 g ryggbiff", "fresh: 1 broccoli", "fresh: 2 dl crème fraiche"]);
  });
  it("buys a dish whole at the refill when it was put in after the big shop, and never twice", () => {
    expect(goods([meal(1, 2, "2027-01-12")], "refill", "2027-01-06")).toEqual(["fresh: 400 g ryggbiff", "fresh: 1 broccoli"]);
    expect(goods([meal(1, 2, "2027-01-12", { sent: true })], "refill", "2027-01-06", { frozen: { ...FIRST_PREFS.frozen, meat: true } })).toEqual(["fresh: 1 broccoli"]);
    expect(goods([meal(1, 2, "2027-01-12", { sent: true, freshSent: true })], "refill", "2027-01-06")).toEqual([]);
    expect(goods([meal(1, 2, "2027-01-04")], "first", "2027-01-05")).toEqual([]);
  });
  it("adds up what is frozen, with a bag for each dish, and says so on a list that leaves the app", () => {
    const g = goodsFor(takes([meal(1, 1, "2027-01-04"), meal(3, 1, "2027-01-13", { servings: 6 })], TWO, "first", before), all, { staples: [], frozen });
    const mince = g.find((x) => x.name === "nötfärs")!;
    expect([mince.shelf, mince.amount, mince.bags, listName(mince)]).toEqual(["freezer", "1¼ kg", ["500 g", "750 g"], "nötfärs (fryst)"]);
    expect(listName({ ...mince, name: "fryst spenat" })).toBe("fryst spenat");
  });
  it("puts a staple that is out on the list, once, and takes the others to be at home", () => {
    const staples = FIRST_PREFS.staples.map((s) => ({ ...s, out: ["smör", "ägg"].includes(s.name) }));
    const got = goods([meal(1, 1, "2027-01-04")], "first", before, { staples });
    expect(got.filter((x) => /smör|ägg|salt/.test(x))).toEqual(["dry: 28 g smör", "dry:  ägg"]);
    expect([isStaple("smör eller margarin", "smör"), isStaple("smördeg", "smör"), isStaple("Olivolja, till stekning", "olja"), isStaple("hönsbuljongtärning", "buljong"), isStaple("rismjöl", "ris"), isStaple("Svenskt Smör från Arla®", "smör")]).toEqual([true, false, true, true, false, true]);
  });
  it("can put back what one list has, and not the other's", () => {
    const m = [meal(1, 2, "2027-01-04", { sent: true, freshSent: true }), meal(2, 1, "2027-01-12", { sent: true, freshSent: true })];
    const back = (trip: "first" | "refill", today: string) => sentParts(m, TWO, trip, today).map((p) => [p.meal.id, p.keeps, p.fresh]);
    expect(back("first", before)).toEqual([[1, true, true], [2, true, false]]);
    expect(back("refill", "2027-01-06")).toEqual([[2, false, true]]);
  });
  it("says what to take out: frozen meat and fish, and other things when the recipe wants them thawed", () => {
    const out = (lines: string[], steps: string[] = [], servings = 4) => toThaw({ servings }, { ...recipe(9, "X", lines), steps }, frozen);
    expect(out(["500 g nötfärs", "300 g färsk lax", "2 dl grädde"], [], 2)).toEqual(["250 g nötfärs"]);
    expect(out(["500 g fryst spenat"], ["Tillsätt den tinade spenaten."])).toEqual(["500 g fryst spenat"]);
    expect(out(["500 g fryst spenat", "400 g frysta skalade räkor"], ["Lägg räkorna i soppan och låt de tina."])).toEqual([]);
    expect(out(["2 dl frysta tinade sojabönor"])).toEqual(["2 dl frysta tinade sojabönor"]);
    expect(toThaw({ servings: 4 }, taco, { ...frozen, mince: false })).toEqual([]);
  });
  it("finds the period of a day, and the next to plan", () => {
    expect([periodAt([TWO], "2027-01-17", 2), periodAt([TWO], "2027-01-18", 3), periodAt([], "2026-12-27", 1)]).toEqual([{ ...TWO, planned: true }, { start: "2027-01-18", weeks: 3, planned: false }, { start: "2026-12-21", weeks: 1, planned: false }]);
    const two = (start: string) => ({ start, weeks: 2 });
    // The last: planned from a Sunday, as the first version did.
    expect([nextStart([], "2026-12-26"), nextStart([], "2026-12-28"), nextStart([TWO], "2027-01-05"), nextStart([two("2026-01-05")], "2026-12-26"), nextStart([two("2026-12-27")], "2027-01-02")]).toEqual(["2026-12-28", "2026-12-28", "2027-01-18", "2026-12-28", "2027-01-11"]);
    expect([nextStart([{ start: START, weeks: 1 }], before), nextStart([{ start: START, weeks: 4 }], before)]).toEqual(["2027-01-11", "2027-02-01"]);
  });
  it("keeps what isn't planned apart from what is", () => {
    const next = { start: START, weeks: 3 };
    // The week before a plan ends where the plan starts, so that no dish is on two lists.
    expect(periodAt([next], "2027-01-01", 4)).toEqual({ start: "2026-12-28", weeks: 1, planned: false });
    expect(periodNow([next], [meal(1, 1, START)], before, 4)).toEqual({ ...next, planned: true });
    expect(periodNow([next], [meal(1, 1, "2027-01-02")], before, 4)).toMatchObject({ start: "2026-12-28", weeks: 1 });
    expect(periodNow([], [], before, 4)).toMatchObject({ start: "2026-12-28", weeks: 4 });
  });
  it("buys everything at once for a single week", () => {
    const m = [meal(1, 2, "2027-01-09"), meal(2, 1, "2027-01-05")], one = { start: START, weeks: 1, planned: true };
    expect([tripsOf(one), tripAt(one, "2027-01-08")]).toEqual([["first"], "first"]);
    expect(goods(m, "first", before, { frozen }, 1)).toEqual(["freezer: 500 g nötfärs", "fresh: 2 dl crème fraiche", "dry: 1 burk krossade tomater", "fresh: 400 g ryggbiff", "fresh: 1 broccoli"]);
  });
  it.each([1, 2, 3, 4])("buys everything exactly once in a period of %i weeks, and what is fresh no earlier than the Saturday before", (weeks) => {
    const p = { start: START, weeks, planned: true }, m = periodDays(p).map((d, i) => meal(i, 1, d)), trips = tripsOf(p);
    const got = trips.map((trip) => ({ day: shopDay(p, trip), parts: takes(m, p, trip, before) }));
    expect(got.flatMap((g) => g.parts.filter((x) => x.keeps).map((x) => x.meal.id))).toEqual(m.map((x) => x.id));
    expect(got.flatMap((g) => g.parts.filter((x) => x.fresh).map((x) => x.meal.id))).toEqual(m.map((x) => x.id));
    for (const g of got) for (const x of g.parts) if (x.fresh) expect(daysBetween(g.day, x.meal.date)).toBeLessThanOrEqual(8);
    expect(got[0]!.parts.every((x) => x.keeps)).toBe(true);
  });
  it("shows the shop that is next", () => {
    const four = { start: START, weeks: 4, planned: true };
    expect(["2027-01-01", "2027-01-07", "2027-01-08", "2027-01-14", "2027-01-15", "2027-01-22", "2027-01-31"].map((d) => tripAt(four, d))).toEqual(["first", "first", "refill", "refill", "refill2", "refill3", "refill3"]);
    expect(tripAt({ ...four, planned: false }, before)).toBe("all");
  });

  it("leaves Wednesday open with four dishes, and Monday too with three", () => {
    const days = (n: number, taken: string[] = []) => dishDays(START, n, taken).map((d) => Number(d.slice(8)));
    expect([days(5), days(4), days(3)]).toEqual([[4, 5, 6, 7, 10], [4, 5, 7, 10], [5, 7, 10]]);
    expect(days(3, ["2027-01-06"])).toEqual([6, 7, 10]);
  });
  it.each([3, 4, 5])("has lunch for every working day from the first Sunday with %i dishes a week", (n) => {
    const days = [0, 7, 14].flatMap((w) => dishDays(addDays(START, w), n, [])), meals = days.map((d, i) => meal(i, 1, d, { servings: servingsFor(d, prefs, days) }));
    expect(meals.filter((m) => m.date === "2027-01-10")[0]!.servings).toBe(4 + 2 * (5 - n));
    const lunches = meals.flatMap((m) => lunchDays(m, meals, prefs)).filter((d) => d >= "2027-01-11" && d < "2027-01-25").sort();
    expect(lunches).toEqual([11, 12, 13, 14, 15, 18, 19, 20, 21, 22].map((d) => `2027-01-${d}`));
    // The last Sunday, with nothing planned after it, is as large as the others.
    expect(meals.at(-1)!.servings).toBe(4 + 2 * (5 - n));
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
    const days = [...dishDays(START, 4, []), ...dishDays("2027-01-11", 4, [])];
    for (let i = 0; i < 20; i++) {
      const got = planFor(many, [], before, days, START, [undefined, "grekiskt"]);
      expect(new Set(Object.values(got)).size).toBe(8);
      expect(days.slice(4).filter((d) => got[d]! < 16).length).toBeGreaterThanOrEqual(2);
    }
  });
  it("has nödrätter first for an open evening, and finds where a dish can wait", () => {
    const toast = recipe(4, "Toast", [], { tags: ["nödrätt"] }), scones = recipe(5, "Scones", [], { tags: ["nödrätt"] }), quick = recipe(6, "Snabb", [], { minutes: 20 });
    const plain = recipe(8, "Enkel", [], { difficulty: "easy" });
    expect(easyDishes([quick, plain, toast], [], before).map((r) => r.title)).toEqual(["Toast", "Enkel", "Snabb"]);
    expect(easyDishes([quick, toast, scones, recipe(7, "Lång")], [meal(1, 4, "2026-12-30")], before).map((r) => r.title)).toEqual(["Scones", "Toast", "Snabb"]);
    expect(nextFree([meal(1, 1, "2027-01-02")], [{ date: "2027-01-03", kind: "out" }], before)).toBe("2027-01-04");
    expect(periodDays(TWO).at(-1)).toBe("2027-01-17");
  });
});
