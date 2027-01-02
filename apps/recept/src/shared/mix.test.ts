import { describe, expect, it } from "vitest";
import { parseIngredient } from "./amounts";
import type { Meal, Recipe } from "./api";
import { alike, foodOf, fromOpened, hurry, waste } from "./mix";
import { asMeals, dishDays, FIRST_DAYS, ideasFor, planFor } from "./planning";
import { FIRST_PREFS } from "./staples";
import { addDays } from "./week";

const recipe = (id: number, lines: string[] = [], tags: string[] = []): Recipe => ({
  id, mine: true, title: `Rätt ${id}`, minutes: 20, difficulty: "easy", servings: 4, tags, ingredients: lines.map((l) => parseIngredient(l)!), steps: [], source: "", sourceUrl: null, picture: null, excluded: false, unfit: null, favourite: false, remarks: [], createdAt: id,
});
const meal = (recipeId: number, date: string, servings = 4): Meal => ({ id: recipeId, recipeId, date, servings, course: null, sent: false, freshSent: false, thawed: false, swapped: [] });
const map = (...all: Recipe[]) => new Map(all.map((r) => [r.id, r]));
const MONDAY = "2027-01-04", TUESDAY = "2027-01-05", THURSDAY = "2027-01-07", before = "2027-01-01";
const thrifty = FIRST_PREFS, plain = { ...FIRST_PREFS, lessWaste: false };

describe("variety", () => {
  it("tells what kind of food it is by tags, meat and pasta, and not by how it is", () => {
    expect([...foodOf(recipe(1, ["400 g spaghetti", "500 g kycklingfilé", "2 dl kycklingbuljong", "1 paket bacon"], ["kyckling", "vardag", "billig"]))].sort()).toEqual(["kyckling", "pasta"]);
    expect([...foodOf(recipe(2, ["500 g nötfärs"], ["soppa", "storkok"]))].sort()).toEqual(["mince", "soppa"]);
  });
  it("counts what the week has already, but not another week, nor its theme", () => {
    const a = recipe(1, ["400 g pasta"], ["grekisk"]), b = recipe(2, ["400 g pasta"], ["grekisk"]), all = map(a, b);
    expect([alike(b, TUESDAY, [meal(1, MONDAY)], all), alike(b, TUESDAY, [meal(1, MONDAY)], all, "grekisk"), alike(b, "2027-01-12", [meal(1, MONDAY)], all)]).toEqual([2, 1, 0]);
    // The Sunday before is another week, and yesterday all the same.
    expect(alike(b, "2027-01-11", [meal(1, "2027-01-10")], all)).toBe(2);
  });
  it("never has the same kind twice in a week when there is something else", () => {
    const all = [...Array.from({ length: 12 }, (_, i) => recipe(1 + i, ["400 g pasta"], ["pasta"])), recipe(20, ["500 g nötfärs"]), recipe(21, ["500 g laxfilé"]), recipe(22, ["500 g kycklingfilé"]), recipe(23, [], ["soppa"])];
    for (let i = 0; i < 30; i++) for (const prefs of [thrifty, plain]) {
      const got = Object.values(planFor(all, [], before, dishDays(MONDAY, [0, 1, 2, 3, 6]), MONDAY, [], prefs));
      expect(got.length).toBe(5);
      expect(got.filter((id) => id < 20).length).toBeLessThanOrEqual(1);
    }
  });
  it("goes by what is planned already too, when one dish is changed", () => {
    const pasta = recipe(1, ["400 g pasta"]), more = recipe(2, ["400 g pasta"]), fish = recipe(3, ["500 g laxfilé"]);
    for (let i = 0; i < 20; i++) expect(ideasFor([pasta, more, fish], [meal(1, MONDAY)], before, { day: TUESDAY, late: false }, [], plain).map((r) => r.id)).toEqual([3, 2]);
  });
});

