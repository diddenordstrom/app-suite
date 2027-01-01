import fs from "node:fs";
import path from "node:path";
import { deflateSync, gunzipSync, inflateSync } from "node:zlib";
import { describe, expect, it } from "vitest";
import { blurred } from "./blur";
import { MOVE, soft, type Mark } from "./draw";
import { contour, heightAt, readGrid, type Grid } from "./heights";
import { darkness, dice, isDark, paint, shapeOf, type Order } from "./paint";
import { COAL, contrast, PALETTES } from "./palettes";
import { alphas, pdfContent, pdfFile } from "./pdf";
import { bordersOf, findPlaces, grids, PLACES, routePoints, WALL, type PlaceId } from "./places";
import { nameMarks } from "./names";
import { LONGEST, PAGE, SIZES, wording } from "./print";
import { climbOf, borderMarks, fading, groundMarks, LAND, land, levels, MIDDLE, onPage, trailMarks, walk } from "./scene";
import { missing, textWidth, type Glyphs } from "./text";

const pub = path.resolve(import.meta.dirname, "../../public");
const glyphs = JSON.parse(fs.readFileSync(path.join(pub, "glyphs.json"), "utf8")) as Glyphs;
const load = (id: PlaceId, part: "near" | "far"): Grid => {
  const b = gunzipSync(fs.readFileSync(path.join(pub, `places/${id}-${part}.bin.gz`)));
  return readGrid(grids(id)[part], b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) as ArrayBuffer);
};
const hill = (n: number, f: (x: number, y: number) => number): Grid => ({ west: 0, south: 0, cell: 1, nx: n, ny: n, z: Float32Array.from({ length: n * n }, (_, k) => f(k % n, Math.floor(k / n))) });
const all = { x0: 0, y0: 0, x1: 99, y1: 99 };
/** The furthest any mark reaches, in centimetres. */
function reach(marks: readonly Mark[]) {
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const m of marks) for (let i = 0; i < m.path.length;) {
    const op = m.path[i++], n = op === 3 ? 0 : op === 2 ? 6 : 2;
    for (let c = 0; c < n; c += 2) { x0 = Math.min(x0, m.path[i + c]); x1 = Math.max(x1, m.path[i + c]); y0 = Math.min(y0, m.path[i + c + 1]); y1 = Math.max(y1, m.path[i + c + 1]); }
    i += n;
  }
  return { x0, y0, x1, y1 };
}

describe("height lines", () => {
  it("draw a ring around a top", () => {
    const lines = contour(hill(21, (x, y) => 10 - Math.hypot(x - 10, y - 10)), 5.5, all);
    expect(lines).toHaveLength(1);
    expect(lines[0].closed).toBe(true);
    for (const [x, y] of lines[0].points) expect(Math.hypot(x - 10, y - 10)).toBeCloseTo(4.5, 0);
  });
  it("go from edge to edge over a slope, in one piece", () => {
    const lines = contour(hill(11, (x) => x), 4.5, all);
    expect(lines).toHaveLength(1);
    expect(lines[0].closed).toBe(false);
    expect(lines[0].points).toHaveLength(11);
    expect(lines[0].points.every(([x]) => x === 4.5)).toBe(true);
  });
  it("keep two tops apart, also over a saddle", () => {
    const lines = contour(hill(31, (x, y) => Math.max(5 - Math.hypot(x - 8, y - 15), 5 - Math.hypot(x - 22, y - 15))), 2.5, all);
    expect(lines.map((l) => l.closed)).toEqual([true, true]);
    expect(contour(hill(2, (x, y) => (x === y ? 1 : 0)), 0.5, all)).toHaveLength(2);
  });
  it("have nothing where it is flat", () => expect(contour(hill(5, () => 3), 3, all)).toHaveLength(0));
  it("know the height between the squares", () => expect(heightAt(hill(9, (x, y) => 2 * x + y), 3.25, 4.5)).toBeCloseTo(11, 5));
  it("come out soft and end where they should", () => {
    const d = soft([[0, 0], [1, 1], [2, 0], [3, 1]], false);
    expect(d.slice(0, 3)).toEqual([MOVE, 0, 0]);
    expect(d.slice(-2)).toEqual([3, 1]);
  });
  it("lose nothing when they are evened out", () => {
    const spike = new Float32Array(400);
    spike[210] = 400;
    for (const spread of [0.8, 3]) expect(blurred(spike, 20, 20, spread, spread, true).reduce((a, b) => a + b, 0)).toBeCloseTo(400, 1);
  });
});

