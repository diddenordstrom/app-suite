import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { contrast } from "./palettes";
import { pdfFile } from "./pdf";
import { boardOf, EDGES_OF, fieldOf, FIGURES, groundFor, groundOf, GROUNDS, inkOn, keepOf, placed, roomOf, signMarks, SIGNS, SKY_EDGES, SKY_LYING, SKY_STANDING, skyWords, STANDS_OUT, standsOut, sunSize, trailsOf, wash, type Look, type Star } from "./sky";
import { tooSmall } from "./print";
import type { Glyphs } from "./text";

const read = (f: string) => JSON.parse(readFileSync(path.resolve(import.meta.dirname, "../../public", f), "utf8")) as unknown, glyphs = read("glyphs.json") as Glyphs, sky = read("places/stars.json") as Star[], near = read("places/stars-near.json") as Record<string, Star[]>;
const pages = [["standing", SKY_STANDING], ["lying", SKY_LYING]] as const, LOOKS = Object.keys(EDGES_OF) as Look[], EVERY = [...FIGURES, ...SIGNS];

it("has the twelve signs and twelve others, with stars that are in the sky and lines between them", () => {
  expect(SIGNS).toHaveLength(12);
  expect(FIGURES).toHaveLength(12);
  expect(new Set(EVERY.map((s) => s.id)).size).toBe(24);
  for (const s of EVERY) {
    for (const [a, d] of s.stars) expect(sky.some(([x, y]) => Math.abs(((x - a + 540) % 360) - 180) < 0.1 && Math.abs(y - d) < 0.1), s.id).toBe(true);
    for (const way of s.lines) for (const i of way) expect(s.stars[i], s.id).toBeDefined();
  }
});

it("shows a sign as one sees it from the ground: north up and east to the left", () => {
  // Antares is north and west of Shaula, at the end of the scorpion's tail.
  const at = placed(SIGNS[7], [25, 28], [12, 16]), antares = at.to(247.35, -26.43), shaula = at.to(263.4, -37.1);
  expect(antares[0]).toBeGreaterThan(shaula[0]);
  expect(antares[1]).toBeLessThan(shaula[1]);
});

describe.each(pages)("a sign on a page, %s", (_, page) => {
  it("stays inside its colour, clear of the words", () => {
    for (const s of EVERY) for (const look of LOOKS) for (const edge of EDGES_OF[look]) {
      const box = edge === "straight" ? page.straight : page.loose;
      for (const [x, y] of placed(s, page.mid, roomOf(page, look, edge)).stars) {
        expect(x).toBeGreaterThan(box.x0 + 2); expect(x).toBeLessThan(box.x1 - 2); expect(y).toBeGreaterThan(box.y0 + 2); expect(y).toBeLessThan(Math.min(box.y1, page.title - 3));
        if (look === "sun") expect(Math.hypot(x - page.mid[0], y - page.mid[1])).toBeLessThan(sunSize(page) - 0.5);
      }
    }
  });
  it("always has colour under every star, whatever the number", () => {
    for (const s of EVERY) for (const [edge, seed] of [["splatter", 3], ["splatter", 4821], ["faded", 9999]] as const) {
      const at = placed(s, page.mid, page.less), { width, data } = wash({ hex: "#1f2c3d", edge, page, seed, perCm: 4, keep: keepOf(at) });
      for (const [x, y] of at.stars) expect(data[(Math.floor(y * 4) * width + Math.floor(x * 4)) * 4], `${s.id} ${edge} ${seed}`).toBeLessThan(110);
      // And none on the paper's own edge.
      for (let x = 0; x < width; x++) expect(data[x * 4]).toBe(255);
    }
  }, 30_000);
  it("draws trails that keep off the words", () => {
    const at = placed(SIGNS[7], page.mid, page.full), marks = trailsOf(at, sky, page, "full", "#111111", "#ff0000");
    expect(marks.filter((m) => m.stroke === "#ff0000")).toHaveLength(SIGNS[7].stars.length);
    expect(marks.length).toBeGreaterThan(300);
    for (const m of marks) expect(m.path[m.path.length - 1]).toBeLessThan(page.title - 4);
    expect(trailsOf(at, sky, page, "straight", "#111111", "#ff0000").every((m) => m.clip === page.straight)).toBe(true);
  });
  it("has a sky around it that never outshines it, nor touches its lines or the words", () => {
    const radius = (m: { path: number[] }) => { const xs = m.path.filter((_, k, p) => p[k - 1] === 0 || p[k - 1] === 2); return Math.max(...xs) - Math.min(...xs); };
    for (const s of EVERY) for (const edge of SKY_EDGES) {
      const at = placed(s, page.mid, roomOf(page, "drawn", edge)), field = fieldOf(at, [...sky, ...(near[s.id] ?? [])], page, edge, "#111111"), own = signMarks(standsOut(at), "#111111", "drawn", STANDS_OUT * 0.9).slice(1), box = edge === "straight" ? page.straight : { x0: 0, y0: 0, x1: page.w, y1: page.title - 5 };
      expect(field.length, s.id).toBeGreaterThan(10);
      expect(Math.max(...field.map(radius)), s.id).toBeLessThan(Math.min(...own.map(radius)));
      for (const m of field) { expect(m.alpha).toBeLessThan(0.7); expect(m.path[1]).toBeGreaterThan(box.x0 + 1); expect(m.path[1]).toBeLessThan(box.x1 - 1); expect(m.path[2]).toBeLessThan(box.y1 - 0.3); }
    }
  });
  it("has room for all twelve and their names, and for words under them", () => {
    for (const group of [SIGNS, FIGURES]) for (const worded of [false, true]) {
      const marks = boardOf(glyphs, page, "#000000", "drawn", (id) => id, worded, group), names = marks.filter((m) => m.letters);
      expect(names).toHaveLength(12);
      for (const m of marks) for (let i = 0; i < m.path.length; i += m.path[i] === 2 ? 7 : m.path[i] === 3 ? 1 : 3) if (m.path[i] < 2) { expect(m.path[i + 1]).toBeGreaterThan(1.5); expect(m.path[i + 1]).toBeLessThan(page.w - 1.5); expect(m.path[i + 2]).toBeLessThan(worded ? page.title - 3 : page.h - 1.5); }
      expect(tooSmall(marks, { id: "21x30" })).toBeNull();
    }
  });
});

