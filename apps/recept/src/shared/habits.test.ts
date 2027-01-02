import { describe, expect, it } from "vitest";
import { parseIngredient } from "./amounts";
import type { Meal, Recipe, Shopping } from "./api";
import { unfitFor } from "./diet";
import { kindOf } from "./keeping";
import { buyName } from "./packs";
import { chanceOf, ideasFor, planFor, putOff } from "./planning";
import { suggest } from "./recipes";
import { goodsFor, listName } from "./shopping";
import { FIRST_PREFS } from "./staples";
import { nextShop, planSpan, spanFor, takes, toPlanFor } from "./trips";

const recipe = (id: number, title: string, lines: string[] = [], over: Partial<Recipe> = {}): Recipe => ({
  id, mine: true, title, minutes: 30, difficulty: null, servings: 4, tags: [], ingredients: lines.map((l) => parseIngredient(l)!), steps: [], source: "", sourceUrl: null, picture: null, excluded: false, unfit: null, favourite: false, remarks: [], createdAt: id, ...over,
});
const meal = (id: number, recipeId: number, date: string, over: Partial<Meal> = {}): Meal => ({ id, recipeId, date, servings: 4, course: null, sent: false, freshSent: false, thawed: false, swapped: [], ...over });
const list = (recipes: Recipe[], meals: Meal[], lactoseFree = false) => goodsFor(meals.map((m) => ({ meal: m, keeps: true, fresh: true })), recipes, { ...FIRST_PREFS, staples: [], lactoseFree });

describe("the names on the list", () => {
  it("never says only how a thing is", () => {
    expect(["färsk eller fryst dill", "fryst eller färsk spenat", "rökt eller kokt skinka", "röd eller svart kaviar", "potatis eller ris"].map(buyName)).toEqual(["dill", "fryst spenat", "rökt skinka", "röd kaviar", "potatis"]);
    expect([kindOf("färsk eller fryst dill", FIRST_PREFS.frozen), kindOf("fryst eller färsk spenat", FIRST_PREFS.frozen)]).toEqual(["fresh", "frozen"]);
    expect(list([recipe(1, "Laxpasta", ["20 g färsk eller fryst dill"])], [meal(1, 1, "2027-01-04")])).toMatchObject([{ name: "dill", amount: "1 kruka", shelf: "fresh" }]);
  });
});

describe("what goes with a dish without an amount", () => {
  it("is bought for as many as eat, and says that it is about", () => {
    const burger = recipe(1, "Burgare", ["hamburgerbröd", "tomater", "rustikt bröd", "salt", "flingsalt"]);
    expect(list([burger], [meal(1, 1, "2027-01-04", { servings: 2 })]).map((g) => [g.name, g.amount, g.about])).toEqual([["hamburgerbröd", "2", true], ["tomater", "2", true], ["rustikt bröd", "1", true], ["salt", "", false], ["flingsalt", "", false]]);
  });
  it("is added to what another dish needs of it", () => {
    const soup = recipe(1, "Soppa", ["1 kg potatis"]), stew = recipe(2, "Gryta", ["potatis eller ris"]);
    expect(list([soup, stew], [meal(1, 1, "2027-01-04"), meal(2, 2, "2027-01-05")])).toMatchObject([{ name: "potatis", amount: "2 kg", about: true }]);
  });
});

describe("lätt crème fraiche", () => {
  it("keeps its name, is fresh, and has an amount and no lactose like the other", () => {
    const r = recipe(1, "Gryta", ["lätt crème fraiche"]), s = recipe(2, "Soppa", ["2 dl lätt crème fraiche"]);
    expect(list([r, s], [meal(1, 1, "2027-01-04"), meal(2, 2, "2027-01-05")])).toMatchObject([{ name: "lätt crème fraiche", amount: "3 dl", shelf: "fresh", about: true }]);
    expect(list([s], [meal(1, 2, "2027-01-04")], true).map(listName)).toEqual(["laktosfri lätt crème fraiche"]);
  });
});

