/** What is drawn on top of the paint: the lines of the ground, and the way one went. */
import { blurred } from "./blur";
import { circle, polyline, soft, type Mark, type Path, type Point } from "./draw";
import { contour, heightAt, type Grid } from "./heights";
import { isDark, type Dark } from "./paint";
import { COAL, type Palette, type Way } from "./palettes";
import type { View } from "./places";

const clamp01 = (v: number) => Math.min(1, Math.max(0, v));
const ON_DARK = "#f3ece4";

/** The route as evenly spaced points with their heights, and how far each is from the start. */
export interface Walk { points: Point[]; at: number[]; z: number[] }
export function walk(grid: Grid, points: readonly Point[], n = 900): Walk {
  const far = [0];
  for (let i = 1; i < points.length; i++) far.push(far[i - 1] + Math.hypot(points[i][0] - points[i - 1][0], points[i][1] - points[i - 1][1]));
  const total = far[far.length - 1], out: Walk = { points: [], at: [], z: [] };
  for (let k = 0, i = 0; k < n; k++) {
    const d = (total * k) / (n - 1);
    while (i < points.length - 2 && far[i + 1] < d) i++;
    const t = far[i + 1] > far[i] ? clamp01((d - far[i]) / (far[i + 1] - far[i])) : 0;
    const p: Point = [points[i][0] + (points[i + 1][0] - points[i][0]) * t, points[i][1] + (points[i + 1][1] - points[i][1]) * t];
    out.points.push(p);
    out.at.push(d);
    out.z.push(heightAt(grid, p[0], p[1]));
  }
  // The heights are of squares, so a path along a slope wobbles: even it out over a few steps.
  const z = out.z;
  out.z = z.map((_, i) => { let sum = 0, w = 0; for (let k = -6; k <= 6; k++) { const v = z[i + k]; if (v !== undefined) { const g = Math.exp(-(k * k) / 8); sum += v * g; w += g; } } return sum / w; });
  return out;
}
export const climbOf = (w: Walk) => w.z.reduce((sum, v, i) => sum + Math.max(0, i ? v - w.z[i - 1] : 0), 0);

// ---------- the ground ----------
export interface Level { points: Point[]; closed: boolean; heavy: boolean }
/** The height lines within a page of `w` × `h` cm whose point `mid` is the middle of the view. */
export function levels(grid: Grid, view: View, page: { w: number; h: number }, mid: Point, step: number): Level[] {
  const s = view.scale, window = { x0: view.x - mid[0] * s, x1: view.x + (page.w - mid[0]) * s, y0: view.y - (page.h - mid[1]) * s, y1: view.y + mid[1] * s };
  const calm: Grid = { ...grid, z: blurred(grid.z, grid.nx, grid.ny, view.calm / grid.cell, view.calm / grid.cell, false) };
  let low = Infinity, high = -Infinity;
  for (const v of calm.z) { if (v < low) low = v; if (v > high) high = v; }
  const out: Level[] = [];
  for (let n = Math.ceil(low / step); n * step <= high; n++) {
    for (const line of contour(calm, n * step, window)) out.push({ points: line.points.map(([x, y]) => [mid[0] + (x - view.x) / s, mid[1] - (y - view.y) / s]), closed: line.closed, heavy: n % 5 === 0 });
  }
  return out;
}

/** What the lines of the ground are drawn with on a palette. At night they are a little stronger, for light lines on dark paint look thinner than dark ones on light. */
export function linesOn(p: Palette, dark: Dark | null): { ink: string; dark: Dark | null; strength: number; pen: number } {
  if (p.night) return { ink: p.night.pen, dark, strength: p.bare ? 1 : 0.85, pen: 1.16 };
  return { ink: p.ink, dark: p.bare ? null : dark, strength: p.bare ? 0.9 : 0.6, pen: 1 };
}

const BANDS = 10;
/** Levels as marks: `share` says how much of the ink is left at a point, and on dark paint the ink is light. */
export function groundMarks(lines: readonly Level[], ink: string, share: (x: number, y: number) => number, dark: Dark | null, strength = 0.6, pen = 0.032): Mark[] {
  const paths = new Map<string, Path>();
  const kind = ([x, y]: Point) => Math.round(clamp01(share(x, y)) * BANDS) * 2 + (dark && isDark(dark, x, y) ? 1 : 0);
  const add = (points: readonly Point[], closed: boolean, of: number, heavy: boolean) => {
    if (of < 2) return;
    const key = `${of} ${heavy ? 1 : 0}`, all = paths.get(key), d = soft(points, closed);
    if (all) for (const v of d) all.push(v);
    else paths.set(key, d);
  };
  for (const { points, closed, heavy } of lines) {
    const kinds = points.map(kind);
    if (kinds.every((k) => k === kinds[0])) { add(points, closed, kinds[0], heavy); continue; }
    const pts = closed ? [...points, points[0]] : points, ks = closed ? [...kinds, kinds[0]] : kinds;
    for (let i = 0; i < pts.length - 1;) {
      let j = i + 1;
      while (j < pts.length - 1 && ks[j] === ks[i]) j++;
      add(pts.slice(i, j + 1), false, ks[i], heavy);
      i = j;
    }
  }
  return [...paths].map(([key, path]) => {
    const [of, heavy] = key.split(" ").map(Number), onDark = of % 2 === 1;
    return { path, stroke: onDark ? ON_DARK : ink, alpha: (Math.floor(of / 2) / BANDS) * (onDark ? strength * 0.85 : strength), width: heavy ? pen * 2 : pen };
  });
}