it("can be read on any colour, and takes a colour of one's own", () => {
  for (const hex of [...GROUNDS.map((g) => g.hex), "#ff0000", "#00ff00", "#777777", "#000000", "#8b8b00"]) {
    expect(contrast(inkOn(hex), hex), hex).toBeGreaterThanOrEqual(4.4);
    for (const look of LOOKS) for (const edge of EDGES_OF[look]) expect(contrast(groundFor(hex, look, edge, SKY_STANDING).words, look === "sun" ? "#e6dac6" : edge === "full" ? hex : "#ffffff"), `${hex} ${look} ${edge}`).toBeGreaterThanOrEqual(4.4);
  }
  expect(groundOf("a1b2c3")).toEqual({ id: null, hex: "#a1b2c3" });
  expect(groundOf("midnatt").id).toBe("midnatt");
  for (const odd of [null, "", "red", "12345", "<b>"]) expect(groundOf(odd).id).toBe("sand");
});

it("fits long words side by side", () => {
  const ground = groundFor("#e6dac6", "drawn", "full", SKY_STANDING), own = { title: "W".repeat(28), under: "W".repeat(44), own: "W".repeat(44) }, marks = skyWords(glyphs, own, SKY_STANDING, ground);
  const reach = (i: number) => { const xs = marks[i].path.filter((_, k, p) => p[k - 1] === 0); return [Math.min(...xs), Math.max(...xs)]; };
  expect(marks).toHaveLength(3);
  expect(reach(0)[1]).toBeLessThan(reach(1)[0]);
  expect(reach(1)[1]).toBeLessThan(45.5);
  // A star's name takes little, and leaves the rest to the title.
  expect(signMarks(placed(SIGNS[0], [25, 28], [12, 12]), "#000000", "stars").length).toBe(SIGNS[0].stars.length);
});

it("has a little colour outside the page in a PDF, that only a print shop sees", () => {
  const text = new TextDecoder("latin1").decode(pdfFile(new Uint8Array(), { w: 50, h: 70 }, "x", [], null, 0.3));
  expect(text).toContain("/MediaBox [-8.5 -8.5 1425.83 1992.76] /BleedBox [-8.5 -8.5 1425.83 1992.76] /TrimBox [0 0 1417.32 1984.25] /CropBox [0 0 1417.32 1984.25]");
  expect(new TextDecoder("latin1").decode(pdfFile(new Uint8Array(), { w: 50, h: 70 }, "x"))).not.toContain("TrimBox");
});
