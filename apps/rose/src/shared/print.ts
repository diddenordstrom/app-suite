import type { Mark } from "./draw";
import type { Palette } from "./palettes";
import { textMark, textWidth, type Glyphs, type TextStyle } from "./text";

/** Prints are laid out on 50 × 70 cm and scaled to the paper. */
export const PAGE = { w: 50, h: 70 };
/** `dots` is how wide the painting is in the PDF. The largest stays under what a phone's canvas can hold. */
export const SIZES = [{ id: "21x30", w: 21, h: 30, dots: 2000 }, { id: "50x70", w: 50, h: 70, dots: 2800 }, { id: "70x100", w: 70, h: 100, dots: 3300 }] as const;
export type SizeId = (typeof SIZES)[number]["id"];

export interface Words { title: string; under: string; own: string }
/** As long as still can be read when it has been made to fit. */
export const LONGEST: Record<keyof Words, number> = { title: 28, under: 44, own: 44 };
export const CREDIT = "© OpenStreetMap contributors · Copernicus DEM";

/** Credit and number: there for whoever looks for them, and small on every print. */
export const SMALL_PRINT = 0.46;
/** A capital, as a share of the size of its letters, and the lowest that still can be read, in millimetres. */
const CAPITAL = 0.72, LOWEST = 1.8;
/** How high the smallest words become on paper, when that is too low to be read, and the size to go up to. It is the same for a print that lies. */
export function tooSmall(marks: readonly Mark[], size: { id: SizeId }): { height: number; better: (typeof SIZES)[number] } | null {
  const least = Math.min(...marks.flatMap((m) => (m.letters && m.letters !== SMALL_PRINT ? [m.letters] : [])));
  const on = (s: (typeof SIZES)[number]) => least * Math.min(s.w / PAGE.w, s.h / PAGE.h) * CAPITAL * 10, now = SIZES.findIndex((s) => s.id === size.id);
  if (!Number.isFinite(least) || on(SIZES[now]) >= LOWEST) return null;
  const better = SIZES.slice(now + 1).find((s) => on(s) >= LOWEST) ?? SIZES[SIZES.length - 1];
  return better.id === size.id ? null : { height: on(SIZES[now]), better };
}

const LEFT = 5, RIGHT = 45;
/** Where the words stand: how far right they reach, and how far down each row is. */
export interface Rows { right: number; title: number; size: number; under: number; foot: number; /** How far right the small note stands, when it is further than the words. */ note?: number }
export const ROWS: Rows = { right: RIGHT, title: 62.6, size: 3.2, under: 64.9, foot: 67.6 };
/** The words of a print, all in its lower margin; `note` is what stands across from the credit. */
export function wording(glyphs: Glyphs, words: Words, palette: Palette, note: string, credit = CREDIT, rows = ROWS): Mark[] {
  const marks: Mark[] = [];
  const put = (text: string, style: TextStyle, y: number, anchor: "start" | "end", fill: string, room: number, right = rows.right) => {
    const wide = textWidth(glyphs, text, style);
    if (text.trim()) marks.push(textMark(glyphs, text.trim(), { ...style, size: wide > room ? (style.size * room) / wide : style.size, x: anchor === "start" ? LEFT : right, y, anchor, fill }));
  };
  // The two rows share a line, and each gets more than half of it when the other is empty.
  const share = words.under.trim() && words.own.trim() ? (rows.right - LEFT) / 2 - 0.6 : rows.right - LEFT;
  put(words.title, { size: rows.size, face: "serif" }, rows.title, "start", palette.ink, rows.right - LEFT);
  put(words.under, { size: 1.05, face: "sans" }, rows.under, "start", palette.softInk, share);
  put(words.own, { size: 1.25, face: "italic" }, rows.under, "end", palette.softInk, share);
  put(credit, { size: SMALL_PRINT, face: "sans" }, rows.foot, "start", palette.softInk, 24);
  put(note, { size: SMALL_PRINT, face: "sans" }, rows.foot, "end", palette.softInk, 14, rows.note);
  return marks;
}