describe.each(PLACES.map((p) => [p.id, p] as const))("%s", (id, place) => {
  const near = load(id, "near"), shape = shapeOf(place.view, near);
  const order = (o: Partial<Order> = {}): Order => ({ view: place.view, motif: "height", palette: PALETTES[0], seed: place.standard, free: false, ...o });

  it("has the length and the climb that is written", () => {
    for (const r of place.routes) {
      const w = walk(near, routePoints(r.id));
      // A long way is drawn with fewer points, which cuts its smallest bends.
      expect(Math.abs(w.at[w.at.length - 1] / 1000 - r.km)).toBeLessThan(place.part ? r.km * 0.04 : 0.5);
      if (r.climb !== undefined) expect(Math.abs(climbOf(w) - r.climb)).toBeLessThan(Math.max(60, r.climb * 0.05));
    }
  });
  it("has ground as far as its lines can be seen", () => {
    const { x, y, scale } = place.view;
    for (let i = 0; i <= 50; i++) for (let j = 0; j <= 56; j++) {
      if (fading(i, j) < 0.1) continue;
      const gx = x + (i - 25) * scale, gy = y - (j - 28) * scale;
      expect(gx).toBeGreaterThanOrEqual(near.west); expect(gx).toBeLessThanOrEqual(near.west + (near.nx - 1) * near.cell);
      expect(gy).toBeGreaterThanOrEqual(near.south); expect(gy).toBeLessThanOrEqual(near.south + (near.ny - 1) * near.cell);
    }
  });
  it("has its whole route in the picture", () => {
    for (const r of place.routes) for (const [x, y] of onPage(place.view, routePoints(r.id))) {
      expect(x).toBeGreaterThan(3); expect(x).toBeLessThan(47); expect(y).toBeGreaterThan(3); expect(y).toBeLessThan(54);
    }
  });
  it("has all three paints in both motifs, and white around them", () => {
    for (const motif of ["height", "splatter"] as const) {
      const { data, width, height } = paint(order({ motif }), shape, 4), seen = new Set<number>();
      for (let i = 0; i < width * height; i++) seen.add(Math.round(data[i * 4] / 40));
      expect(seen.size).toBeGreaterThanOrEqual(4);
      // Paint keeps off the edge of the paper.
      for (let i = 0; i < width; i++) expect(data[i * 4]).toBe(255);
      for (let j = 0; j < height; j++) expect([data[j * width * 4], data[(j * width + width - 1) * 4]]).toEqual([255, 255]);
      for (const corner of [0, width - 1, (height - 1) * width]) expect([...data.slice(corner * 4, corner * 4 + 4)]).toEqual([255, 255, 255, 255]);
    }
  });
  it("has lines that end inside the page, light where the paint is dark", () => {
    const dark = darkness(order(), shape), marks = groundMarks(levels(near, place.view, PAGE, MIDDLE, place.view.step), "#000000", fading, dark), far = reach(marks);
    expect(new Set(marks.map((m) => m.stroke)).size).toBe(2);
    expect(marks.every((m) => m.path.every(Number.isFinite) && m.alpha! > 0 && m.alpha! <= 0.6)).toBe(true);
    expect(far.x0).toBeGreaterThanOrEqual(0); expect(far.x1).toBeLessThanOrEqual(PAGE.w); expect(far.y0).toBeGreaterThanOrEqual(0); expect(far.y1).toBeLessThan(58);
    expect(land(place.view, load(id, "far")).length).toBeGreaterThan(0);
    expect(LAND.w).toBeGreaterThan(PAGE.w);
  });
});

describe("a number", () => {
  const place = PLACES[0], shape = shapeOf(place.view, load(place.id, "near"));
  const of = (seed: number, motif: Order["motif"], perCm = 3) => Buffer.from(paint({ view: place.view, motif, palette: PALETTES[1], seed, free: true }, shape, perCm).data);
  it("always gives the same painting, and another number another one", () => {
    for (const motif of ["height", "splatter"] as const) {
      expect(of(4821, motif).equals(of(4821, motif))).toBe(true);
      expect(of(4821, motif).equals(of(4822, motif))).toBe(false);
    }
  });
  it("gives the same painting large as small", () => {
    const small = of(77, "splatter", 2), large = of(77, "splatter", 6), w = 100;
    let off = 0;
    for (let j = 0; j < 140; j++) for (let i = 0; i < w; i++) off += Math.abs(small[(j * w + i) * 4] - large[((j * 3 + 1) * w * 3 + i * 3 + 1) * 4]);
    expect(off / (w * 140)).toBeLessThan(1);
  });
  it("is known: a change here would paint over what people have saved", () => {
    const roll = dice(4821);
    expect([roll(), roll(), roll()].map((v) => Math.round(v * 1e6))).toMatchInlineSnapshot(`
      [
        281861,
        845876,
        381912,
      ]
    `);
  });
});

