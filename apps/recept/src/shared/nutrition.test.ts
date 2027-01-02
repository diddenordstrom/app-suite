import { describe, expect, it } from "vitest";
import { parseIngredient } from "./amounts";
import { contentsOf } from "./foods";
import { nutritionOf } from "./nutrition";

const of = (lines: string[], servings = 1) => nutritionOf(lines.map((l) => parseIngredient(l)!), servings);
const kcal = (...lines: string[]) => Math.round(of(lines)!.kcal);

describe("nutrition", () => {
  it("adds up what is in it, for one serving", () => {
    const n = of(["400 g pasta", "500 g kycklingfilé", "2 dl vispgrädde", "salt"], 4)!;
    expect([n.kcal, n.protein, n.carbs, n.fat].map(Math.round)).toEqual([675, 42, 73, 23]);
    expect([n.assumed, n.missing]).toEqual([[], []]);
  });
  it("weighs what is counted, measured or comes in a packet", () => {
    expect(kcal("4 potatis")).toBe(kcal("400 g potatis"));
    expect(kcal("1 burk krossade tomater")).toBe(kcal("400 g krossade tomater"));
    expect(kcal("1 kg potatis")).toBe(kcal("1000 g potatis"));
    expect(kcal("2 msk olivolja")).toBe(kcal("0.3 dl olivolja"));
    expect(kcal("4 port penne")).toBe(kcal("360 g penne"));
  });
  it("goes by the weight a recipe says, for each or for all", () => {
    expect(kcal("2 paket burrata (à 125 g)")).toBe(kcal("250 g burrata"));
    expect(kcal("4 kycklingfiléer (4 filéer motsvarar ca 500 g)")).toBe(kcal("500 g kycklingfilé"));
  });
  it("counts with a usual helping of what is served beside, and says so", () => {
    const n = of(["600 g fläskfilé", "ris eller couscous", "persilja"], 4)!;
    expect(n.assumed).toEqual([{ name: "ris", grams: 70 }]);
    expect(Math.round(n.carbs)).toBe(55);
  });
  it("leaves most of the oil for deep frying in the pot", () => {
    expect(of(["500 g potatis", "1 l rapsolja"], 4)!.fat).toBeLessThan(13);
    expect(of(["500 g potatis", "1 dl rapsolja"], 4)!.fat).toBeGreaterThan(20);
  });
  it("says what it doesn't know, and nothing at all when that is much", () => {
    expect(of(["400 g pasta", "1 msk gojipulver"], 4)!.missing).toEqual(["gojipulver"]);
    expect(of(["400 g pasta", "500 g okänd sak"], 4)).toBeNull();
    expect([of([]), of(["ris"]), of(["1 tsk salt"])]).toEqual([null, null, null]);
  });
  it("doesn't take one thing for another that ends the same", () => {
    const protein = (name: string) => contentsOf(name)?.per100[1];
    expect(protein("sparris")).not.toBe(protein("ris"));
    expect(protein("jordnötssmör")).not.toBe(protein("smör"));
    expect(protein("vitlök")).not.toBe(protein("gul lök"));
    expect(protein("bostongurka")).not.toBe(protein("gurka"));
    expect(protein("majsstärkelse")).not.toBe(protein("majs"));
    expect(protein("kokosmjölk")).not.toBe(protein("mjölk"));
    expect([contentsOf("risvinäger"), contentsOf("kycklingfond")]).toEqual([null, null]);
  });
});