describe("what keeps shortest", () => {
  const frozen = FIRST_PREFS.frozen;
  it("is fresh fish and mince, then other fresh meat; what is frozen can wait", () => {
    expect([["500 g färsk lax"], ["500 g nötfärs"], ["400 g ryggbiff"], ["500 g laxfilé"], ["1 paket bacon"], ["2 dl oxbuljong"]].map((l) => hurry(recipe(1, l), frozen))).toEqual([0, 0, 1, 2, 2, 2]);
    expect(hurry(recipe(1, [], ["färskt"]), frozen)).toBe(0);
  });
  it("is cooked first, every week, and Sunday stays", () => {
    const all = [recipe(1, ["500 g färsk lax"]), recipe(2, ["400 g ryggbiff"]), recipe(3, [], ["soppa"]), recipe(4, [], ["pizza"]), recipe(5, [], ["storkok"])];
    for (let i = 0; i < 30; i++) {
      const got = planFor(all, [], before, dishDays(MONDAY, [0, 1, 2, 3, 6]), MONDAY, [], plain);
      expect([got[MONDAY], got[TUESDAY], got["2027-01-10"]]).toEqual([1, 2, 5]);
    }
  });
});

describe("less waste", () => {
  const three = recipe(1, ["3 dl vispgrädde"]), two = recipe(2, ["2 dl grädde"]), four = recipe(3, ["4 dl vispgrädde"]), all = map(three, two, four);
  it("counts what is left in packets, and lets dishes within four days share one", () => {
    expect(waste([meal(3, MONDAY)], all)).toBeCloseTo(0.4);
    expect(waste([meal(1, MONDAY)], all)).toBe(0);
    expect(waste([meal(3, MONDAY), meal(3, TUESDAY)], all)).toBeCloseTo(0);
    expect(waste([meal(3, MONDAY), meal(3, "2027-01-09")], all)).toBeCloseTo(0.8);
    // For half as many it takes half as much.
    expect(waste([meal(3, MONDAY, 2)], all)).toBeCloseTo(0.2);
    expect(waste([meal(1, MONDAY)], map(recipe(1, ["grädde", "½ kruka persilja", "2 dl mjölk"])))).toBeCloseTo(0.5);
  });
  it("says which day a packet was opened", () => {
    expect(fromOpened(THURSDAY, [meal(2, THURSDAY), meal(1, "2027-01-03")], all)).toEqual({ name: "vispgrädde", day: "2027-01-03" });
    expect(fromOpened(MONDAY, [meal(1, MONDAY), meal(2, THURSDAY)], all)).toBeNull();
    expect(fromOpened("2027-01-09", [meal(1, MONDAY), meal(2, "2027-01-09")], all)).toBeNull();
  });
  it("suggests what uses up the rest first, only when it is asked to", () => {
    const drop = recipe(9, ["1 dl vispgrädde"]), other = recipe(10), from = [drop, other, four];
    // By the same chance for all: 1 + 4 dl is a whole packet.
    const order = (prefs: typeof plain) => ideasFor(from, [meal(9, MONDAY)], before, { day: TUESDAY, late: false }, [], prefs, () => 0.5).map((r) => r.id);
    expect([order(plain), order(thrifty)]).toEqual([[10, 3], [3, 10]]);
  });
  it("doesn't leave cream out altogether", () => {
    const from = [...Array.from({ length: 10 }, (_, i) => recipe(1 + i, ["4 dl vispgrädde"])), ...Array.from({ length: 10 }, (_, i) => recipe(20 + i))];
    const many = Array.from({ length: 100 }, () => Object.values(planFor(from, [], before, dishDays(MONDAY, FIRST_DAYS), MONDAY, [], thrifty)).filter((id) => id < 20).length).reduce((a, b) => a + b, 0) / 100;
    expect(many).toBeGreaterThan(1);
  });
});

it("makes days of dishes that are only chosen", () => {
  expect(asMeals({ [MONDAY]: 1, [addDays(MONDAY, 4)]: 2 }, { people: 2, lunches: true })).toMatchObject([{ recipeId: 1, date: MONDAY, servings: 4 }, { recipeId: 2, servings: 2 }]);
});
