/**
 * Paint, from a number. The same number is the same painting on every screen and at every size: everything is reckoned in
 * centimetres on a page of 50 × 70, and what looks like chance comes from `dice(number)` alone. Runs in a worker.
 */
import { blurred } from "./blur";
import { edgeOf, STANDING, type Frame } from "./edge";
import { heightAt, type Grid } from "./heights";
import type { Point } from "./draw";
import type { Palette } from "./palettes";
import type { View } from "./places";

export type Motif = "height" | "splatter";

/** Chance that can be had again (mulberry32). */
export function dice(seed: number): () => number {
  let a = Math.imul(seed ^ 0x9e3779b9, 0x85ebca6b) >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), a | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// ---------- unevenness: a few fields that repeat, ten squares to a centimetre ----------
const FW = 512, FH = 768, PER_CM = 10;
type Field = Float32Array;

function even(f: Field): Field {
  let sum = 0, square = 0;
  for (const v of f) { sum += v; square += v * v; }
  const mean = sum / f.length, dev = Math.sqrt(square / f.length - mean * mean) || 1;
  for (let i = 0; i < f.length; i++) f[i] = (f[i] - mean) / dev;
  return f;
}
/** Grains spread out by so many squares down and across. */
function grains(seed: number, down: number, across: number): Field {
  const roll = dice(seed), f = new Float32Array(FW * FH);
  for (let i = 0; i < f.length; i++) f[i] = roll() + roll() + roll() - 1.5;
  return even(blurred(f, FW, FH, across, down, true));
}
function mixed(parts: readonly [number, Field][]): Field {
  const out = new Float32Array(FW * FH);
  for (const [share, f] of parts) for (let i = 0; i < out.length; i++) out[i] += f[i] * share;
  return out;
}
interface Fields {
  /** Cloth under the paint: long threads both ways. */
  weave: Field;
  cloud: Field;
  drift: Field;
  ragged: Field;
}
let fields: Fields | null = null;
function unevenness(): Fields {
  return (fields ??= {
    weave: mixed([[0.55, grains(1, 22, 30)], [0.35, grains(2, 3, 26)], [0.3, grains(3, 26, 2.5)], [0.22, grains(4, 0.6, 5)], [0.22, grains(5, 5, 0.6)]]),
    cloud: even(mixed([[1, grains(6, 30, 30)], [0.5, grains(7, 15, 15)]])),
    drift: even(mixed([[1, grains(8, 32, 32)], [0.5, grains(9, 16, 16)], [0.25, grains(10, 8, 8)], [0.125, grains(11, 4, 4)]])),
    ragged: even(mixed([[1, grains(12, 5, 5)], [0.5, grains(13, 2.5, 2.5)], [0.25, grains(14, 1.25, 1.25)]])),
  });
}
/** A field at a place on the page, in centimetres. It starts over at its edges, so any shift will do. */
function at(f: Field, x: number, y: number): number {
  const gx = x * PER_CM, gy = y * PER_CM, i = Math.floor(gx), j = Math.floor(gy), u = gx - i, v = gy - j;
  const a = i & (FW - 1), b = (i + 1) & (FW - 1), c = (((j % FH) + FH) % FH) * FW, d = ((((j + 1) % FH) + FH) % FH) * FW;
  return (f[c + a] * (1 - u) + f[c + b] * u) * (1 - v) + (f[d + a] * (1 - u) + f[d + b] * u) * v;
}

const rgb = (hex: string) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
const clamp01 = (v: number) => (v < 0 ? 0 : v > 1 ? 1 : v);

/** One coat over one point: `c` is what is there already, red, green and blue from 0 to 255, and is changed. */
type Coat = (x: number, y: number, c: Float64Array) => void;

