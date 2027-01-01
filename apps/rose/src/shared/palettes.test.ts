import { expect, it } from "vitest";
import { arranged, coloursIn, contrast, ownPalette, paletteOf, PALETTES } from "./palettes";

it("finds colours in what is pasted", () => {
  expect(coloursIn("https://coolors.co/palette/264653-2a9d8f-e9c46a-f4a261-e76f51")).toEqual(["#264653", "#2a9d8f", "#e9c46a", "#f4a261", "#e76f51"]);
  expect(coloursIn("--a: #FFF; --b: #112233ff; #112233")).toEqual(["#ffffff", "#112233"]);
  expect(coloursIn("a bad face, 2026, 12345678")).toEqual([]);
});

it("arranges them from light to dark, with the strongest as the route", () => {
  expect(arranged(["#000000", "#ffffff"])).toMatch(/^ffffff-aaaaaa-555555-000000-[0-9a-f]{6}$/);
  expect(arranged(["#333333", "#ff0000", "#eeeeee", "#999999", "#cccccc"])).toBe("eeeeee-cccccc-999999-333333-ff0000");
  expect(arranged(["#123456"])).toBeNull();
});

it("is a palette whose words can be read, whatever the colours", () => {
  for (const id of ["ffffff-ffff00-00ffff-ffee88-ff0000", "000000-000000-000000-000000-000000", "e2d5c9-c3ab9f-9c8482-4d3d40-b4553f"]) {
    const p = paletteOf(id);
    expect(p.id).toBe(id);
    expect(contrast(p.ink, "#ffffff")).toBeGreaterThanOrEqual(9);
    expect(contrast(p.softInk, "#ffffff")).toBeGreaterThanOrEqual(4.5);
  }
  for (const bad of ["ffffff", "ffffff-000000", "zzzzzz-ffffff-ffffff-ffffff-ffffff", "", null]) { expect(ownPalette(bad)).toBeNull(); expect(paletteOf(bad)).toBe(PALETTES[0]); }
});

it("still finds the black and white one by the name it had first", () => {
  expect(paletteOf("tvattbjorn")).toMatchObject({ id: "gravling", bare: true });
});
