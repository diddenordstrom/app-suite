import { CLOSE, CURVE, LINE, MOVE, type Mark, type Path } from "./draw";

export type Face = "serif" | "italic" | "sans";
/** For each letter how wide it is and its outline, and for pairs how much closer they stand, all in thousandths. Made by tools/glyphs.py. */
export type Glyphs = Record<Face, { letters: Record<string, [number, string]>; kern: Record<string, number> }>;

export interface TextStyle { size: number; face: Face }
export interface TextSpot extends TextStyle { x: number; y: number; anchor: "start" | "end"; fill: string }

/** The letters that are there, each with the distance to the next. */
function set(glyphs: Glyphs, text: string, face: Face) {
  const { letters, kern } = glyphs[face], known = [...text.normalize("NFC")].filter((c) => letters[c]);
  return known.map((c, i) => ({ wide: letters[c][0] + (kern[c + (known[i + 1] ?? "")] ?? 0), outline: letters[c][1] }));
}
export const textWidth = (glyphs: Glyphs, text: string, { size, face }: TextStyle) => (set(glyphs, text, face).reduce((sum, l) => sum + l.wide, 0) / 1000) * size;
/** Letters the fonts haven't got, which are left out of a print (emoji, other alphabets). */
export const missing = (glyphs: Glyphs, text: string) => [...new Set([...text.normalize("NFC")].filter((c) => !glyphs.serif.letters[c]))];

const ops: Record<string, number> = { M: MOVE, L: LINE, C: CURVE, Z: CLOSE };
export function textMark(glyphs: Glyphs, text: string, spot: TextSpot): Mark {
  const k = spot.size / 1000, path: Path = [];
  let along = spot.x - (spot.anchor === "end" ? textWidth(glyphs, text, spot) : 0);
  for (const { wide, outline } of set(glyphs, text, spot.face)) {
    for (const [, op, numbers] of outline.matchAll(/([MLCZ])([^MLCZ]*)/g)) {
      path.push(ops[op]);
      if (!numbers) continue;
      const v = numbers.split(" ").map(Number);
      for (let i = 0; i < v.length; i += 2) path.push(along + v[i] * k, spot.y - v[i + 1] * k);
    }
    along += wide * k;
  }
  return { path, fill: spot.fill, letters: spot.size };
}