// ---------- splatter: paint that lands where it wants ----------
function splatter(palette: Palette, seed: number): Coat[] {
  const roll = dice(seed), between = (a: number, b: number) => a + (b - a) * roll();
  const { weave, cloud, drift, ragged } = unevenness();
  const sx = between(0, 51), sy = between(0, 76), tx = between(0, 51), ty = between(0, 76), rx = between(0, 51), ry = between(0, 76), turn = between(0, Math.PI * 2);
  // How large, how far from the middle, and how much of it: the lightest is under everything.
  const plan = [[13.8, 1.5, 1], [9.8, 6.5, 1], [6.9, 8, 0.95], [4, 6.5, 0.97]];
  // Where the paint has run to at the point being painted: the same for every coat, so it is worked out once.
  let mx = 0, my = 0;
  const run: Coat = (x, y) => {
    const fine = at(ragged, x + rx, y + ry) * 0.16;
    mx = x + at(drift, x + sx, y + sy) * 1.5 + fine;
    my = y + at(drift, x + tx, y + ty) * 1.5 + fine;
  };
  const coats = plan.map(([size, off, share], k): Coat => {
    const angle = turn + k * 2.4 + between(-0.5, 0.5), px = 24.5 + off * Math.cos(angle) * 0.95, py = 27 + off * Math.sin(angle) * 1.05, paint = rgb(palette.paints[k]);
    const lumps = Array.from({ length: 4 }, (_, n) => {
      const q = between(0, Math.PI * 2), far = n ? size * between(0.15, 0.75) : 0, r = size * (n ? between(0.4, 0.62) : 0.78);
      return [px + far * Math.cos(q), py + far * Math.sin(q), 1.1 / (r * r)];
    });
    // Drops that flew off, most of them tiny and close by.
    const drops: number[][] = [];
    for (let n = Math.floor(between(9, 20)); n > 0; n--) {
      const q = between(0, Math.PI * 2), far = size * (0.95 - Math.log(1 - roll()) * 0.28), r = Math.min(0.05 + ((1 - roll()) ** (-1 / 2.2) - 1) * 0.09, 0.62), long = between(0.85, 1.1);
      const x = px + far * Math.cos(q), y = py + far * Math.sin(q);
      if (x > 1.6 && x < 48.4 && y > 1.6 && y < 53) drops.push([x, y, r, long]);
    }
    const wx = between(0, 51), wy = between(0, 76), cx = between(0, 51), cy = between(0, 76), reach = size * 1.6 + 5;
    return (x, y, c) => {
      const dx = x - px, dy = y - py;
      if (dx * dx + dy * dy > reach * reach && !drops.some((d) => Math.abs(x - d[0]) < 0.8 && Math.abs(y - d[1]) < 0.8)) return;
      let f = 0, gx = 0, gy = 0;
      for (const [lx, ly, tight] of lumps) {
        const ax = mx - lx, ay = my - ly, e = (ax * ax + ay * ay) * tight;
        if (e < 8) { const v = Math.exp(-e); f += v; gx -= 2 * ax * tight * v; gy -= 2 * ay * tight * v; }
      }
      // How far inside the edge this is, in centimetres; outside it is below nought.
      let inside = (f - 0.42) / Math.max(Math.sqrt(gx * gx + gy * gy), 0.02);
      for (const [lx, ly, r, long] of drops) {
        const ax = x - lx, ay = (y - ly) * long;
        if (ax < 0.8 && ax > -0.8 && ay < 0.8 && ay > -0.8) inside = Math.max(inside, r - Math.sqrt(ax * ax + ay * ay));
      }
      if (inside < -0.05) return;
      const cover = clamp01(inside / 0.08 + 0.5) * share;
      // Dried paint: more of it along the edge, uneven inside, and what is under shows through.
      const rim = 0.225 * Math.exp(-(inside * inside) / 0.08);
      const much = Math.min(1.08, Math.max(0, cover * (0.78 + 0.13 * at(cloud, x + cx, y + cy) + 0.066 * at(weave, x + wx, y + wy) + rim)));
      // On dark paper it has to cover what is under it, for there is no light to take away.
      if (palette.night) for (let i = 0; i < 3; i++) c[i] += (paint[i] - c[i]) * Math.min(1, much * 0.92);
      else for (let i = 0; i < 3; i++) c[i] *= Math.max(0, 1 - much * (1 - paint[i] / 255));
    };
  });
  return [run, ...coats];
}

