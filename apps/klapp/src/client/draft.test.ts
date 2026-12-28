import { expect, it } from "vitest";
import { add, EMPTY, remove, taken, toNewDraw } from "./draft";

it("takes the first name as one's own, also when it is taken away again", () => {
  let d = add(add(EMPTY, " Moa  Li "), "Anna");
  expect(d).toMatchObject({ names: ["Moa Li", "Anna"], me: "Moa Li" });
  expect(taken(d, "ANNA ")).toBe("Anna");
  d = add(remove(d, "Moa Li"), "Per");
  expect(d).toMatchObject({ names: ["Anna", "Per"], me: null });
});
it("drops a rule when only one is left in it", () => {
  const d = { ...EMPTY, names: ["A", "B", "C", "D"], me: "B", rules: [["A", "B"], ["B", "C", "D"]] };
  expect(remove(d, "A").rules).toEqual([["B", "C", "D"]]);
  expect(toNewDraw(remove(d, "A"), null)).toEqual({ names: ["B", "C", "D"], tomte: 0, rules: [[0, 1, 2]], date: null, price: null });
});