describe("what a household doesn't eat", () => {
  const has = (diet: string, ...names: string[]) => names.map((n) => unfitFor(recipe(1, "Rätt", [n]), [diet]) !== null);
  it("is found by other names too, and not in what only sounds like it", () => {
    expect(has("fish", "500 g laxfilé", "1 fiskbuljongtärning", "löjrom eller stenbitsrom", "4 sardellfiléer", "200 g tonfisk")).toEqual([true, true, true, true, true]);
    expect(has("fish", "persilja", "romansallad", "majs", "1 msk aromatkrydda", "kålrabbi", "ägg")).toEqual([false, false, false, false, false, false]);
    expect(has("seafood", "200 g skalade räkor", "1 msk hummerfond", "ostronsås", "kräftost")).toEqual([true, true, true, true]);
    expect(has("cheese", "fetaost", "1 dl riven ost", "mozzarella", "ostronsås", "rostbröd")).toEqual([true, true, true, false, false]);
    expect(has("nuts", "jordnötssmör", "cashewnötter", "nötfärs", "riven muskotnöt", "mandelpotatis")).toEqual([true, true, false, false, false]);
    expect(has("egg", "2 ägg", "majonnäs", "vitlök")).toEqual([true, true, false]);
  });
  it("goes by the title and the tags of a recipe without ingredients, and by words of their own", () => {
    expect(unfitFor(recipe(1, "Laxplanka"), ["fish"])).toBe("fish");
    expect(unfitFor(recipe(1, "Gryta", [], { tags: ["fisk"] }), ["fish"])).toBe("fish");
    expect(unfitFor(recipe(1, "Risotto", ["200 g karljohansvamp"]), ["egg", "svamp"])).toBe("svamp");
  });
  it("is never suggested", () => {
    const all = [recipe(1, "Lax", [], { unfit: "fish" }), recipe(2, "Soppa")];
    expect(ideasFor(all, [], "2027-01-02", { day: "2027-01-04", late: false }, []).map((r) => r.id)).toEqual([2]);
    for (let i = 0; i < 20; i++) expect(suggest(all, [], "2027-01-02", "2027-01-04")!.id).toBe(2);
  });
  it("is bought without lactose when they want that, but not what has none", () => {
    const r = recipe(1, "Gryta", ["2 dl vispgrädde", "50 g smör", "4 dl kokosmjölk", "3 msk jordnötssmör"]);
    expect(list([r], [meal(1, 1, "2027-01-04")], true).map(listName)).toEqual(["laktosfri vispgrädde", "laktosfritt smör", "kokosmjölk", "jordnötssmör"]);
    expect(list([r], [meal(1, 1, "2027-01-04")]).map(listName)[0]).toBe("vispgrädde");
  });
});

describe("a weekday", () => {
  it("gets what is known to be done in time before what takes long or doesn't say", () => {
    const quick = recipe(1, "Snabb"), slow = recipe(2, "Långkok", [], { minutes: 120, difficulty: "easy", tags: ["vardag"] }), unsaid = recipe(3, "Utan tid", [], { minutes: null, difficulty: "easy" });
    for (let i = 0; i < 20; i++) expect(ideasFor([slow, unsaid, quick], [], "2027-01-02", { day: "2027-01-04", late: false }, []).map((r) => r.id)).toEqual([1, 3, 2]);
  });
});

describe("an evening that is put off", () => {
  const salmon = recipe(1, "Lax", ["500 g laxfilé"]), pasta = recipe(2, "Pasta", ["400 g pasta"]), beans = recipe(3, "Bönor", ["1 burk bönor"]);
  const moves = (...meals: Meal[]) => putOff({ meals, notes: [], recipes: [salmon, pasta, beans], prefs: FIRST_PREFS }, "2027-01-02").map((x) => [x.recipe.title, x.to]);
  const rest = [meal(3, 3, "2027-01-04"), meal(4, 3, "2027-01-05")];
  it("has what is thawed tomorrow, and tomorrow's dish waits instead", () => {
    expect(moves(meal(1, 1, "2027-01-02"), meal(2, 2, "2027-01-03"), ...rest)).toEqual([["Pasta", "2027-01-06"], ["Lax", "2027-01-03"]]);
  });
  it("waits for the next empty day when it keeps, or when that is tomorrow", () => {
    expect(moves(meal(1, 3, "2027-01-02"), meal(2, 2, "2027-01-03"))).toEqual([["Bönor", "2027-01-04"]]);
    expect(moves(meal(1, 1, "2027-01-02"))).toEqual([["Lax", "2027-01-03"]]);
  });
});