/** How much of the paper a splatter hides at a point of its page, from 0 to nearly 1: what a photo can be seen through. */
export function splatterCover(seed: number): (x: number, y: number) => number {
  const coats = splatter({ paints: ["#000000", "#000000", "#000000", "#000000"] } as unknown as Palette, seed), c = new Float64Array(3);
  return (x, y) => { c.fill(255); for (const coat of coats) coat(x, y, c); return 1 - c[0] / 255; };
}
/** The unevenness that paint has, for edges and cloth on other things than paint; at any place, around 0. */
export function unevenAt(kind: "weave" | "drift" | "ragged", x: number, y: number): number { return at(unevenness()[kind], x, y); }

// ---------- height: the mountain itself, in three shapes ----------
/** Heights on the page, evened out, and sinking towards the edges so that the shapes close by themselves. */
export interface Shape {
  z: Float32Array; steep: Float32Array; page: Frame;
  /** Centimetres to the end of the ground, less than nought outside it. */
  edge?: Float32Array;
  /** Several grounds beside each other: each is then a cut out of a splatter of its own. */
  spots?: readonly { at: Point; w: number; h: number }[];
}
export function shapeOf(v: View, grid: Grid, page: Frame = STANDING): Shape {
  const soft: Grid = { ...grid, z: blurred(grid.z, grid.nx, grid.ny, v.soft / grid.cell, v.soft / grid.cell, false) }, { cloud } = unevenness(), [mx, my] = page.mid;
  const SW = page.w * PER_CM + 1, SH = page.h * PER_CM + 1, z = new Float32Array(SW * SH);
  for (let j = 0; j < SH; j++) {
    for (let i = 0; i < SW; i++) {
      const x = i / PER_CM, y = j / PER_CM, far = Math.sqrt(((x - mx) / 23) ** 2 + ((y - my) / 25.5) ** 2) + at(cloud, x, y) * 0.012;
      z[j * SW + i] = heightAt(soft, v.x + (x - mx) * v.scale, v.y - (y - my) * v.scale) - Math.max(0, far - 0.62) ** 1.6 * v.close;
    }
  }
  const edge = grid.outline && edgeOf(grid.outline.map((r) => r.map(([x, y]) => [mx + (x - v.x) / v.scale, my - (y - v.y) / v.scale] as const)), page);
  return { z, steep: steepness(z, SW, SH), page, ...(edge && { edge }) };
}
function steepness(z: Float32Array, SW: number, SH: number): Float32Array {
  const steep = new Float32Array(SW * SH);
  for (let j = 0; j < SH; j++) {
    for (let i = 0; i < SW; i++) {
      const a = z[j * SW + Math.min(SW - 1, i + 1)] - z[j * SW + Math.max(0, i - 1)], b = z[Math.min(SH - 1, j + 1) * SW + i] - z[Math.max(0, j - 1) * SW + i];
      steep[j * SW + i] = (Math.sqrt(a * a + b * b) * PER_CM) / 2;
    }
  }
  return steep;
}

/** A piece of ground with an outline, somewhere on a page: its middle, metres to a centimetre, and where its two upper shapes begin. */
export interface Piece { grid: Grid; at: Point; scale: number; levels: readonly [number, number] }
export interface Pieces { page: Frame; pieces: readonly Piece[] }
/** The heights of the pieces are told by their own levels, so that one coat fits them all. */
export const PIECE_LEVELS = [0, 400, 800] as const;
export function piecesShape({ page, pieces }: Pieces): Shape {
  const SW = page.w * PER_CM + 1, SH = page.h * PER_CM + 1, z = new Float32Array(SW * SH), rings: Point[][] = [];
  for (const { grid, at: [mx, my], scale, levels: [low, high] } of pieces) {
    const { west, south, cell, nx, ny } = grid, soft: Grid = { ...grid, z: blurred(grid.z, nx, ny, 1.4, 1.4, false) }, per = 400 / (high - low);
    for (let j = Math.max(0, Math.ceil((my - (south + ny * cell) / scale) * PER_CM)); j <= Math.min(SH - 1, (my - south / scale) * PER_CM); j++) for (let i = Math.max(0, Math.ceil((mx + west / scale) * PER_CM)); i <= Math.min(SW - 1, (mx + (west + nx * cell) / scale) * PER_CM); i++) {
      z[j * SW + i] = 400 + (heightAt(soft, (i / PER_CM - mx) * scale, (my - j / PER_CM) * scale) - low) * per;
    }
    for (const r of grid.outline ?? []) rings.push(r.map(([x, y]) => [mx + x / scale, my - y / scale]));
  }
  return { z, steep: steepness(z, SW, SH), page, edge: edgeOf(rings, page), spots: pieces.map(({ grid, at, scale }) => ({ at, w: (grid.nx * grid.cell) / scale, h: (grid.ny * grid.cell) / scale })) };
}

