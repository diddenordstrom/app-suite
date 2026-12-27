/** The picture on a print: the ground from above or as lines, the route, and the route from the side. */
import { circle, faded, INK, LINE, MOVE, PAPER, polyline, rect, soft, TRAIL, triangle, type Box, type Mark, type Path, type Point } from "./draw";
import { contour, heightAt, type Grid } from "./heights";
import { routePoints, toGround, type Motif, type Place, type Route } from "./places";
import { textMark, type Glyphs } from "./text";

const TRAIL_WIDTH = 0.14;
const clamp01 = (v: number) => Math.min(1, Math.max(0, v));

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

function ends(place: Place, points: readonly Point[]): Mark[] {
  const [x0, y0] = points[0], [x1, y1] = points[points.length - 1];
  const ring = (x: number, y: number): Mark => ({ path: circle(x, y, 0.2), fill: PAPER, stroke: TRAIL, width: 0.1 });
  return [ring(x0, y0), place.peak ? { path: triangle(x1, y1, 0.38), fill: TRAIL, stroke: PAPER, width: 0.08 } : ring(x1, y1)];
}

/** Lines at even heights within `box`. With `fade`, they grow lighter from its first to its second y and end there. */
export function ground(grid: Grid, box: Box, view: { x: number; y: number; scale: number }, [thin, heavy]: readonly [number, number], pen = 0.016, fade?: readonly [number, number]): Mark[] {
  const mx = (box.x0 + box.x1) / 2, my = (box.y0 + box.y1) / 2, s = view.scale;
  const window = { x0: view.x + (box.x0 - mx) * s, x1: view.x + (box.x1 - mx) * s, y0: view.y - (box.y1 - my) * s, y1: view.y - (box.y0 - my) * s };
  const page = ([x, y]: Point): Point => [mx + (x - view.x) / s, my - (y - view.y) / s];
  let low = Infinity, high = -Infinity;
  for (const v of grid.z) { if (v < low) low = v; if (v > high) high = v; }
  const BANDS = 16;
  const band = (y: number) => (fade ? Math.round(clamp01((fade[1] - y) / (fade[1] - fade[0])) ** 0.8 * BANDS) : BANDS);
  const paths = new Map<string, Path>();
  const add = (d: Path, share: number, wide: boolean) => {
    if (share <= 0) return;
    const key = `${share} ${wide ? 1 : 0}`, all = paths.get(key);
    if (all) for (const v of d) all.push(v); else paths.set(key, d.slice());
  };
  for (let level = Math.ceil(low / thin) * thin; level <= high; level += thin) {
    const wide = level % heavy === 0;
    for (const line of contour(grid, level, window)) {
      const pts = line.points.map(page), bands = pts.map((p) => band(p[1]));
      if (bands.every((b) => b === bands[0])) { add(soft(pts, line.closed), bands[0], wide); continue; }
      if (line.closed) { pts.push(pts[0]); bands.push(bands[0]); }
      for (let i = 0; i < pts.length - 1;) {
        let j = i + 1;
        while (j < pts.length - 1 && bands[j] === bands[i]) j++;
        add(soft(pts.slice(i, j + 1), false), bands[i], wide);
        i = j;
      }
    }
  }
  return [...paths].map(([key, path]) => { const [share, wide] = key.split(" ").map(Number); return { path, stroke: faded(INK, share / BANDS), width: wide ? pen * 2.6 : pen, clip: box }; });
}

function fromAbove(place: Place, grid: Grid, route: Walk, box: Box, view: Place["map"], pen: number, fade?: readonly [number, number]): Mark[] {
  const mx = (box.x0 + box.x1) / 2, my = (box.y0 + box.y1) / 2;
  const trail = route.points.map(([x, y]): Point => [mx + (x - view.x) / view.scale, my - (y - view.y) / view.scale]);
  return [...ground(grid, box, view, place.steps, pen, fade), { path: polyline(trail), stroke: TRAIL, width: TRAIL_WIDTH }, ...ends(place, trail)];
}

