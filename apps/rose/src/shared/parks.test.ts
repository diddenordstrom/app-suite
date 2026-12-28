import { readFileSync } from "node:fs";
import path from "node:path";
import { gunzipSync } from "node:zlib";
import { expect, it } from "vitest";
import { edgeAt, edgeOf } from "./edge";
import { readGrid } from "./heights";
import { nameMarks } from "./names";
import { paint, shapeOf } from "./paint";
import { PALETTES } from "./palettes";
import { coast, countryMarks, parkMarks, PARKS_STANDARD, PARKS_VIEW, pinned, type Country } from "./parks";
import type { Glyphs } from "./text";

const dir = path.resolve(import.meta.dirname, "../../public"), read = (f: string) => readFileSync(path.join(dir, f));
const { grid: info, outline, parks } = JSON.parse(read("places/nationalparker.json").toString()) as Country, glyphs = JSON.parse(read("glyphs.json").toString()) as Glyphs;
const grid = { ...readGrid(info, new Uint8Array(gunzipSync(read("places/nationalparker.bin.gz"))).buffer), outline }, edge = edgeOf(outline, PARKS_VIEW);

it("has all 31 parks, in the country or just off its coast", () => {
  expect(new Set(parks.map((p) => p.name)).size).toBe(31);
  for (const p of pinned(parks)) expect(edgeAt(edge, ...p.at), p.name).toBeGreaterThan(["Gotska Sandön", "Haparanda skärgård", "Kosterhavet", "Nämdöskärgården", "Blå Jungfrun", "Djurö"].includes(p.name) ? -0.61 : -0.15);
});

it.each(["height", "splatter"] as const)("names every park, in every palette (%s)", (motif) => {
  const shape = shapeOf(PARKS_VIEW, grid), keep = coast(outline), at = pinned(parks);
  for (const palette of PALETTES) {
    const painting = palette.bare ? null : paint({ view: PARKS_VIEW, motif, palette, seed: PARKS_STANDARD, free: false }, shape, 6);
    // A glow and its letters for each.
    expect(nameMarks(glyphs, at, painting, palette, keep, parks.length), palette.id).toHaveLength(31 * 2);
  }
});

it("paints the country and nothing outside it", () => {
  const shape = shapeOf(PARKS_VIEW, grid), { data, width } = paint({ view: PARKS_VIEW, motif: "height", palette: PALETTES[0], seed: 1, free: false }, shape, 4);
  const white = (x: number, y: number) => { const i = (Math.floor(y * 4) * width + Math.floor(x * 4)) * 4; return data[i] + data[i + 1] + data[i + 2] === 765; };
  // Norway, the Baltic and Vänern; then Småland and Lappland.
  for (const [x, y] of [[15, 20], [33, 26], [19.2, 39]]) expect(white(x, y), `${x} ${y}`).toBe(true);
  for (const [x, y] of [[21, 46.5], [27, 12]]) expect(white(x, y), `${x} ${y}`).toBe(false);
  expect(countryMarks(grid, PALETTES[0], null).length).toBeGreaterThan(2);
  expect(parkMarks(parks, "#123456").filter((m) => m.fill === "#123456").length).toBeGreaterThanOrEqual(31);
});