function height(view: View, shape: Shape, palette: Palette, seed: number, free: boolean): Coat[] {
  const roll = dice(seed), between = (a: number, b: number) => a + (b - a) * roll(), { weave } = unevenness(), levels = view.levels, { page } = shape;
  const read = (f: Float32Array, x: number, y: number) => valueAt(f, page, x, y);
  return levels.map((level, k): Coat => {
    const paint = rgb(palette.paints[[0, 2, 3][k]]), wx = between(0, 51), wy = between(0, 76), gap = k ? level - levels[k - 1] : levels[1] - level;
    // One of its own is like a print pulled by hand: each colour a little beside the lines, and more or less of it.
    const line = level + (free ? between(-0.3, 0.3) * gap : 0), sx = free ? between(-0.7, 0.7) : 0, sy = free ? between(-0.7, 0.7) : 0;
    return (x, y, c) => {
      const px = x + sx, py = y + sy, end = shape.edge ? read(shape.edge, px, py) : Infinity, above = shape.edge && !k ? Infinity : read(shape.z, px, py) - line;
      if (above < -40 - gap * 0.2 || end < -0.2) return;
      const n = at(weave, x + wx, y + wy), inside = Math.min(above / Math.max(read(shape.steep, px, py), 1), end) + n * 0.025;
      if (inside < -0.06) return;
      const cover = clamp01(inside / 0.11 + 0.5) * (1 - 0.05 * Math.max(0, n) ** 2);
      for (let i = 0; i < 3; i++) c[i] = c[i] * (1 - cover) + Math.min(255, paint[i] + n * 7) * cover;
    };
  });
}

export interface Order {
  view: View;
  motif: Motif;
  palette: Palette;
  seed: number;
  /** One of its own, not the standard one. */
  free: boolean;
  /** A palette for each of several grounds beside each other; one without paint is left as paper. */
  each?: readonly Palette[];
}
export interface Painting { width: number; height: number; data: Uint8ClampedArray<ArrayBuffer> }

/** How far outside its outline a ground can have paint, when its colours lie beside the lines. Two of them are further apart than twice this. */
const BESIDE = 0.78;
/** How many centimetres of a splatter are seen through a piece. */
const CUT = 26;
/** A value on the squares of a page, evened out between them. */
function valueAt(f: Float32Array, page: Frame, x: number, y: number): number {
  const wide = page.w * PER_CM + 1, gx = Math.min(Math.max(x, 0), page.w - 0.001) * PER_CM, gy = Math.min(Math.max(y, 0), page.h - 0.001) * PER_CM, i = Math.floor(gx), j = Math.floor(gy), u = gx - i, v = gy - j, k = j * wide + i;
  return (f[k] * (1 - u) + f[k + 1] * u) * (1 - v) + (f[k + wide] * (1 - u) + f[k + wide + 1] * u) * v;
}

