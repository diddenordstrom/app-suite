/** Sweden with its national parks: all on a map of the country, or one by one, each in its own scale. Made by tools/parks.py and tools/parks_sheet.py. */
import { circle, polyline, type Mark, type Point } from "./draw";
import { edgeAt, edgeOf, STANDING, type Frame } from "./edge";
import { readGrid, type Grid, type GridInfo } from "./heights";
import { dice, PIECE_LEVELS, type Dark, type Piece, type Pieces } from "./paint";
import type { Palette } from "./palettes";
import type { View } from "./places";
import { ROWS, type Rows } from "./print";
import { groundMarks, levels, onPage, type Level } from "./scene";
import { textMark, textWidth, type Glyphs, type TextStyle } from "./text";

/** A ring with points close enough that its corners stay when it is drawn softly, and that none is missed when something is to keep off it. */
const dense = (p: readonly Point[]): Point[] => p.flatMap(([ax, ay], i) => { const [bx, by] = p[(i + 1) % p.length], n = Math.max(1, Math.ceil(Math.hypot(bx - ax, by - ay) / 0.15)); return Array.from({ length: n }, (_, k): Point => [ax + ((bx - ax) * k) / n, ay + ((by - ay) * k) / n]); });

// ---------- the map ----------
/** Metres from the middle of the picture; the smallest parks have no shape. */
export interface Park { name: string; x: number; y: number; shape: Point[][] }
export interface Country { grid: GridInfo; outline: Point[][]; parks: Park[] }
/** How a print is laid out: the page, how the ground lies on it, and where the words go. */
export interface Layout { frame: Frame; view: View; rows: Rows }

const VIEW: View = { x: 0, y: 0, scale: 31500, soft: 3600, calm: 3000, levels: [0, 380, 780], close: 0, step: 200 };
export const MAP_STANDING: Layout = { frame: STANDING, view: VIEW, rows: ROWS };
/** The country is as high as the page, and the title stands beside it. */
export const MAP_LYING: Layout = { frame: { w: 70, h: 50, mid: [46.5, 24.3], foot: 50 }, view: { ...VIEW, scale: 35600 }, rows: { right: 34, title: 42.6, size: 2.7, under: 44.9, foot: 47.6, note: 65 } };
export const PARKS_STANDARD = 22;

/** The country as thin lines: its coast and borders, and its heights inside them. */
export function countryMarks(grid: Grid, { frame, view }: Layout, palette: Palette, dark: Dark | null): Mark[] {
  const outline = (grid.outline ?? []).map((r) => dense(onPage(view, r, frame.mid))), edge = edgeOf(outline, frame), strength = palette.bare ? 0.9 : 0.6;
  return [...groundMarks(levels(grid, view, frame, frame.mid, view.step), palette.ink, (x, y) => edgeAt(edge, frame, x, y) * 12, dark, strength * 0.8), ...groundMarks(outline.map((points): Level => ({ points, closed: true, heavy: true })), palette.ink, () => 1, dark, strength, 0.022)];
}

/** The smallest that a park is drawn, as a dot, in centimetres from its middle. */
const DOT = 0.2, RIM = "#fffaf3";
export interface Pinned { name: string; at: Point; away: number }
/** The parks on the page, those with least room around them first, and how far out they reach. */
export function pinned(parks: readonly Park[], { view, frame }: Layout): Pinned[] {
  const all = parks.map((p) => {
    const at = onPage(view, [[p.x, p.y]], frame.mid)[0], far = onPage(view, p.shape.flat(), frame.mid).map(([x, y]) => Math.hypot(x - at[0], y - at[1]));
    return { name: p.name, at, away: Math.max(DOT, ...far) };
  });
  // Names are wide and low, so it is those beside each other that crowd.
  const crowd = (p: Pinned) => all.filter((o) => Math.abs(o.at[0] - p.at[0]) < 7.5 && Math.abs(o.at[1] - p.at[1]) < 2.2).length;
  return all.map((p) => ({ p, n: crowd(p) })).sort((a, b) => b.n - a.n).map(({ p }) => p);
}
export function parkMarks(parks: readonly Park[], layout: Layout, colour: string): Mark[] {
  const small = pinned(parks, layout).filter((p) => p.away < DOT * 1.6), large = parks.filter((p) => !small.some((s) => s.name === p.name));
  const shapes = large.flatMap((p) => p.shape.map((r) => polyline(onPage(layout.view, r, layout.frame.mid), true))), dots = small.map((p) => circle(...p.at, DOT));
  return [...shapes, ...dots].flatMap((path): Mark[] => [{ path, stroke: RIM, width: 0.14, alpha: 0.9 }, { path, fill: colour }]);
}
/** What the names keep off. */
export const coast = (outline: readonly Point[][], { view, frame }: Layout): Point[][] => outline.map((r) => dense(onPage(view, r, frame.mid)));

