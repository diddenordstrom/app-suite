import { readFileSync } from "node:fs";
import path from "node:path";
import { expect, it } from "vitest";
import type { Mark } from "./draw";
import { PALETTES } from "./palettes";
import { SMALL_PRINT, tooSmall, wording } from "./print";
import { moved, spotsFor } from "./several";
import type { Glyphs } from "./text";

const glyphs = JSON.parse(readFileSync(path.resolve(import.meta.dirname, "../../public/glyphs.json"), "utf8")) as Glyphs, of = (letters: number): Mark => ({ path: [], letters });

it("says when words are too small for a size, and which one to go up to", () => {
  expect(tooSmall([of(3), of(0.52)], { id: "21x30" })).toMatchObject({ better: { id: "50x70" }, height: expect.closeTo(1.57, 2) });
  expect(tooSmall([of(0.52)], { id: "50x70" })).toBeNull();
  // Too small for that as well.
  expect(tooSmall([of(0.2)], { id: "21x30" })?.better.id).toBe("70x100");
  // There is nothing larger to go up to, or nothing written.
  expect(tooSmall([of(0.1)], { id: "70x100" })).toBeNull();
  expect(tooSmall([{ path: [] }], { id: "21x30" })).toBeNull();
});

it("leaves the small print and ordinary words alone, and follows words that are moved to a smaller print", () => {
  const words = wording(glyphs, { title: "Kebnekaise", under: "Västra leden, 8,7 km", own: "Juli" }, PALETTES[0], "Röse · Utter");
  expect(words.some((m) => m.letters === SMALL_PRINT)).toBe(true);
  expect(tooSmall(words, { id: "21x30" })).toBeNull();
  expect(moved([of(1)], spotsFor(4)[0])[0].letters).toBeCloseTo(0.41);
});
