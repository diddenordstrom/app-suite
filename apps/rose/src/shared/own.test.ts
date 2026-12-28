import { describe, expect, it } from "vitest";
import { autoView, FLAT } from "./auto";
import { fromFlat, gridFor, gridFrom, onTiles, TILE, tilesFor, toFlat, zoomFor } from "./geo";
import { darkness, paint, shapeOf } from "./paint";
import { PALETTES } from "./palettes";
import { PAGE } from "./print";
import { MIDDLE } from "./scene";

const mid = { lat: 45.9764, lon: 7.6586 };
/** A round mountain of `top` metres on a plain, over a grid like the page's. */
const hill = (top: number, scale = 230) => {
  const info = gridFor(scale, PAGE, MIDDLE, 4), z = new Float32Array(info.nx * info.ny);
  for (let j = 0; j < info.ny; j++) for (let i = 0; i < info.nx; i++) z[j * info.nx + i] = 200 + top * Math.exp(-(((info.west + i * info.cell) ** 2 + (info.south + j * info.cell) ** 2) / (8 * scale) ** 2));
  return { ...info, z };
};

describe("the ground of any place", () => {
  it("goes to flat metres and back, near and far", () => {
    for (const [x, y] of [[0, 0], [1200, -3400], [-450_000, 620_000]]) {
      const at = fromFlat(mid, x, y), back = toFlat(mid, at.lon, at.lat);
      expect(Math.hypot(back[0] - x, back[1] - y)).toBeLessThan(1);
    }
    expect(toFlat(mid, mid.lon, mid.lat + 1)[1]).toBeCloseTo(111_195, -2);
  });
  it("crosses the date line", () => {
    expect(fromFlat({ lat: 0, lon: 179.9 }, 50_000, 0).lon).toBeLessThan(-179);
    expect(tilesFor(gridFor(30_000, PAGE, MIDDLE, 1), { lat: 0, lon: 179.9 }, 4).some((t) => t.startsWith("0/"))).toBe(true);
  });
  it("reads heights over 3 276 m, and the sea as level", () => {
    const info = gridFor(230, PAGE, MIDDLE, 0.5), zoom = zoomFor(mid.lat, info.cell), need = tilesFor(info, mid, zoom);
    const all = (v: number) => new Map(need.map((t) => [t, new Float32Array(TILE * TILE).fill(v)]));
    expect(Math.min(...gridFrom(info, mid, zoom, all(8848)).z)).toBeCloseTo(8848);
    expect(Math.max(...gridFrom(info, mid, zoom, all(-3000)).z)).toBe(0);
  });
  it("asks for few tiles, whatever the scale", () => {
    for (const scale of [120, 230, 5000, 148_000]) expect(tilesFor(gridFor(scale, PAGE, MIDDLE, 8), mid, zoomFor(mid.lat, scale / 8)).length).toBeLessThan(40);
    expect(onTiles({ lat: 0, lon: 0 }, 0)).toEqual([128, 128]);
  });
});

describe("settings worked out from the heights", () => {
  it("puts the shapes in order between low and high, with lines enough", () => {
    for (const top of [150, 900, 4000]) {
      const { view, relief } = autoView(hill(top), 230), [a, b, c] = view.levels;
      expect(200 < a && a < b && b < c && c < 200 + top).toBe(true);
      expect(relief / view.step).toBeGreaterThan(8);
      expect(relief / view.step).toBeLessThan(30);
    }
  });
  it("knows flat ground, and copes with nothing but sea", () => {
    expect(autoView(hill(40), 230).relief).toBeLessThan(FLAT);
    const sea = hill(0);
    sea.z.fill(0);
    expect(Number.isFinite(autoView(sea, 230).view.close)).toBe(true);
  });
  it("paints a place nobody has looked at, and nothing in black and white", () => {
    const grid = hill(900), { view } = autoView(grid, 230), shape = shapeOf(view, grid);
    const covered = (bare: boolean) => {
      const palette = PALETTES.find((p) => !!p.bare === bare)!, order = { view, motif: "height" as const, palette, seed: 23, free: false };
      const { data } = paint(order, shape, 6);
      expect(darkness(order, shape).is.some(Boolean)).toBe(!bare);
      let n = 0;
      for (let i = 0; i < data.length; i += 4) if (data[i + 3] > 20 && data[i] < 235) n++;
      return n / (data.length / 4);
    };
    expect(covered(false)).toBeGreaterThan(0.05);
    expect(covered(true)).toBe(0);
  });
});