/** The painting on white, or on the dark paper of a palette at night; `perCm` dots to a centimetre on 50 × 70: red, green, blue and full cover for each dot. */
export function paint(order: Order, shape: Shape, perCm: number): Painting {
  const { page, edge, spots } = shape, splash = order.motif === "splatter", each = spots && order.each, coats = order.palette.bare || each ? [] : splash ? splatter(order.palette, order.seed) : height(order.view, shape, order.palette, order.seed, order.free);
  const width = Math.round(page.w * perCm), high = Math.round(page.h * perCm), data = new Uint8ClampedArray(width * high * 4).fill(255), c = new Float64Array(3), paper = order.palette.night ? rgb(order.palette.night.paper) : [255, 255, 255], [p0, p1, p2] = paper;
  if (order.palette.night) for (let i = 0; i < data.length; i += 4) { data[i] = p0; data[i + 1] = p1; data[i + 2] = p2; }
  if (each && !splash) {
    // The coats of a palette are the same for every ground that has it.
    const made = new Map<Palette, Coat[]>();
    spots.forEach(({ at: [mx, my], w, h }, n) => {
      const palette = each[n];
      if (palette.bare) return;
      const own = made.get(palette) ?? height(order.view, shape, palette, order.seed, order.free), a = w / 2 + BESIDE, b = h / 2 + BESIDE;
      made.set(palette, own);
      for (let j = Math.max(0, Math.floor((my - b) * perCm)); j < Math.min(high, (my + b) * perCm); j++) for (let i = Math.max(0, Math.floor((mx - a) * perCm)); i < Math.min(width, (mx + a) * perCm); i++) {
        c[0] = p0; c[1] = p1; c[2] = p2;
        for (const coat of own) coat((i + 0.5) / perCm, (j + 0.5) / perCm, c);
        for (let q = 0; q < 3; q++) data[(j * width + i) * 4 + q] = c[q];
      }
    });
    return { width, height: high, data };
  }
  if (splash && spots && edge && (each || !order.palette.bare)) {
    spots.forEach(({ at: [mx, my], w, h }, n) => {
      const palette = each?.[n] ?? order.palette;
      if (palette.bare) return;
      const own = splatter(palette, ((order.seed + n * 2417 - 1) % 9999) + 1), k = CUT / Math.max(w, h);
      for (let j = Math.max(0, Math.floor((my - h / 2) * perCm)); j < Math.min(high, (my + h / 2) * perCm); j++) for (let i = Math.max(0, Math.floor((mx - w / 2) * perCm)); i < Math.min(width, (mx + w / 2) * perCm); i++) {
        const x = (i + 0.5) / perCm, y = (j + 0.5) / perCm, inside = clamp01(valueAt(edge, page, x, y) / 0.08 + 0.5), o = (j * width + i) * 4;
        if (!inside) continue;
        c[0] = p0; c[1] = p1; c[2] = p2;
        for (const coat of own) coat(24.5 + (x - mx) * k, 27 + (y - my) * k, c);
        for (let q = 0; q < 3; q++) data[o + q] = paper[q] + (c[q] - paper[q]) * inside;
      }
    });
    return { width, height: high, data };
  }
  // A splatter is made for a page that stands. On one that lies it is a little smaller, around the middle of the picture.
  const lying = splash && page.w > page.h;
  for (let j = 0; j < high; j++) {
    const y = (j + 0.5) / perCm;
    // Below the picture there are only words.
    if (y > page.foot) break;
    for (let i = 0; i < width; i++) {
      c[0] = p0; c[1] = p1; c[2] = p2;
      const x = (i + 0.5) / perCm, o = (j * width + i) * 4;
      if (lying) for (const coat of coats) coat(24.5 + (x - page.mid[0]) * 1.2, 27 + (y - page.mid[1]) * 1.2, c);
      else for (const coat of coats) coat(x, y, c);
      data[o] = c[0];
      data[o + 1] = c[1];
      data[o + 2] = c[2];
    }
  }
  return { width, height: high, data };
}

/** Where the paint is so dark that ink wouldn't show, on squares of a fifth of a centimetre. At night that is all but the summits, or the lines would change back and forth on the paint in the middle. */
export interface Dark { width: number; height: number; is: Uint8Array<ArrayBuffer> }
const DARK_PER_CM = 5;
export function darkness(order: Order, shape: Shape): Dark {
  const { width, height, data } = paint(order, shape, DARK_PER_CM), is = new Uint8Array(width * height), most = order.palette.night ? 140 : 96;
  for (let i = 0; i < is.length; i++) is[i] = data[i * 4] * 0.3 + data[i * 4 + 1] * 0.55 + data[i * 4 + 2] * 0.15 < most ? 1 : 0;
  return { width, height, is };
}
export function isDark(d: Dark, x: number, y: number): boolean {
  const i = Math.min(d.width - 1, Math.max(0, Math.floor(x * DARK_PER_CM))), j = Math.min(d.height - 1, Math.max(0, Math.floor(y * DARK_PER_CM)));
  return d.is[j * d.width + i] === 1;
}
