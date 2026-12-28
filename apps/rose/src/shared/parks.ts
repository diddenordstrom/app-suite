/** Sweden with its national parks: each in its place, in its true shape when it is large enough to be seen. Made by tools/parks.py. */
import { circle, polyline, type Mark, type Point } from "./draw";
import { edgeAt, edgeOf } from "./edge";
import type { Grid, GridInfo } from "./heights";
import type { Dark } from "./paint";
import type { Palette } from "./palettes";
import type { View } from "./places";
import { groundMarks, levels, MIDDLE, onPage, type Level } from "./scene";
import { PAGE } from "./print";

/** Metres from the middle of the picture; the smallest parks have no shape. */
export interface Park { name: string; x: number; y: number; shape: Point[][] }
export interface Country { grid: GridInfo; outline: Point[][]; parks: Park[] }

export const PARKS_VIEW: View = { x: 0, y: 0, scale: 31500, soft: 3600, calm: 3000, levels: [0, 380, 780], close: 0, step: 200 };
export const PARKS_STANDARD = 22;

/** The country as thin lines: its coast and borders, and its heights inside them. */
export function countryMarks(grid: Grid, palette: Palette, dark: Dark | null): Mark[] {
  const outline = grid.outline ?? [], edge = edgeOf(outline, PARKS_VIEW), strength = palette.bare ? 0.9 : 0.6;
  const coast = outline.map((r): Level => ({ points: onPage(PARKS_VIEW, r), closed: true, heavy: true }));
  return [...groundMarks(levels(grid, PARKS_VIEW, PAGE, MIDDLE, PARKS_VIEW.step), palette.ink, (x, y) => edgeAt(edge, x, y) * 12, dark, strength * 0.8), ...groundMarks(coast, palette.ink, () => 1, dark, strength, 0.022)];
}

/** The smallest that a park is drawn, as a dot, in centimetres from its middle. */
const DOT = 0.2, RIM = "#fffaf3";
export interface Pinned { name: string; at: Point; away: number }
/** The parks on the page, those with least room around them first, and how far out they reach. */
export function pinned(parks: readonly Park[]): Pinned[] {
  const all = parks.map((p) => {
    const at = onPage(PARKS_VIEW, [[p.x, p.y]])[0], far = onPage(PARKS_VIEW, p.shape.flat()).map(([x, y]) => Math.hypot(x - at[0], y - at[1]));
    return { name: p.name, at, away: Math.max(DOT, ...far) };
  });
  // Names are wide and low, so it is those beside each other that crowd.
  const crowd = (p: Pinned) => all.filter((o) => Math.abs(o.at[0] - p.at[0]) < 7.5 && Math.abs(o.at[1] - p.at[1]) < 2.2).length;
  return all.map((p) => ({ p, n: crowd(p) })).sort((a, b) => b.n - a.n).map(({ p }) => p);
}
export function parkMarks(parks: readonly Park[], colour: string): Mark[] {
  const small = pinned(parks).filter((p) => p.away < DOT * 1.6), large = parks.filter((p) => !small.some((s) => s.name === p.name));
  const shapes = large.flatMap((p) => p.shape.map((r) => polyline(onPage(PARKS_VIEW, r), true))), dots = small.map((p) => circle(...p.at, DOT));
  return [...shapes, ...dots].flatMap((path): Mark[] => [{ path, stroke: RIM, width: 0.14, alpha: 0.9 }, { path, fill: colour }]);
}
/** What the names keep off: the outline on the page, with points close enough that none is missed. */
export const coast = (outline: readonly Point[][]): Point[][] => outline.map((ring) => {
  const p = onPage(PARKS_VIEW, ring);
  return p.flatMap(([ax, ay], i) => { const [bx, by] = p[(i + 1) % p.length], n = Math.ceil(Math.hypot(bx - ax, by - ay) / 0.15); return Array.from({ length: n }, (_, k): Point => [ax + ((bx - ax) * k) / n, ay + ((by - ay) * k) / n]); });
});
