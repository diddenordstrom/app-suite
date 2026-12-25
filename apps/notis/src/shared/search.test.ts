import { expect, it } from "vitest";
import type { Note } from "./api";
import { startsWord, tagUse } from "./search";

it("finds a name by the beginning of any of its words", () => {
  for (const q of ["ev", "ANDER", "@eva", "eva and", ""]) expect(startsWord("@Eva Andersson", q), q).toBe(true);
  for (const q of ["va", "sson"]) expect(startsWord("@Eva Andersson", q), q).toBe(false);
  expect(startsWord("#dad-lore", "lore")).toBe(true);
});
it("counts tags, with those in use now first", () => {
  const now = 1e12;
  const note = (tags: string[], days: number) => ({ tags, createdAt: now - days * 86_400_000 }) as Note;
  const notes = [note(["#ny", "@Bo"], 1), note(["#gammal"], 300), note(["#Gammal"], 400), note(["#gammal"], 500)];
  expect(tagUse(notes, now, (t) => t[0] === "#")).toEqual([{ tag: "#ny", count: 1, weight: 4 }, { tag: "#gammal", count: 3, weight: 3 }]);
});
