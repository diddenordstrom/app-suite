import { expect, it } from "vitest";
import { redrawsLeft, shuffled } from "./deck";

it("has every book once, in any order, and leaves the list alone", () => {
  const list = [1, 2, 3, 4];
  const seen = new Set<string>();
  for (let i = 0; i < 400; i++) { const s = shuffled(list); expect([...s].sort()).toEqual(list); seen.add(s.join()); }
  expect(seen.size).toBeGreaterThan(20);
  expect(list).toEqual([1, 2, 3, 4]);
  expect(shuffled(list, () => 0)).toEqual([2, 3, 4, 1]);
});
it("lets one draw again twice, and never runs out of books", () => {
  expect([1, 2, 3].map((n) => redrawsLeft(10, n))).toEqual([2, 1, 0]);
  expect([1, 2].map((n) => redrawsLeft(2, n))).toEqual([1, 0]);
});