describe("the route", () => {
  const line = Array.from({ length: 50 }, (_, i) => [5 + i * 0.5, 20] as const), palette = PALETTES[0];
  const dark = { width: 250, height: 350, is: new Uint8Array(250 * 350).fill(1, 0, 250 * 350) };
  it("can be left out, whole or in dashes of its own length", () => {
    expect(trailMarks(line, "none", palette.trail, palette, null)).toEqual([]);
    expect(trailMarks(line, "line", "#123456", palette, null)[0].stroke).toBe("#123456");
    const [dashes] = trailMarks(line, "dashed", palette.trail, palette, null);
    expect(dashes.path.filter((v, i) => v === MOVE && (i % 3 === 0)).length).toBeGreaterThan(40);
    expect(reach([dashes]).x1).toBeLessThanOrEqual(29.5);
  });
  it("has dashes in the colour of the route, and black ones turn light on dark paint", () => {
    expect(isDark(dark, 10, 10)).toBe(true);
    for (const p of PALETTES) expect(trailMarks(line, "dashed", p.trail, p, null)[0].stroke).toBe(p.trail);
    expect(trailMarks(line, "dashed", palette.trail, palette, dark)[0].stroke).toBe(palette.trail);
    expect(trailMarks(line, "dashed", COAL, palette, null)[0].stroke).toBe(COAL);
    expect(trailMarks(line, "dashed", COAL, palette, dark)[0].stroke).not.toBe(COAL);
    expect(trailMarks(line, "dashed", "#cf9440", palette, dark)[0].stroke).toBe("#cf9440");
  });
});

it("draws the three borders from the point where the parks meet, which is where the route ends", () => {
  const place = PLACES.find((p) => p.id === "treparksmotet")!, borders = bordersOf(place.id), end = routePoints("treparksmotet").at(-1)!;
  expect(borders).toHaveLength(3);
  for (const b of borders) expect(Math.hypot(b[0][0] - end[0], b[0][1] - end[1])).toBeLessThan(5);
  const far = reach(borderMarks(borders.map((b) => onPage(place.view, b)), "#000000", null));
  expect(far.x0).toBeGreaterThan(0); expect(far.x1).toBeLessThan(PAGE.w); expect(far.y1).toBeLessThan(58);
  expect(bordersOf("kebnekaise")).toEqual([]);
});

describe("words", () => {
  const palette = PALETTES[0], words = { title: "Kebnekaise", under: "Västra leden, 8,7 km", own: "" };
  it("take no room when empty, and always leave the credit", () => {
    expect(wording(glyphs, words, palette, "Röse")).toHaveLength(4);
    expect(wording(glyphs, { title: " ", under: "", own: "" }, palette, "")).toHaveLength(1);
  });
  it("stay on the page however long they are, and never run into each other", () => {
    const long = wording(glyphs, { title: "W".repeat(LONGEST.title), under: "W".repeat(LONGEST.under), own: "W".repeat(LONGEST.own) }, palette, "Splatter nr 9999 · Isbjörn");
    for (const m of long) { const r = reach([m]); expect(r.x0).toBeGreaterThan(4.9); expect(r.x1).toBeLessThan(45.1); }
    expect(reach([long[1]]).x1).toBeLessThan(reach([long[2]]).x0);
    expect(reach([long[3]]).x1).toBeLessThan(reach([long[4]]).x0);
  });
  it("can be Swedish, Norwegian and Sámi, and say which letters are missing", () => {
    expect(missing(glyphs, "GALDHØPIGGEN Åre Siŋŋi Čievrračohkka Đ – “hej”")).toEqual([]);
    expect(missing(glyphs, "vi ❤ fjäll")).toEqual(["❤"]);
  });
  it("are kerned", () => expect(textWidth(glyphs, "Vä", { size: 1000, face: "serif" })).toBeLessThan(textWidth(glyphs, "V", { size: 1000, face: "serif" }) + textWidth(glyphs, "ä", { size: 1000, face: "serif" })));
});

