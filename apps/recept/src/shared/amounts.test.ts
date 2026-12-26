import { describe, expect, it } from "vitest";
import { formatAmount, formatNumber, ingredientLine, parseIngredient, shopName } from "./amounts";

const p = (s: string) => { const i = parseIngredient(s); return i && [i.amount, i.unit, i.name]; };

describe("reading an ingredient", () => {
  it.each([
    ["3 dl röda linser", [3, "dl", "röda linser"]],
    ["½ dl ströbröd", [0.5, "dl", "ströbröd"]],
    ["1 ½ msk olja", [1.5, "msk", "olja"]],
    ["1½ msk olja", [1.5, "msk", "olja"]],
    ["1/2 tsk salt", [0.5, "tsk", "salt"]],
    ["1,5 kg potatis", [1.5, "kg", "potatis"]],
    ["100g plain flour", [100, "g", "plain flour"]],
    ["ca 400 g lax", [400, "g", "lax"]],
    ["2-3 morötter", [3, "", "morötter"]],
    ["2 klyftor vitlök", [2, "klyfta", "vitlök"]],
    ["1 burk krossade tomater", [1, "burk", "krossade tomater"]],
    ["2 st ägg", [2, "", "ägg"]],
    ["2 gula lökar", [2, "", "gula lökar"]],
    ["- salt och peppar", [null, "", "salt och peppar"]],
    ["7up", [7, "", "up"]],
    ["1/0 dl hopp", [null, "", "1/0 dl hopp"]],
  ])("%s", (line, want) => expect(p(line)).toEqual(want));
  it("skips an empty line", () => expect(parseIngredient("  ")).toBeNull());
  it.each(["3 dl röda linser", "½ dl grädde", "2 klyftor vitlök", "1 gul lök", "salt", "2 burkar krossade tomater", "1⅓ dl mjölk", "350 g lax", "0,1 g saffran"])("writes %s back the same", (line) => expect(ingredientLine(parseIngredient(line)!)).toBe(line));
});

it("writes numbers as in a cookbook", () => {
  expect([0.5, 1.5, 0.25, 1 / 3, 2.999, 37.4, 0.1, 5, 7.6].map(formatNumber)).toEqual(["½", "1½", "¼", "⅓", "3", "37", "0,1", "5", "7,6"]);
  expect(formatAmount(1, "burk")).toBe("1 burk");
  expect(formatAmount(1.5, "burk")).toBe("1½ burkar");
});
it("knows what a thing is called in a shop", () => expect(["Smör, till stekning", "smör (rumsvarmt)", "(valfritt)"].map(shopName)).toEqual(["smör", "smör", "(valfritt)"]));
