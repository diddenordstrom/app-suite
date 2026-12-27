import { CLOSE, CURVE, INK, LINE, MOVE, type Mark, type Path } from "./draw";

export type Weight = 300 | 500 | 700;
/** For each weight and letter: how wide it is and its outline, in thousandths. Made by tools/glyphs.py. */
export type Glyphs = Record<`${Weight}`, Record<string, [number, string]>>;

export interface TextStyle { size: number; weight: Weight; /** Extra room after each letter, as a share of the size. */ spacing: number }
export interface TextSpot extends TextStyle { x: number; y: number; anchor: "start" | "middle" | "end"; /** Degrees, clockwise. */ angle?: number; fill?: string }

const letters = (glyphs: Glyphs, text: string, weight: Weight) => [...text.normalize("NFC")].map((c) => glyphs[weight][c]).filter((g) => g !== undefined);
export function textWidth(glyphs: Glyphs, text: string, { size, weight, spacing }: TextStyle): number {
  const all = letters(glyphs, text, weight);
  return all.reduce((sum, g) => sum + (g[0] / 1000 + spacing) * size, 0) - (all.length ? spacing * size : 0);
}
/** Letters the font hasn't got, which are left out of a print (emoji, other alphabets). */
export const missing = (glyphs: Glyphs, text: string) => [...new Set([...text.normalize("NFC")].filter((c) => !glyphs[500][c]))];

const ops: Record<string, number> = { M: MOVE, L: LINE, C: CURVE, Z: CLOSE };
export function textMark(glyphs: Glyphs, text: string, spot: TextSpot): { mark: Mark; width: number } {
  const width = textWidth(glyphs, text, spot), k = spot.size / 1000, turn = ((spot.angle ?? 0) * Math.PI) / 180, cos = Math.cos(turn), sin = Math.sin(turn);
  let along = spot.anchor === "start" ? 0 : spot.anchor === "end" ? -width : -width / 2;
  const path: Path = [];
  for (const [wide, outline] of letters(glyphs, text, spot.weight)) {
    for (const [, op, numbers] of outline.matchAll(/([MLCZ])([^MLCZ]*)/g)) {
      path.push(ops[op]);
      if (!numbers) continue;
      const v = numbers.split(" ").map(Number);
      for (let i = 0; i < v.length; i += 2) { const x = along + v[i] * k, y = -v[i + 1] * k; path.push(spot.x + x * cos - y * sin, spot.y + x * sin + y * cos); }
    }
    along += wide * k + spot.spacing * spot.size;
  }
  return { mark: { path, fill: spot.fill ?? INK }, width };
}
