import { readFileSync } from "node:fs";
import path from "node:path";
import { gunzipSync } from "node:zlib";
import { describe, expect, it } from "vitest";
import { readGrid } from "./heights";
import { groundAt, nightOf, trailAt } from "./night";
import { darkness, isDark, paint, shapeOf } from "./paint";
import { COAL, contrast, light, ownPalette, PALETTES, TRAILS } from "./palettes";
import { SKY_PHONE } from "./phone";
import { grids, placeOf } from "./places";
import { linesOn, trailMarks } from "./scene";
import { together } from "./several";
import { EDGES_OF, groundFor, groundOf, GROUNDS, wash, type Look } from "./sky";

const own = ["ffffff-ffffff-ffffff-ffffff-ffffff", "000000-000000-000000-000000-000000", "ffd1dc-ffb7c5-ff9eb0-ff6f91-00ff00", "f0f0ff-2040ff-1020c0-000060-ff0000"].map((id) => ownPalette(id)!);
const place = placeOf("kebnekaise")!, packed = gunzipSync(readFileSync(path.resolve(import.meta.dirname, "../../public/places/kebnekaise-near.bin.gz")));
const grid = readGrid(grids(place.id).near, packed.buffer.slice(packed.byteOffset, packed.byteOffset + packed.byteLength) as ArrayBuffer);

describe("a palette at night", () => {
  it("is dark, with words, small print and trail that can be read, also for one of somebody's own", () => {
    for (const p of [...PALETTES, ...own]) {
      const n = nightOf(p), { paper } = n.night!;
      expect(light(paper), p.id).toBeLessThan(0.013);
      expect(contrast(n.ink, paper), p.id).toBeGreaterThan(7);
      expect(contrast(n.softInk, paper), p.id).toBeGreaterThan(4.5);
      for (const hex of [p.trail, ...TRAILS.map((c) => c.hex)]) { const c = trailAt(hex, paper); if (c !== COAL) expect(contrast(c, paper), `${p.id} ${hex}`).toBeGreaterThanOrEqual(5.2); }
      expect(nightOf(p)).toBe(n);
      expect(nightOf(n)).toBe(n);
    }
  });
  it("goes from dark to light, the other way around from the day", () => {
    for (const p of PALETTES) { const at = nightOf(p).paints.map(light); expect([...at].sort((a, b) => a - b), p.id).toEqual(at); }
  });
  it("keeps the bare one bare and gives it light lines", () => {
    const n = nightOf(PALETTES.find((p) => p.bare)!), dark = { width: 1, height: 1, is: new Uint8Array([1]) };
    expect(n.bare).toBe(true);
    expect(linesOn(n, dark).dark).toBe(dark);
  });
});

it("paints on its own paper, with light lines on all but the summits", () => {
  const shape = shapeOf(place.view, grid);
  for (const p of PALETTES) for (const motif of ["height", "splatter"] as const) {
    const n = nightOf(p), order = { view: place.view, motif, palette: n, seed: place.standard, free: false }, { data } = paint(order, shape, 4), paper = [1, 3, 5].map((i) => parseInt(n.night!.paper.slice(i, i + 2), 16));
    expect([...data.slice(0, 3)], p.id).toEqual(paper);
    expect([...data.slice(-4, -1)], p.id).toEqual(paper);
    const { is } = darkness(order, shape), pale = is.reduce((sum, v) => sum + (v ? 0 : 1), 0) / is.length;
    expect(pale, `${p.id} ${motif}`).toBeLessThan(0.12);
  }
});
it("turns a black trail light where it is dark, and leaves it black on a light summit", () => {
  const dark = { width: 250, height: 350, is: new Uint8Array(250 * 350).map((_, i) => (i % 250 < 125 ? 1 : 0)) }, line = [[5, 10], [15, 10], [24, 10], [26, 10], [40, 10]] as const, n = nightOf(PALETTES[0]);
  expect(isDark(dark, 5, 10)).toBe(true);
  const marks = trailMarks(line, "line", COAL, n, dark);
  expect(marks.map((m) => m.stroke ?? m.fill)).toEqual(["#f3ece4", COAL, COAL]);
});
it("lays several beside each other on one dark paper", () => {
  const dot = { width: 4, height: 4, data: new Uint8ClampedArray(64).map((_, i) => [20, 30, 40, 255][i % 4]) };
  const { data } = together([{ painting: dot, spot: { x: 25, y: 28, s: 1 } }] as never, 2, "#141e28");
  for (let i = 0; i < data.length; i += 4) expect([data[i], data[i + 1], data[i + 2]]).toEqual([20, 30, 40]);
});

describe("a star sign at night", () => {
  it("stands on a dark ground of its own colour, whatever the look and edge", () => {
    for (const hex of [...GROUNDS.map((g) => g.hex), "#ff00ff", "#000000", "#00ff00"]) for (const look of Object.keys(EDGES_OF) as Look[]) for (const edge of EDGES_OF[look]) {
      const g = groundFor(hex, look, edge, SKY_PHONE, true), said = `${hex} ${look} ${edge}`;
      expect(light(g.paper!), said).toBeLessThanOrEqual(0.021);
      expect(contrast(g.words, g.paper!), said).toBeGreaterThan(7);
      expect(contrast(g.ink, g.hex), said).toBeGreaterThan(4.5);
    }
    expect(groundAt(groundOf("terrakotta").hex).full).not.toBe(groundAt(groundOf("salvia").hex).full);
  });
  it("has the dark paper around a splatter", () => {
    const g = groundFor("#a4492f", "drawn", "splatter", SKY_PHONE, true), { data } = wash({ hex: g.hex, paper: g.paper, edge: "splatter", page: SKY_PHONE, seed: 12, perCm: 2, keep: [] });
    expect([...data.slice(0, 3)]).toEqual([1, 3, 5].map((i) => parseInt(g.paper!.slice(i, i + 2), 16)));
  });
});