describe("the days they shop", () => {
  const every2: Shopping = { from: "2027-01-09", every: 2 };
  it("come again by themselves, also counted from a day to come", () => {
    expect(["2027-01-02", "2027-01-09", "2027-01-10", "2027-01-24"].map((d) => nextShop(every2, d))).toEqual(["2027-01-09", "2027-01-09", "2027-01-23", "2027-02-06"]);
    expect(nextShop({ from: "2027-01-30", every: 1 }, "2027-01-02")).toBe("2027-01-02");
  });
  it("are to be planned for two days before, unless that is done", () => {
    expect(["2027-01-06", "2027-01-07", "2027-01-08", "2027-01-09"].map((d) => toPlanFor(every2, [], [], d))).toEqual([null, "2027-01-09", null, null]);
    const planned = ["2027-01-10", "2027-01-11", "2027-01-17", "2027-01-18"].map((d, i) => meal(i, 1, d));
    expect(toPlanFor(every2, planned, [], "2027-01-07")).toBeNull();
    expect(toPlanFor(every2, planned.slice(0, 2), [], "2027-01-07")).toBe("2027-01-09");
    expect(toPlanFor(null, [], [], "2027-01-07")).toBeNull();
  });
});

describe("the days a menu is suggested for", () => {
  const span = (shopping: Shopping | null, today: string, dates: string[] = [], week?: string) => planSpan({ periods: [], notes: [], meals: dates.map((d, i) => meal(i, 1, d)), prefs: { shopping, weeks: 2 } }, today, week);
  const every1: Shopping = { from: "2027-01-09", every: 1 };
  it("go from the day after a shop to the next one, and on when those are planned", () => {
    expect(span(every1, "2027-01-07")).toEqual({ from: "2027-01-10", days: 7, shop: "2027-01-09" });
    expect(span(every1, "2027-01-09")).toMatchObject({ from: "2027-01-10" });
    expect(span(every1, "2027-01-07", ["2027-01-10", "2027-01-16"])).toMatchObject({ from: "2027-01-17", shop: "2027-01-16" });
    // A full first week doesn't hide an empty second.
    expect(span({ from: "2027-01-09", every: 2 }, "2027-01-07", ["2027-01-10", "2027-01-11", "2027-01-12", "2027-01-13", "2027-01-14"])).toMatchObject({ from: "2027-01-10" });
    expect(span({ from: "2027-01-09", every: 2 }, "2027-01-07")).toEqual({ from: "2027-01-10", days: 14, shop: "2027-01-09" });
  });
  it("are whole weeks without a day for it, and the one week that was asked for", () => {
    expect(span(null, "2027-01-07")).toEqual({ from: "2027-01-11", days: 14, shop: null });
    expect(span(every1, "2027-01-07", [], "2027-01-18")).toEqual({ from: "2027-01-18", days: 7, shop: null });
  });
  it("are all shopped for at that shop, the fresh things too", () => {
    const week = ["2027-01-10", "2027-01-16"].map((d, i) => meal(i, 1, d)), bought = (m: Meal[], s: Shopping, today: string) => takes(m, spanFor(m, today, 1, s), today).filter((x) => x.fresh).map((x) => x.meal.date);
    expect(spanFor(week, "2027-01-07", 1, every1)).toEqual({ from: "2027-01-09", to: "2027-01-16", freshTo: "2027-01-16" });
    expect(bought(week, every1, "2027-01-05")).toEqual(["2027-01-10", "2027-01-16"]);
    // What is still to be bought for tomorrow comes along.
    expect(bought([meal(9, 1, "2027-01-08"), ...week], every1, "2027-01-07")).toEqual(["2027-01-08", "2027-01-10", "2027-01-16"]);
    // Of two weeks the second's wait.
    expect(bought([...week, meal(9, 1, "2027-01-20")], { from: "2027-01-09", every: 2 }, "2027-01-09")).toEqual(["2027-01-10", "2027-01-16"]);
  });
  it("get the same dishes on every phone", () => {
    const all = Array.from({ length: 30 }, (_, i) => recipe(i + 1, `Rätt ${i}`)), days = ["2027-01-10", "2027-01-11", "2027-01-12"];
    const plan = (words: string) => planFor(all, [], "2027-01-07", days, "2027-01-10", [undefined], FIRST_PREFS, chanceOf(words));
    expect(plan("1|a")).toEqual(plan("1|a"));
    expect(plan("1|a")).not.toEqual(plan("2|a"));
  });
  it("have one favourite a week also when they start on a Sunday", () => {
    const all = Array.from({ length: 12 }, (_, i) => recipe(i + 1, `Rätt ${i}`, [], { favourite: i < 4 })), days = ["2027-01-11", "2027-01-12"];
    const plan = planFor(all, [meal(1, 1, "2027-01-10")], "2027-01-07", days, "2027-01-10", [undefined], FIRST_PREFS, () => 0.5);
    expect(Object.keys(plan)).toHaveLength(2);
  });
});
