/** Two, three or four small prints on one page, in the order they were walked. */
import { CLOSE, CURVE, type Mark, type Path } from "./draw";
import type { Painting } from "./paint";
import type { Palette } from "./palettes";
import { CREDIT, PAGE, SMALL_PRINT } from "./print";
import { MIDDLE } from "./scene";
import { textMark, textWidth, type Glyphs, type TextStyle } from "./text";

export const FEWEST = 2, MOST = 4;

/** Where a small print goes: the middle of its picture, its size against a whole page, and its words. */
export interface Spot { x: number; y: number; s: number; words: { x: number; y: number; anchor: "start" | "end"; room: number; size: number } }
const left = (y: number, room: number, size: number) => ({ x: 5, y, anchor: "start" as const, room, size }), right = (y: number, room: number, size: number) => ({ x: 45, y, anchor: "end" as const, room, size });
const LAYOUTS: Record<number, readonly Spot[]> = {
  // Two large ones and three smaller ones go from side to side, with their words in the room beside them.
  2: [{ x: 17.6, y: 16.2, s: 0.54, words: right(14, 13.4, 2) }, { x: 32.4, y: 44, s: 0.54, words: left(47, 13.4, 2) }],
  3: [{ x: 15, y: 12.8, s: 0.43, words: right(12.4, 18.6, 1.9) }, { x: 35, y: 30.8, s: 0.43, words: left(30.4, 18.6, 1.9) }, { x: 15, y: 48.8, s: 0.43, words: right(48.4, 18.6, 1.9) }],
  // Four stand in a square, each with its words under it.
  4: [[14, 12.6], [36, 12.6], [14, 41], [36, 41]].map(([x, y]) => ({ x, y, s: 0.41, words: { x: x < 25 ? 5 : 27, y: y + 13.2, anchor: "start" as const, room: 18, size: 1.5 } })),
};
export const spotsFor = (count: number): readonly Spot[] => LAYOUTS[Math.min(MOST, Math.max(FEWEST, count))];

/** How much larger lines and names are drawn in a small print, so that they don't grow as small as it does. */
export const bolder = (s: number) => 1 / s ** 0.8;
export const namesUp = (s: number) => 0.72 / s;
/** Fewer height lines, for there is less room for them. */
export const sparser = (s: number) => (s < 0.5 ? 1.5 : 1.25);

/** Marks of a whole page, moved to where the small one is. */
export function moved(marks: readonly Mark[], { x, y, s }: Spot): Mark[] {
  const dx = x - MIDDLE[0] * s, dy = y - MIDDLE[1] * s;
  return marks.map((m) => {
    const path: Path = new Array<number>(m.path.length);
    for (let i = 0; i < m.path.length;) {
      const op = (path[i] = m.path[i]);
      i++;
      for (let n = op === CLOSE ? 0 : op === CURVE ? 3 : 1; n > 0; n--) { path[i] = m.path[i] * s + dx; path[i + 1] = m.path[i + 1] * s + dy; i += 2; }
    }
    return { ...m, path, ...(m.width !== undefined && { width: m.width * s }), ...(m.letters !== undefined && { letters: m.letters * s }) };
  });
}

/** One painting of them all, `perCm` dots to a centimetre; each small one has been painted with `perCm * s`. */
export function together(parts: readonly { painting: Painting; spot: Spot }[], perCm: number, /** At night, when what is painted is laid on dark paper. */ paper?: string): Painting {
  const width = Math.round(PAGE.w * perCm), height = Math.round(PAGE.h * perCm), data = new Uint8ClampedArray(width * height * 4).fill(255), under = paper ? [1, 3, 5].map((i) => parseInt(paper.slice(i, i + 2), 16)) : null;
  if (under) for (let i = 0; i < data.length; i += 4) for (let c = 0; c < 3; c++) data[i + c] = under[c];
  for (const { painting: p, spot } of parts) {
    const left = Math.round((spot.x - MIDDLE[0] * spot.s) * perCm), top = Math.round((spot.y - MIDDLE[1] * spot.s) * perCm);
    for (let j = Math.max(0, -top); j < Math.min(p.height, height - top); j++) for (let i = Math.max(0, -left); i < Math.min(p.width, width - left); i++) {
      const from = (j * p.width + i) * 4, to = ((j + top) * width + i + left) * 4;
      // White paper stays white, and where two meet both show through.
      if (under) for (let c = 0; c < 3; c++) data[to + c] += p.data[from + c] - under[c];
      else for (let c = 0; c < 3; c++) if (p.data[from + c] !== 255) data[to + c] = (data[to + c] * p.data[from + c]) / 255;
    }
  }
  return { width, height, data };
}

export interface Lines { name: string; under: string; /** A date, or what one likes. */ own: string; palette: Palette }
export function severalWords(glyphs: Glyphs, title: string, under: string, each: readonly Lines[], note: string): Mark[] {
  const marks: Mark[] = [], main = each[0].palette;
  const put = (text: string, style: TextStyle, x: number, y: number, anchor: "start" | "end", fill: string, room: number) => {
    const wide = textWidth(glyphs, text.trim(), style);
    if (text.trim()) marks.push(textMark(glyphs, text.trim(), { ...style, size: wide > room ? (style.size * room) / wide : style.size, x, y, anchor, fill }));
  };
  const spots = spotsFor(each.length);
  each.forEach((l, i) => {
    const { x, y, anchor, room, size } = spots[i].words, big: TextStyle = { size, face: "serif" };
    // "From – to" goes on two rows where it is too long for one.
    const parts = l.name.split(" – "), rows = parts.length === 2 && textWidth(glyphs, l.name, big) > room ? [`${parts[0]} –`, parts[1]] : [l.name], up = each.length < 4 ? (rows.length - 1) * size * 1.1 : 0;
    if (each.length < 4) put(l.own, { size: 0.95, face: "italic" }, x, y - up - size - 0.45, anchor, l.palette.softInk, room);
    rows.forEach((r, k) => put(r, big, x, y - up + k * size * 1.1, anchor, l.palette.ink, room));
    const below = y - up + (rows.length - 1) * size * 1.1 + 1.5;
    put(l.under, { size: 0.82, face: "sans" }, x, below, anchor, l.palette.softInk, room);
    if (each.length === 4) put(l.own, { size: 0.9, face: "italic" }, x, below + 1.3, anchor, l.palette.softInk, room);
  });
  put(title, { size: 3, face: "serif" }, 5, 63.2, "start", main.ink, 40);
  put(under, { size: 1.05, face: "sans" }, 5, 65.3, "start", main.softInk, 40);
  put(CREDIT, { size: SMALL_PRINT, face: "sans" }, 5, 67.6, "start", main.softInk, 24);
  put(note, { size: SMALL_PRINT, face: "sans" }, 45, 67.6, "end", main.softInk, 14);
  return marks;
}