describe("the PDF", () => {
  const marks: Mark[] = [...wording(glyphs, { title: "Å", under: "", own: "" }, PALETTES[0], ""), { path: [0, 1, 1, 1, 2, 2], stroke: "#000000", width: 0.1, alpha: 0.42 }];
  const jpeg = { data: new Uint8Array([0xff, 0xd8, 1, 2, 3, 0xff, 0xd9]), width: 2, height: 3 };
  it.each(SIZES)("is one page of $w × $h cm with every object where it says", (size) => {
    const content = pdfContent(marks, PAGE, size, true);
    expect(content).not.toMatch(/NaN|undefined|e-/);
    expect(content.startsWith("q ")).toBe(true);
    expect(content).toContain("/A42 gs");
    const file = Buffer.from(pdfFile(deflateSync(content), size, "Röse – Å", alphas(marks), jpeg)), text = file.toString("latin1");
    const box = text.match(/MediaBox \[0 0 (\S+) (\S+)\]/)!;
    expect((Number(box[1]) / 72) * 2.54).toBeCloseTo(size.w, 1);
    expect((Number(box[2]) / 72) * 2.54).toBeCloseTo(size.h, 1);
    expect(text).toContain("/A42 << /CA 0.42 /ca 0.42 >>");
    const xref = Number(text.match(/startxref\n(\d+)/)![1]), entries = [...text.slice(xref).matchAll(/^(\d{10}) 00000 n/gm)];
    expect(text.slice(xref, xref + 4)).toBe("xref");
    expect(entries).toHaveLength(6);
    entries.forEach((m, i) => expect(text.slice(Number(m[1])).startsWith(`${i + 1} 0 obj`)).toBe(true));
    const start = text.indexOf("stream\n") + 7;
    expect(inflateSync(file.subarray(start, start + Number(text.match(/Length (\d+)/)![1]))).toString()).toBe(content);
  });
  it("has a painting a phone can hold", () => { for (const s of SIZES) expect(s.dots * s.dots * 1.4).toBeLessThan(16_700_000); });
});

it("finds a place with or without its dots, and by what is near it", () => {
  const names = (q: string) => findPlaces(q).map((p) => p.id);
  expect(names("stadjan")).toEqual(["stadjan"]);
  expect(names("Galdhøp")).toEqual(["galdhopiggen"]);
  expect(names("abisko")).toEqual(["kungsleden", "kungsleden-1"]);
  expect(names("hemavan")).toEqual(["kungsleden-4"]);
  expect(names("akka")).toEqual(["treparksmotet"]);
  expect(names("")).toHaveLength(WALL.length);
  expect(names("everest")).toEqual([]);
});

describe("names of peaks", () => {
  it.each(PLACES.map((p) => [p.id, p] as const))("%s: stand on real peaks, and can be read in every palette", (_, place) => {
    const grid = load(place.id, "near"), gone = place.routes.slice(0, 1).map((r) => onPage(place.view, routePoints(r.id)));
    for (const p of place.peaks) {
      // A top is higher than what is around it.
      const around = Array.from({ length: 16 }, (_, i) => heightAt(grid, p.x + Math.cos(i) * place.view.scale * 1.5, p.y + Math.sin(i) * place.view.scale * 1.5));
      expect(heightAt(grid, p.x, p.y), p.name).toBeGreaterThan(around.reduce((a, b) => a + b, 0) / 16);
      expect(missing(glyphs, p.name)).toEqual([]);
    }
    const at = place.peaks.map((p) => ({ name: p.name, at: onPage(place.view, [[p.x, p.y]])[0] }));
    for (const palette of PALETTES) {
      const order: Order = { view: place.view, motif: "height", palette, seed: 1, free: false };
      const marks = nameMarks(glyphs, at, palette.bare ? null : paint(order, shapeOf(place.view, grid), 6), palette, gone);
      const halos = marks.flatMap((m, i) => (m.stroke ? [[m, marks.slice(i + 1).find((n) => n.path === m.path)!] as const] : []));
      expect(halos.length).toBeGreaterThan(1);
      for (const [glow, text] of halos) expect(contrast(glow.stroke!, text.fill!)).toBeGreaterThanOrEqual(5);
      const r = reach(marks);
      expect(r.x0).toBeGreaterThan(1.5);
      expect(r.x1).toBeLessThan(PAGE.w - 1.5);
    }
  });
});
