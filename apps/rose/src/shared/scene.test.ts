import fs from "node:fs";
import path from "node:path";
import { gunzipSync, inflateSync, deflateSync } from "node:zlib";
import { describe, expect, it } from "vitest";
import { MOVE, soft, faded } from "./draw";
import { contour, heightAt, readGrid, type Grid } from "./heights";
import { pdfContent, pdfFile } from "./pdf";
import { findPlaces, grids, PLACES, routePoints, type PlaceId } from "./places";
import { around, LONGEST, PAGE, rows, SIZES } from "./print";
import { climbOf, land, picture, walk } from "./scene";
import { missing, textWidth, type Glyphs } from "./text";

const pub = path.resolve(import.meta.dirname, "../../public");
const glyphs = JSON.parse(fs.readFileSync(path.join(pub, "glyphs.json"), "utf8")) as Glyphs;
const load = (id: PlaceId, part: "near" | "far"): Grid => { const b = gunzipSync(fs.readFileSync(path.join(pub, `places/${id}-${part}.bin.gz`))); return readGrid(grids(id)[part], b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) as ArrayBuffer); };
const hill = (n: number, f: (x: number, y: number) => number): Grid => ({ west: 0, south: 0, cell: 1, nx: n, ny: n, z: Float32Array.from({ length: n * n }, (_, k) => f(k % n, Math.floor(k / n))) });
const all = { x0: 0, y0: 0, x1: 99, y1: 99 };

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
    expect(faded("#000000", 0.5)).toBe("#808080");
  });
});

describe.each(PLACES.map((p) => [p.id, p] as const))("%s", (id, place) => {
  const near = load(id, "near");
  it("has the length and the climb that is written", () => {
    for (const r of place.routes) {
      const w = walk(near, routePoints(r.id));
      expect(w.at[w.at.length - 1] / 1000).toBeCloseTo(r.km, 0);
      expect(Math.abs(climbOf(w) - r.climb)).toBeLessThan(Math.max(60, r.climb * 0.05));
      expect(Math.min(...w.z)).toBeGreaterThan(place.profile.low);
      expect(Math.max(...w.z)).toBeLessThan(place.profile.high);
    }
  });
  it("can be drawn in every way, inside the page", () => {
    for (const r of place.routes) for (const motif of ["map", "lines"] as const) for (const profile of [false, true]) {
      const marks = picture(place, r, motif, profile, near, glyphs);
      expect(marks.length).toBeGreaterThanOrEqual(4);
      for (const m of marks) {
        expect(m.path.every(Number.isFinite)).toBe(true);
        if (m.clip) expect(m.clip.y1).toBeLessThan(PAGE.h);
      }
    }
  });
  it("has ground for the whole map, and around it", () => {
    for (const [v, w, h] of [[place.map, 44, 55], [place.small, 41, 30.5]] as const) {
      expect(near.west).toBeLessThanOrEqual(v.x - (w / 2) * v.scale);
      expect(near.west + (near.nx - 1) * near.cell).toBeGreaterThanOrEqual(v.x + (w / 2) * v.scale);
      expect(near.south).toBeLessThanOrEqual(v.y - (h / 2) * v.scale);
      expect(near.south + (near.ny - 1) * near.cell).toBeGreaterThanOrEqual(v.y + (h / 2) * v.scale);
    }
    expect(land(place, load(id, "far")).length).toBeGreaterThan(0);
  });
});

describe("words", () => {
  const words = { title: "KEBNEKAISE", under: "SVERIGE", own: "", foot: "67° N" };
  it("take no room when empty, and the title stays above the rule", () => {
    const without = rows(glyphs, words), own = rows(glyphs, { ...words, own: "14 juli" });
    expect(without.rows.map((r) => r.key)).toEqual(["foot", "under", "title"]);
    expect(own.rows.find((r) => r.key === "title")!.y).toBeLessThan(without.rows.find((r) => r.key === "title")!.y);
    expect(rows(glyphs, { title: " ", under: "", own: "", foot: "" })).toEqual({ rows: [], rule: null });
  });
  it("are made to fit however long they are", () => {
    for (const r of rows(glyphs, { title: "W".repeat(LONGEST.title), under: "W".repeat(LONGEST.under), own: "W".repeat(LONGEST.own), foot: "W".repeat(LONGEST.foot) }).rows) expect(textWidth(glyphs, r.text, r.style)).toBeLessThanOrEqual(37.001);
  });
  it("can be Swedish, Norwegian and Sámi, and say which letters are missing", () => {
    expect(missing(glyphs, "GALDHØPIGGEN Åre Siŋŋi Čievrračohkka Đ – “hej”")).toEqual([]);
    expect(missing(glyphs, "vi ❤ fjäll")).toEqual(["❤"]);
  });
});

describe("the PDF", () => {
  const marks = around(glyphs, { title: "Å", under: "", own: "", foot: "" });
  it.each(SIZES)("is one page of $w × $h cm with every object where it says", (size) => {
    const content = pdfContent(marks, PAGE, size);
    expect(content).not.toMatch(/NaN|undefined|e-/);
    const file = Buffer.from(pdfFile(deflateSync(content), size, "Röse – Å")), text = file.toString("latin1");
    const box = text.match(/MediaBox \[0 0 (\S+) (\S+)\]/)!;
    expect((Number(box[1]) / 72) * 2.54).toBeCloseTo(size.w, 1);
    expect((Number(box[2]) / 72) * 2.54).toBeCloseTo(size.h, 1);
    const xref = Number(text.match(/startxref\n(\d+)/)![1]);
    expect(text.slice(xref, xref + 4)).toBe("xref");
    [...text.slice(xref).matchAll(/^(\d{10}) 00000 n/gm)].forEach((m, i) => expect(text.slice(Number(m[1])).startsWith(`${i + 1} 0 obj`)).toBe(true));
    const start = text.indexOf("stream\n") + 7;
    expect(inflateSync(file.subarray(start, start + Number(text.match(/Length (\d+)/)![1]))).toString()).toBe(content);
  });
});

it("finds a place with or without its dots, and by what is near it", () => {
  const names = (q: string) => findPlaces(q).map((p) => p.id);
  expect(names("stadjan")).toEqual(["stadjan"]);
  expect(names("Galdhøp")).toEqual(["galdhopiggen"]);
  expect(names("abisko")).toEqual(["kungsleden"]);
  expect(names("")).toHaveLength(4);
  expect(names("everest")).toEqual([]);
});
