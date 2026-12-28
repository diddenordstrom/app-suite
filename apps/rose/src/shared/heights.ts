import type { Point } from "./draw";

/** Heights in metres on squares, from south-west. Made by tools/places.py. */
export interface GridInfo { west: number; south: number; cell: number; nx: number; ny: number }
export interface Grid extends GridInfo { z: Float32Array; /** Where the ground ends, when the picture is of a whole country: rings, those inside another are holes. */ outline?: readonly (readonly Point[])[] }

/** Undoes what tools/places.py did: a row's first height, then the steps, in decimetres. */
export function readGrid(info: GridInfo, data: ArrayBuffer): Grid {
  const { nx, ny } = info;
  if (data.byteLength !== nx * ny * 2) throw new Error("the heights don't fit the grid");
  const view = new DataView(data);
  const z = new Float32Array(nx * ny);
  for (let j = 0; j < ny; j++) {
    let dm = 0;
    for (let i = 0; i < nx; i++) {
      dm += view.getInt16((j * nx + i) * 2, true);
      z[j * nx + i] = dm / 10;
    }
  }
  return { ...info, z };
}

const clamp = (v: number, lo: number, hi: number) => (v < lo ? lo : v > hi ? hi : v);
/** The height at a place, evened out between the squares. Outside the grid it is that of the edge. */
export function heightAt(g: Grid, x: number, y: number): number {
  const cx = clamp((x - g.west) / g.cell, 0, g.nx - 1), cy = clamp((y - g.south) / g.cell, 0, g.ny - 1);
  const i = Math.min(Math.floor(cx), g.nx - 2), j = Math.min(Math.floor(cy), g.ny - 2);
  const at = (a: number, b: number) => g.z[clamp(b, 0, g.ny - 1) * g.nx + clamp(a, 0, g.nx - 1)];
  const curve = (p: number, q: number, r: number, s: number, t: number) => q + (t / 2) * (r - p + t * (2 * p - 5 * q + 4 * r - s + t * (3 * (q - r) + s - p)));
  const row = (b: number) => curve(at(i - 1, b), at(i, b), at(i + 1, b), at(i + 2, b), cx - i);
  return curve(row(j - 1), row(j), row(j + 1), row(j + 2), cy - j);
}

export interface Line { points: Point[]; closed: boolean }

/** The lines at one height within a window of the ground (marching squares, joined from edge to edge). */
export function contour(g: Grid, level: number, window: { x0: number; y0: number; x1: number; y1: number }): Line[] {
  const { nx, z } = g;
  const i0 = clamp(Math.floor((window.x0 - g.west) / g.cell), 0, nx - 2), i1 = clamp(Math.ceil((window.x1 - g.west) / g.cell), 1, nx - 1);
  const j0 = clamp(Math.floor((window.y0 - g.south) / g.cell), 0, g.ny - 2), j1 = clamp(Math.ceil((window.y1 - g.south) / g.cell), 1, g.ny - 1);
  // An edge is the square's corner times two, plus one for the edge going north. Each has at most two neighbours on a line.
  const next = new Map<number, [number, number]>();
  const link = (a: number, b: number) => { const e = next.get(a); if (e) e[1] = b; else next.set(a, [b, -1]); };
  const join = (a: number, b: number) => { link(a, b); link(b, a); };
  for (let j = j0; j < j1; j++) {
    for (let i = i0; i < i1; i++) {
      const k = j * nx + i;
      const a = z[k] >= level, b = z[k + 1] >= level, c = z[k + nx + 1] >= level, d = z[k + nx] >= level;
      if (a === b && b === c && c === d) continue;
      const south = k * 2, west = k * 2 + 1, east = (k + 1) * 2 + 1, north = (k + nx) * 2;
      if (a === c && b === d) {
        // A saddle: the middle says which corners belong together.
        const middle = (z[k] + z[k + 1] + z[k + nx] + z[k + nx + 1]) / 4 >= level;
        if (middle === a) { join(south, east); join(west, north); } else { join(south, west); join(east, north); }
      } else {
        const cut = [a !== b ? south : -1, b !== c ? east : -1, c !== d ? north : -1, d !== a ? west : -1].filter((e) => e >= 0);
        join(cut[0], cut[1]);
      }
    }
  }
  const point = (edge: number): Point => {
    const k = edge >> 1, up = edge & 1, i = k % nx, j = (k - i) / nx, from = z[k], to = z[up ? k + nx : k + 1];
    const t = (level - from) / (to - from);
    return [g.west + (i + (up ? 0 : t)) * g.cell, g.south + (j + (up ? t : 0)) * g.cell];
  };
  const lines: Line[] = [], used = new Set<number>();
  const follow = (start: number) => {
    if (used.has(start)) return;
    const points = [point(start)];
    let before = -1, at = start, closed: boolean;
    used.add(start);
    for (;;) {
      const [p, q] = next.get(at)!;
      const to = p !== before ? p : q;
      closed = to === start;
      if (to < 0 || used.has(to)) break;
      points.push(point(to));
      used.add(to);
      before = at;
      at = to;
    }
    if (points.length > 1) lines.push({ points, closed });
  };
  for (const [edge, e] of next) if (e[1] < 0) follow(edge);
  for (const edge of next.keys()) follow(edge);
  return lines;
}
