import { INK, polyline, rect, type Mark } from "./draw";
import { textMark, textWidth, type Glyphs, type TextStyle } from "./text";

/** Prints are laid out on 50 × 70 cm and scaled to the paper. */
export const PAGE = { w: 50, h: 70 };
export const SIZES = [{ id: "21x30", w: 21, h: 30 }, { id: "50x70", w: 50, h: 70 }, { id: "70x100", w: 70, h: 100 }] as const;
export type SizeId = (typeof SIZES)[number]["id"];

export interface Words { title: string; under: string; own: string; foot: string }
/** As long as still can be read when it has been made to fit. */
export const LONGEST: Record<keyof Words, number> = { title: 22, under: 32, own: 48, foot: 48 };
export const CREDIT = "© OpenStreetMap contributors · Copernicus DEM";

const STYLES: Record<keyof Words, TextStyle> = {
  title: { size: 4, weight: 700, spacing: 0.09 },
  under: { size: 1.75, weight: 300, spacing: 0.24 },
  own: { size: 1.15, weight: 500, spacing: 0.05 },
  foot: { size: 0.88, weight: 500, spacing: 0.12 },
};
const WIDEST = 37;

export interface Row { key: keyof Words; text: string; y: number; style: TextStyle }
/** Where each row of words stands, from the bottom up. An empty row takes no room. */
export function rows(glyphs: Glyphs, words: Words): { rows: Row[]; rule: number | null } {
  const out: Row[] = [];
  let y = 65.3;
  const put = (key: keyof Words, step: number) => {
    const text = words[key].trim();
    if (!text) return;
    const style = STYLES[key], wide = textWidth(glyphs, text, style);
    out.push({ key, text, y, style: wide > WIDEST ? { ...style, size: (style.size * WIDEST) / wide } : style });
    y -= step;
  };
  put("foot", 1.8);
  put("own", 2);
  put("under", 2.1);
  const rule = words.title.trim() ? y : null;
  y -= 1.1;
  put("title", 0);
  return { rows: out, rule };
}

/** The frame and the words around a picture. */
export function around(glyphs: Glyphs, words: Words): Mark[] {
  const text = rows(glyphs, words), middle = PAGE.w / 2;
  const marks: Mark[] = [
    { path: rect({ x0: 2.4, y0: 2.4, x1: 47.6, y1: 67.6 }), stroke: INK, width: 0.14 },
    { path: rect({ x0: 2.85, y0: 2.85, x1: 47.15, y1: 67.15 }), stroke: INK, width: 0.04 },
    textMark(glyphs, CREDIT, { x: middle, y: 68.75, size: 0.45, weight: 500, spacing: 0.02, anchor: "middle", fill: "#6f6f6f" }).mark,
  ];
  if (text.rule !== null) marks.push({ path: polyline([[middle - 11, text.rule], [middle + 11, text.rule]]), stroke: INK, width: 0.06 });
  for (const r of text.rows) marks.push(textMark(glyphs, r.text, { ...r.style, x: middle, y: r.y, anchor: "middle" }).mark);
  return marks;
}
