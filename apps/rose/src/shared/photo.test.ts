import { describe, expect, it } from "vitest";
import type { Painting } from "./paint";
import { PALETTES } from "./palettes";
import { boxOf, cutOf, develop, LYING, mixed, PHOTOS, sharpness, SOFT, UPRIGHT, type Edge, type Sheet, type Work } from "./photo";
import { SIZES } from "./print";

const plain = (w: number, h: number, dot: (x: number, y: number) => readonly [number, number, number]): Painting => {
  const data = new Uint8ClampedArray(w * h * 4).fill(255);
  for (let i = 0; i < w * h; i++) data.set(dot(i % w, Math.floor(i / w)), i * 4);
  return { width: w, height: h, data };
};
const print = (sheet: Sheet, edge: Edge, more: Partial<Work> = {}) => {
  const box = boxOf(sheet, edge);
  return develop(plain(Math.round(box.w * 4), Math.round(box.h * 4), () => [40, 80, 120]), { sheet, edge, palette: null, seed: 9, perCm: 4, ...more });
};
const red = (p: Painting, x: number, y: number) => p.data[(Math.floor(y * 4) * p.width + Math.floor(x * 4)) * 4];

describe.each([["upright", UPRIGHT], ["lying", LYING]] as const)("a photo, %s", (_, sheet) => {
  it("is cut straight with white around it, and room for words", () => {
    const p = print(sheet, "straight"), b = sheet.straight;
    expect([p.width, p.height]).toEqual([sheet.page.w * 4, sheet.page.h * 4]);
    expect([red(p, b.x + 0.3, b.y + 0.3), red(p, b.x + b.w - 0.3, b.y + b.h - 0.3)]).toEqual([40, 40]);
    expect([red(p, b.x - 0.3, b.y + 5), red(p, b.x + b.w + 0.3, b.y + 5), red(p, b.x + 5, b.y + b.h + 0.3)]).toEqual([255, 255, 255]);
    expect(b.y + b.h).toBeLessThan(sheet.rows.title - sheet.rows.size);
  });
  it("ends before its own edge when it is faded or splattered, whatever the number", () => {
    for (const edge of ["faded", "splatter"] as const) for (const seed of [9, 777, 4821]) {
      const p = print(sheet, edge, { seed }), b = sheet.loose;
      expect(red(p, b.x + b.w / 2, b.y + b.h / 2)).toBeLessThan(180);
      for (let x = b.x; x < b.x + b.w; x += 0.5) for (const y of [b.y, b.y + b.h - 0.26]) expect(red(p, x, y)).toBeGreaterThan(235);
      for (let y = b.y; y < b.y + b.h; y += 0.5) for (const x of [b.x, b.x + b.w - 0.26]) expect(red(p, x, y)).toBeGreaterThan(235);
      expect(b.y + b.h).toBeLessThan(sheet.rows.title - sheet.rows.size * 0.6);
    }
  });
  it("is the same every time, and another with another number", () => {
    const bytes = (seed: number) => Buffer.from(print(sheet, "splatter", { seed }).data);
    expect(bytes(5).equals(bytes(5))).toBe(true);
    expect(bytes(5).equals(bytes(6))).toBe(false);
  });
});

it("is mixed from a palette from dark to light, with pink in the colour of the trail", () => {
  for (const palette of PALETTES) {
    const p = plain(256, 2, (x, y) => (y && x > 200 ? [210, 90, 190] : [x, x, x]));
    mixed(p, palette);
    const light = (x: number) => p.data[x * 4] + p.data[x * 4 + 1] + p.data[x * 4 + 2];
    for (let x = 1; x < 256; x++) expect(light(x)).toBeGreaterThanOrEqual(light(x - 1) - 1);
    expect(light(255) - light(0)).toBeGreaterThan(400);
  }
});

it("keeps the crop inside the photo, however it is dragged", () => {
  const photo = { width: 4000, height: 3000 };
  for (const crop of [{ x: -3, y: 0.5, zoom: 1 }, { x: 0.5, y: 9, zoom: 3 }, { x: 1, y: 1, zoom: 99 }, { x: 0.5, y: 0.5, zoom: 0 }]) {
    const c = cutOf(photo, UPRIGHT.straight, crop);
    expect(Math.min(c.x, c.y)).toBeGreaterThanOrEqual(0);
    expect(c.x + c.w).toBeLessThanOrEqual(4000.001); expect(c.y + c.h).toBeLessThanOrEqual(3000.001);
    expect(c.w / c.h).toBeCloseTo(0.8);
    expect(cutOf(photo, UPRIGHT.straight, c.crop)).toEqual(c);
  }
});

it("hangs our own in a size they are sharp in", () => {
  for (const p of PHOTOS) for (const edge of ["straight", "faded"] as const) {
    const size = SIZES.find((s) => s.id === p.size)!, box = boxOf(UPRIGHT, edge);
    expect(sharpness(cutOf(p, box, { x: p.mid[0], y: p.mid[1], zoom: 1 }), box, UPRIGHT.page, size.w)).toBeGreaterThan(SOFT * 1.4);
  }
});