// ---------- one by one ----------
/** Metres from the middle of the park; from north to south. */
export interface Alone { name: string; year: number; km2: number; grid: GridInfo; levels: [number, number]; step: number; outline: Point[][] }
/** The heights of all of them lie after each other in one file. */
export function readAlone(parks: readonly Alone[], data: ArrayBuffer): Grid[] {
  let from = 0;
  return parks.map((p) => { const long = p.grid.nx * p.grid.ny * 2, grid = readGrid(p.grid, data.slice(from, from + long)); from += long; return { ...grid, outline: p.outline }; });
}

/** Squares for the parks, five more than there are parks' rows need: the title stands in the four that are left. */
export interface Board { frame: Frame; across: number; down: number; left: number; top: number; wide: number; high: number; rows: Rows }
export const BOARD_STANDING: Board = { frame: { w: 50, h: 70, mid: [25, 35], foot: 70 }, across: 5, down: 7, left: 4, top: 2.6, wide: 8.4, high: 9, rows: { right: 36.5, title: 62.2, size: 3, under: 64.5, foot: 67.8, note: 45 } };
export const BOARD_LYING: Board = { frame: { w: 70, h: 50, mid: [35, 25], foot: 50 }, across: 7, down: 5, left: 4, top: 1.9, wide: 8.857, high: 8.9, rows: { right: 38, title: 42.3, size: 2.8, under: 44.5, foot: 47.8, note: 65 } };
/** For the view of the worker, which has none of its own here. */
export const BOARD_VIEW: View = { ...VIEW, levels: PIECE_LEVELS };
const NAME: TextStyle = { size: 0.95, face: "serif" }, FACTS: TextStyle = { size: 0.52, face: "sans" };