/** The ground as lines from west to east, one behind the other; what a nearer one hides is left out. */
function asLines(place: Place, grid: Grid, route: Walk, bottom: number, top: number, lift = 1, rows = place.lines.rows): Mark[] {
  const v = place.lines, x0 = 5, x1 = 45, n = 640, k = (20 / v.half) * v.lift * lift;
  const xs = Array.from({ length: n }, (_, i) => x0 + ((x1 - x0) * i) / (n - 1));
  const ease = (x: number) => { const t = clamp01(Math.min(x - x0, x1 - x) / 6.4); return t * t * (3 - 2 * t); };
  const row = (y: number) => bottom - ((y - v.near) / (v.far - v.near)) * (bottom - top);
  // The highest any line so far has come at each x (y grows downwards, so the smallest).
  const sky = new Float64Array(n).fill(Infinity), skies: { y: number; sky: Float64Array }[] = [];
  const path: Path = [];
  for (let r = 0; r < rows; r++) {
    const y = v.near + ((v.far - v.near) * r) / (rows - 1);
    let drawing = false;
    xs.forEach((x, i) => {
      const h = row(y) - (heightAt(grid, v.x + ((x - 25) / 20) * v.half, y) - v.base) * k * ease(x);
      const seen = h <= sky[i];
      if (seen) { path.push(drawing ? LINE : MOVE, x, h); sky[i] = h; }
      drawing = seen;
    });
    skies.push({ y, sky: sky.slice() });
  }
  const trail = route.points.map(([x, y], i): Point => { const px = 25 + ((x - v.x) / v.half) * 20; return [px, row(y) - (route.z[i] - v.base) * k * ease(px) - 0.05]; });
  const slack = (v.far - v.near) / 170;
  let shown: Point[] = [];
  const pieces = [shown];
  trail.forEach((p, i) => {
    const y = route.points[i][1] - slack;
    let near = -1;
    while (near + 1 < skies.length && skies[near + 1].y < y) near++;
    const at = Math.round(((p[0] - x0) / (x1 - x0)) * (n - 1));
    if (near < 0 || p[1] <= skies[near].sky[Math.min(n - 1, Math.max(0, at))] + 0.08) shown.push(p); else if (shown.length) pieces.push((shown = []));
  });
  const marked = ends(place, place.peak ? [...trail.slice(0, -1), [trail[trail.length - 1][0], trail[trail.length - 1][1] - 0.4]] : trail);
  return [{ path, stroke: INK, width: 0.036 }, ...pieces.filter((p) => p.length > 1).map((p) => ({ path: polyline(p), stroke: TRAIL, width: TRAIL_WIDTH })), ...marked];
}

function fromTheSide(place: Place, route: Route, w: Walk, glyphs: Glyphs): Mark[] {
  const { low, high, step, tilt } = place.profile, x0 = 6.5, x1 = tilt ? 42 : 43.5, bottom = 20, top = 9.5;
  const total = w.at[w.at.length - 1], n = w.at.length;
  const px = (i: number) => x0 + (w.at[i] / total) * (x1 - x0), py = (z: number) => bottom - ((z - low) / (high - low)) * (bottom - top);
  const shade: Path = [];
  for (let level = low; level < high; level += step) {
    let from = -1;
    for (let i = 0; i <= n; i++) {
      const under = i < n && w.z[i] >= level;
      if (under && from < 0) from = i;
      if (!under && from >= 0) { if (i - 1 > from) shade.push(MOVE, px(from), py(level), LINE, px(i - 1), py(level)); from = -1; }
    }
  }
  const marks: Mark[] = [{ path: shade, stroke: INK, width: 0.02 }, { path: polyline(w.z.map((z, i): Point => [px(i), py(z)])), stroke: TRAIL, width: TRAIL_WIDTH }];
  const size = 0.53;
  for (const spot of route.spots) {
    const goal = Array.isArray(spot.at) ? toGround(place.id, spot.at as [number, number]) : null;
    const i = spot.at === "start" ? 0 : spot.at === "end" ? n - 1 : w.points.reduce((best, p, k) => (Math.hypot(p[0] - goal![0], p[1] - goal![1]) < Math.hypot(w.points[best][0] - goal![0], w.points[best][1] - goal![1]) ? k : best), 0);
    const x = px(i), y = py(w.z[i]), summit = place.peak && spot.at === "end";
    marks.push(summit ? { path: triangle(x, y - 0.45, 0.36), fill: TRAIL } : { path: circle(x, y, 0.17), fill: PAPER, stroke: TRAIL, width: 0.09 });
    const label = { size, weight: 500 as const, spacing: 0.02 };
    if (spot.below) {
      const word = textMark(glyphs, spot.name, { ...label, x: x + 0.8, y: y + 1.5, anchor: "start" });
      marks.push({ path: rect({ x0: x + 0.65, y0: y + 0.95, x1: x + 0.95 + word.width, y1: y + 1.67 }), fill: PAPER }, word.mark);
    } else {
      marks.push(textMark(glyphs, spot.name, { ...label, x: x + (tilt ? 0.1 : 0), y: y - (summit ? 1.3 : tilt ? 0.55 : 0.9), anchor: tilt || spot.at === "start" ? "start" : "end", angle: tilt ? -40 : 0 }).mark);
    }
  }
  return marks;
}

/** The whole picture, without words and frame, on a page of 50 × 70 cm. */
export function picture(place: Place, route: Route, motif: Motif, profile: boolean, grid: Grid, glyphs: Glyphs): Mark[] {
  const w = walk(grid, routePoints(route.id));
  const side = profile ? fromTheSide(place, route, w, glyphs) : [];
  if (motif === "lines") return [...side, ...(profile ? asLines(place, grid, w, 53, 31.5, 0.62, 62) : asLines(place, grid, w, 53, 17))];
  if (profile) return [...side, ...fromAbove(place, grid, w, { x0: 4.5, y0: 24, x1: 45.5, y1: 53.5 }, place.small, 0.0135)];
  return fromAbove(place, grid, w, { x0: 3, y0: 3, x1: 47, y1: 58 }, place.map, 0.016, [48, 56]);
}

/** The ground around a print, in the scale of its map: 160 × 100 cm with the map's middle in its own. */
export const LAND = { w: 160, h: 100 };
export const land = (place: Place, grid: Grid): Mark[] => ground(grid, { x0: 0, y0: 0, x1: LAND.w, y1: LAND.h }, place.map, [place.steps[0] * (place.peak ? 2.5 : 2), place.steps[1] * (place.peak ? 2 : 2)], 0.05);
