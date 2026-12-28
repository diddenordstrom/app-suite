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

const LEFT = 5, RIGHT = 45;
/** The words of a print, all in its lower margin; `note` is what stands across from the credit. */
export function wording(glyphs: Glyphs, words: Words, palette: Palette, note: string, credit = CREDIT): Mark[] {
  const marks: Mark[] = [];
  const put = (text: string, style: TextStyle, y: number, anchor: "start" | "end", fill: string, room: number) => {
    const wide = textWidth(glyphs, text, style);
    if (text.trim()) marks.push(textMark(glyphs, text.trim(), { ...style, size: wide > room ? (style.size * room) / wide : style.size, x: anchor === "start" ? LEFT : RIGHT, y, anchor, fill }));
  };
  // The two rows share a line, and each gets more than half of it when the other is empty.
  const share = words.under.trim() && words.own.trim() ? 19.4 : RIGHT - LEFT;
  put(words.title, { size: 3.2, face: "serif" }, 62.6, "start", palette.ink, RIGHT - LEFT);
  put(words.under, { size: 1.05, face: "sans" }, 64.9, "start", palette.softInk, share);
  put(words.own, { size: 1.25, face: "italic" }, 64.9, "end", palette.softInk, share);
  put(credit, { size: 0.46, face: "sans" }, 67.6, "start", palette.softInk, 24);
  put(note, { size: 0.46, face: "sans" }, 67.6, "end", palette.softInk, 14);
  return marks;
}
