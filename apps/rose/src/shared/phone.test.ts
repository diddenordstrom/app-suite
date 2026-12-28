import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { downOf, PHONE, SCREEN, SKY_PHONE } from "./phone";
import { PAGE } from "./print";
import { boardOf, placed, FIGURES, roomOf, SIGNS, sunSize } from "./sky";
import type { Glyphs } from "./text";

const glyphs = JSON.parse(readFileSync(path.resolve(import.meta.dirname, "../../public/glyphs.json"), "utf8")) as Glyphs;
/** The clock of a phone ends before this, and its buttons begin after, in shares of the screen. */
const CLOCK = 0.25, BUTTONS = 0.92;

describe("the background of a phone", () => {
  it("has whole dots, and the page between the clock and the buttons", () => {
    expect((SCREEN.h * PHONE.dots) / SCREEN.w).toBeCloseTo(SCREEN.high);
    expect(downOf(PAGE) / SCREEN.h).toBeGreaterThan(CLOCK);
    // The last words of a page stand at 67.6 cm.
    expect((downOf(PAGE) + 67.6) / SCREEN.h).toBeLessThan(BUTTONS);
    expect(downOf(SKY_PHONE)).toBe(0);
  });
  it("keeps every sign below the clock and above the words", () => {
    for (const s of [...FIGURES, ...SIGNS]) for (const look of ["drawn", "sun"] as const) {
      const ys = placed(s, SKY_PHONE.mid, roomOf(SKY_PHONE, look, "full")).stars.map((p) => p[1]);
      expect(Math.min(...ys) / SCREEN.h).toBeGreaterThan(CLOCK);
      expect(Math.max(...ys)).toBeLessThan(SKY_PHONE.title - 5);
    }
    expect((SKY_PHONE.mid[1] - sunSize(SKY_PHONE)) / SCREEN.h).toBeGreaterThan(CLOCK);
  });
  it("has all twelve there too, with words and without", () => {
    for (const worded of [true, false]) {
      const ys = boardOf(glyphs, SKY_PHONE, "#000000", "drawn", null, worded).flatMap((m) => (m.fill ? [m.path[2]] : []));
      expect(Math.min(...ys) / SCREEN.h).toBeGreaterThan(CLOCK);
      expect(Math.max(...ys)).toBeLessThan(worded ? SKY_PHONE.title - 4 : SCREEN.h * BUTTONS);
    }
  });
});