/** Lines grow fainter towards the edges of the picture and end before them, never in a straight line. */
export function fading(x: number, y: number): number {
  const wave = 0.05 * Math.sin(x * 0.9 + 2 * Math.sin(y * 0.31)) + 0.05 * Math.sin(y * 0.7 + 2 * Math.sin(x * 0.27)) + 0.03 * Math.sin(x * 2.3 - y * 1.7);
  const share = 1.9 - 1.9 * (Math.abs((x - 25) / 24.5) ** 2.4 + Math.abs((y - 28) / 26.5) ** 2.4) + wave * 1.6;
  // Nothing touches the edge of the paper.
  return Math.min(share, (Math.min(x, 50 - x, y) - 0.5) / 1.6);
}

/** The middle of the picture on a page. */
export const MIDDLE: Point = [25, 28];
export const onPage = (view: View, points: readonly Point[], [mx, my] = MIDDLE): Point[] => points.map(([x, y]) => [mx + (x - view.x) / view.scale, my - (y - view.y) / view.scale]);

/** The route in its colour, or as dashes in the same colour; `big` is how much larger it is drawn. */
export function trailMarks(points: readonly Point[], way: Way, colour: string, palette: Palette, dark: Dark | null, dot = true, big = 1): Mark[] {
  if (way === "none" || points.length < 2) return [];
  const [ex, ey] = points[points.length - 1];
  // Black dashes would be lost on the darkest paint, so there they turn light; at night a whole line does too.
  const black = colour === palette.ink || colour === COAL, tone = (x: number, y: number) => (black && dark && isDark(dark, x, y) ? ON_DARK : colour), last: Mark[] = dot ? [{ path: circle(ex, ey, 0.17 * big), fill: tone(ex, ey) }] : [];
  if (way === "line" && black && palette.night) {
    const parts: Mark[] = [];
    for (let i = 0; i < points.length - 1;) {
      const stroke = tone(...points[i]);
      let j = i + 1;
      while (j < points.length - 1 && tone(...points[j]) === stroke) j++;
      parts.push({ path: polyline(points.slice(i, j + 1)), stroke, width: 0.12 * big });
      i = j;
    }
    return [...parts, ...last];
  }
  if (way === "line") return [{ path: polyline(points), stroke: colour, width: 0.12 * big }, ...(dot ? [{ path: circle(ex, ey, 0.17 * big), fill: colour }] : [])];
  const DASH = 0.19 * big, GAP = 0.33 * big, paths = new Map<string, Path>();
  let left = DASH, on = true, piece: Point[] = [points[0]];
  const end = () => {
    if (on && piece.length > 1) {
      const [mx, my] = piece[Math.floor(piece.length / 2)], key = tone(mx, my), d = polyline(piece), all = paths.get(key);
      if (all) all.push(...d);
      else paths.set(key, d);
    }
  };
  for (let i = 1; i < points.length; i++) {
    let [x, y] = points[i - 1];
    const [tx, ty] = points[i];
    let rest = Math.hypot(tx - x, ty - y);
    while (rest > left) {
      const t = left / rest;
      x += (tx - x) * t;
      y += (ty - y) * t;
      rest -= left;
      piece.push([x, y]);
      end();
      on = !on;
      left = on ? DASH : GAP;
      piece = [[x, y]];
    }
    left -= rest;
    piece.push([tx, ty]);
  }
  end();
  return [...[...paths].map(([stroke, path]) => ({ path, stroke, width: 0.125 * big })), ...last];
}

/** Borders as small dots, fainter towards the edges like the lines of the ground. */
export function borderMarks(borders: readonly (readonly Point[])[], ink: string, dark: Dark | null, big = 1): Mark[] {
  const STEP = 0.36 * big, paths = new Map<string, Path>();
  for (const line of borders) {
    let left = STEP;
    for (let i = 1; i < line.length; i++) {
      const [ax, ay] = line[i - 1], [bx, by] = line[i], long = Math.hypot(bx - ax, by - ay);
      for (; left <= long; left += STEP) {
        const x = ax + ((bx - ax) * left) / long, y = ay + ((by - ay) * left) / long, share = Math.round(clamp01(fading(x, y)) * BANDS);
        if (share < 1) continue;
        const key = `${share} ${dark && isDark(dark, x, y) ? ON_DARK : ink}`, d = circle(x, y, 0.055 * big), all = paths.get(key);
        if (all) all.push(...d);
        else paths.set(key, d);
      }
      left -= long;
    }
  }
  return [...paths].map(([key, path]) => { const [share, fill] = key.split(" "); return { path, fill, alpha: (Number(share) / BANDS) * 0.85 }; });
}

/** The ground around a print, in the scale of its map; the middle of the picture is 80 cm in and 50 cm down. */
export const LAND = { w: 160, h: 100 };
export const LAND_MIDDLE: Point = [80, 50];
export const land = (view: View, grid: Grid): Mark[] => groundMarks(levels(grid, { ...view, calm: grid.cell }, LAND, LAND_MIDDLE, view.step * 2), "#000000", () => 1, null, 1, 0.055);