/** The parks in rows, and those of the last row to the right of the title. Each fills its square as well as it can. */
export function piecesOf(parks: readonly Alone[], grids: readonly Grid[], board: Board): Pieces {
  const full = board.across * (board.down - 1);
  return { page: board.frame, pieces: parks.map((p, i): Piece => {
    const column = i < full ? i % board.across : board.across - (parks.length - i), row = Math.floor(Math.min(i, full) / board.across);
    const { nx, ny, cell } = p.grid, scale = Math.max((nx * cell) / (board.wide - 1.6), (ny * cell) / (board.high - 2.9));
    return { grid: grids[i], levels: p.levels, scale, at: [board.left + (column + 0.5) * board.wide, board.top + row * board.high + (board.high - 2.3) / 2] };
  }) };
}
export function boardMarks({ page, pieces }: Pieces, parks: readonly Alone[], palettes: readonly Palette[], painted: Dark | null): Mark[] {
  return pieces.flatMap(({ grid, at, scale }, i) => {
    const palette = palettes[i], strength = palette.bare ? 0.9 : 0.6, dark = palette.bare ? null : painted, view: View = { ...VIEW, scale, calm: grid.cell * 1.2 }, outline = (grid.outline ?? []).map((r) => dense(onPage(view, r, at))), edge = edges(outline, page);
    const lines = levels(grid, view, page, at, parks[i].step);
    return [...groundMarks(lines, palette.ink, (x, y) => edge(x, y) * 14, dark, strength * 0.75, 0.017), ...groundMarks(outline.map((points): Level => ({ points, closed: true, heavy: true })), palette.ink, () => 1, dark, strength, 0.024)];
  });
}
/** The end of one piece, reckoned only where it is. */
function edges(rings: readonly Point[][], page: Frame) {
  let x0 = page.w, y0 = page.h, x1 = 0, y1 = 0;
  for (const r of rings) for (const [x, y] of r) { x0 = Math.min(x0, x); y0 = Math.min(y0, y); x1 = Math.max(x1, x); y1 = Math.max(y1, y); }
  x0 = Math.floor(x0) - 1; y0 = Math.floor(y0) - 1;
  const box = { w: Math.ceil(x1) + 1 - x0, h: Math.ceil(y1) + 1 - y0 }, f = edgeOf(rings.map((r) => r.map(([x, y]): Point => [x - x0, y - y0])), box);
  return (x: number, y: number) => (x < x0 || y < y0 || x > x0 + box.w || y > y0 + box.h ? -1 : edgeAt(f, box, x - x0, y - y0));
}
/** A palette for each piece out of `from`: about as many of each, and none beside or above its like when there are enough to choose from. */
export function dealt<T>({ pieces }: Pieces, from: readonly T[], seed: number): T[] {
  const roll = dice(seed), out: T[] = [], used = from.map(() => 0);
  pieces.forEach(({ at: [x, y] }) => {
    const near = pieces.slice(0, out.length).map(({ at: [px, py] }, i) => ({ i, dx: Math.abs(px - x), dy: Math.abs(py - y) })).filter(({ dx, dy }) => dx < 9.5 && dy < 9.5);
    // Beside or above is worst; one across a corner only matters among equals.
    const cost = from.map((p, k) => near.reduce((sum, n) => sum + (out[n.i] === p ? (n.dx < 1 || n.dy < 1 ? 100 : 1.2) : 0), 0) + used[k] + roll() * 0.9), k = cost.indexOf(Math.min(...cost));
    used[k]++;
    out.push(from[k]);
  });
  return out;
}
/** Parks that nobody has been to, among those that have their colours: only lines. */
export const unpainted = (palette: Palette): Palette => ({ ...palette, bare: true });

const DATE: TextStyle = { size: 0.66, face: "italic" };
/** Under the names: what one has written there. With `lines`, those without anything get a line to write it on. */
export function boardDates(glyphs: Glyphs, pieces: Pieces, board: Board, palette: Palette, dates: readonly string[], lines = true): Mark[] {
  return pieces.pieces.flatMap(({ at: [x, y] }, i): Mark | Mark[] => {
    const text = dates[i]?.trim(), foot = y + (board.high - 2.3) / 2, room = board.wide - 0.8;
    if (!text) return !lines ? [] : { path: polyline([[x - 1.7, foot + 1.72], [x + 1.7, foot + 1.72]]), stroke: palette.softInk, width: 0.022, alpha: 0.7 };
    const wide = textWidth(glyphs, text, DATE);
    return textMark(glyphs, text, { ...DATE, size: DATE.size * Math.min(1, room / wide), x: x - Math.min(wide, room) / 2, y: foot + 1.58, anchor: "start", fill: palette.ink });
  });
}
/** Their names in the middle under each, with what `facts` says of it. */
export function boardNames(glyphs: Glyphs, parks: readonly Alone[], pieces: Pieces, board: Board, palette: Palette, facts: ((p: Alone, i: number) => string | null) | null): Mark[] {
  return parks.flatMap((p, i) => {
    const [x, y] = pieces.pieces[i].at, said = facts?.(p, i), foot = y + (board.high - 2.3) / 2, put = (text: string, style: TextStyle, down: number, fill: string) => {
      const wide = textWidth(glyphs, text, style), size = style.size * Math.min(1, (board.wide - 0.4) / wide);
      return textMark(glyphs, text, { ...style, size, x: x - Math.min(wide, board.wide - 0.4) / 2, y: foot + down, anchor: "start", fill });
    };
    return [put(p.name, NAME, 0.72, palette.ink), ...(said ? [put(said, FACTS, 1.5, palette.softInk)] : [])];
  });
}
