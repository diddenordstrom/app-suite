import { describe, expect, it } from "vitest";
import { parseIngredient } from "./amounts";
import type { Meal, Recipe } from "./api";
import { byLongestSince, cooked, countTags, filterRecipes, isHidden, suggest, suggestDays } from "./recipes";
import { oddUnits, shoppingList, toShop, usualUnits } from "./shopping";
import { parseTag, shownTags, storedTags, tagColour, tagsInTitle, FIRST_TAGS } from "./tags";
import { addDays, isDay, mondayOf, today, weekDays, weekNumber } from "./week";

const recipe = (id: number, title: string, lines: string[] = [], over: Partial<Recipe> = {}): Recipe => ({
  id, title, minutes: 40, servings: 4, tags: [], ingredients: lines.map((l) => parseIngredient(l)!), steps: [], source: "", sourceUrl: null, picture: null, reviews: [], createdAt: id, ...over,
});
const meal = (id: number, recipeId: number, date: string, over: Partial<Meal> = {}): Meal => ({ id, recipeId, date, servings: 4, sent: false, ...over });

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
    const goods = shoppingList([meal(1, 1, "2026-12-28"), meal(2, 2, "2026-12-29")], [tomato, stew]);
    expect(goods[0]!.dishes).toEqual(["Tomatsoppa", "Gryta"]);
    expect(goods.filter((g) => g.staple).map((g) => g.name)).toEqual(["salt"]);
  });
  it("leaves out what is sent and days that have been", () => {
    const m = [meal(1, 1, "2026-12-28"), meal(2, 1, "2026-12-29", { sent: true }), meal(3, 1, "2026-12-30"), meal(4, 1, "2027-01-04")];
    expect(toShop(m, weekDays("2026-12-28"), "2026-12-29").map((x) => x.id)).toEqual([3]);
  });
  it("tells when a thing is written in another measure than usual", () => {
    const usual = usualUnits([tomato, tomato, stew]);
    expect(usual.get("grädde")).toBe("dl");
    expect(oddUnits(["1 burk grädde", "1 kg potatis", "2 msk miso", "salt"].map((l) => parseIngredient(l)!), usual)).toEqual([{ name: "grädde", unit: "burk", usual: "dl" }]);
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
    it("fills a week, with helg at the weekend", () => {
      const week = weekDays("2026-12-28"), many = [a, ...Array.from({ length: 6 }, (_, i) => recipe(10 + i, `Rätt ${i}`))];
      for (let i = 0; i < 30; i++) {
        const got = suggestDays(many, [], "2026-12-26", week);
        expect(new Set(Object.values(got)).size).toBe(7);
        expect(["2027-01-01", saturday, "2027-01-03"]).toContain(week.find((x) => got[x] === 1));
      }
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
