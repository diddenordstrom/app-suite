import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import type { Mark } from "./draw";
import type { Painting } from "./paint";
import { PALETTES } from "./palettes";
import { PAGE } from "./print";
import { moved, severalWords, spotsFor, together, type Lines } from "./several";
import type { Glyphs } from "./text";

const glyphs = JSON.parse(fs.readFileSync(path.resolve(import.meta.dirname, "../../public/glyphs.json"), "utf8")) as Glyphs;
const box = (m: Mark) => {
  const x: number[] = [], y: number[] = [];
  for (let i = 0; i < m.path.length;) { const n = [2, 2, 6, 0][m.path[i++]]; for (let c = 0; c < n; c += 2) { x.push(m.path[i + c]); y.push(m.path[i + c + 1]); } i += n; }
  return { x0: Math.min(...x), x1: Math.max(...x), y0: Math.min(...y), y1: Math.max(...y) };
};
/** What the picture of a small print can cover: its lines have faded away half a centimetre from the edges and by 56 cm down. */
const picture = (s: { x: number; y: number; s: number }) => ({ x0: s.x - 24.5 * s.s, x1: s.x + 24.5 * s.s, y0: s.y - 27.5 * s.s, y1: s.y + 27.5 * s.s });
const meet = (a: ReturnType<typeof box>, b: ReturnType<typeof box>) => a.x0 < b.x1 && b.x0 < a.x1 && a.y0 < b.y1 && b.y0 < a.y1;

describe.each([2, 3, 4])("%i in one", (count) => {
  const spots = spotsFor(count), line: Lines = { name: "Saltoluokta – Kvikkjokk", under: "Lillnipen och Städjan, 7,3 km", own: "W".repeat(32), palette: PALETTES[0] };
  const words = severalWords(glyphs, "W".repeat(28), "W".repeat(44), Array.from({ length: count }, () => line), "Splatter nr 9999 · Isbjörn").map(box);
  it("has room for each picture beside the others", () => {
    expect(spots).toHaveLength(count);
    for (const p of spots.map(picture)) { expect(p.x0).toBeGreaterThan(1); expect(p.x1).toBeLessThan(PAGE.w - 1); expect(p.y0).toBeGreaterThan(0.5); expect(p.y1).toBeLessThan(61); }
  });
  it("keeps the words on the page, off the pictures and off each other", () => {
    words.forEach((w, i) => {
      expect(w.x0).toBeGreaterThan(4.8); expect(w.x1).toBeLessThan(45.2); expect(w.y1).toBeLessThan(68);
      for (const p of spots.map(picture)) expect(meet(w, p)).toBe(false);
      for (const o of words.slice(i + 1)) expect(meet(w, o)).toBe(false);
    });
  });
});

it("moves marks without losing any of them", () => {
  const spot = { ...spotsFor(4)[1], x: 30, y: 20, s: 0.5 }, [m] = moved([{ path: [0, 25, 28, 1, 27, 28, 2, 1, 2, 3, 4, 5, 6, 3], stroke: "#000000", width: 0.2 }], spot);
  expect(m.path).toEqual([0, 30, 20, 1, 31, 20, 2, 18, 7, 19, 8, 20, 9, 3]);
  expect(m.width).toBeCloseTo(0.1);
});

it("lays the small paintings where they belong, on white", () => {
  const spots = spotsFor(4), small = (s: number): Painting => ({ width: Math.round(50 * 2 * s), height: Math.round(70 * 2 * s), data: new Uint8ClampedArray(Math.round(50 * 2 * s) * Math.round(70 * 2 * s) * 4).fill(255) });
  const parts = spots.map((spot, n) => { const painting = small(spot.s), at = (Math.floor(28 * 2 * spot.s) * painting.width + Math.floor(25 * 2 * spot.s)) * 4; painting.data[at] = 10 * (n + 1); return { painting, spot }; });
  const all = together(parts, 2), found: [number, number, number][] = [];
  expect([all.width, all.height]).toEqual([100, 140]);
  for (let i = 0; i < all.data.length; i += 4) if (all.data[i] !== 255) found.push([(i / 4) % 100, Math.floor(i / 400), all.data[i]]);
  expect(found.map((f) => f[2])).toEqual([10, 20, 30, 40]);
  found.forEach(([x, y], n) => { expect(Math.abs(x / 2 - spots[n].x)).toBeLessThan(1.1); expect(Math.abs(y / 2 - spots[n].y)).toBeLessThan(1.1); });
});
