/** The names of the peaks, small on the picture. Each finds its own spot beside its peak, and its own colour against the paint there. */
import { circle, CLOSE, LINE, MOVE, type Mark, type Point } from "./draw";
import type { Painting } from "./paint";
import { contrast, type Palette } from "./palettes";
import { PAGE } from "./print";
import { fading } from "./scene";
import { textMark, textWidth, type Glyphs, type TextStyle } from "./text";

/** Metres from the middle of the place, like a route. The most important stands first, and gets its spot first. */
export interface Peak { name: string; x: number; y: number; /** In Sámi, when the map has it. */ sami?: string }

type Rgb = readonly [number, number, number];
const SIZE = 0.92;
const LIGHT = "#fffaf3", PAPER: Rgb = [255, 255, 255];
/** Between the peak and its name, and how far the glow around the letters reaches. */
const SPACE = 0.46, HALO = 0.2;

const hexOf = (c: Rgb) => `#${c.map((v) => Math.round(v).toString(16).padStart(2, "0")).join("")}`;
interface Room { x0: number; y0: number; x1: number; y1: number }
/** The paint in a box: its colour in the middle of the road, and how much it varies. */
function under(p: Painting | null, b: Room, wide: number): { colour: Rgb; mixed: number } {
  if (!p) return { colour: PAPER, mixed: 0 };
  const k = p.width / wide, sum = [0, 0, 0];
  let n = 0, grey = 0, square = 0;
  for (let j = Math.max(0, Math.floor(b.y0 * k)); j < Math.min(p.height, b.y1 * k); j += 2) for (let i = Math.max(0, Math.floor(b.x0 * k)); i < Math.min(p.width, b.x1 * k); i += 2) {
    const at = (j * p.width + i) * 4, [r, g, bl] = [p.data[at], p.data[at + 1], p.data[at + 2]], v = r * 0.3 + g * 0.55 + bl * 0.15;
    sum[0] += r; sum[1] += g; sum[2] += bl;
    grey += v; square += v * v; n++;
  }
  if (!n) return { colour: PAPER, mixed: 0 };
  return { colour: sum.map((v) => v / n) as unknown as Rgb, mixed: Math.sqrt(Math.max(0, square / n - (grey / n) ** 2)) };
}
/** Paint that is neither light nor dark is moved a little, so that the letters always can be read on their glow. */
function readable(colour: Rgb, ink: string): { fill: string; glow: string } {
  const c = hexOf(colour), dark = contrast(c, LIGHT) > contrast(c, ink), fill = dark ? LIGHT : ink, to = dark ? 0 : 255;
  for (let t = 0; t <= 1; t += 0.05) { const glow = hexOf(colour.map((v) => v + (to - v) * t) as unknown as Rgb); if (contrast(glow, fill) >= 5) return { fill, glow }; }
  return { fill, glow: hexOf([to, to, to]) };
}

const triangle = (x: number, y: number, r: number) => [MOVE, x, y - r, LINE, x + r * 0.95, y + r * 0.72, LINE, x - r * 0.95, y + r * 0.72, CLOSE];
const crosses = (a: Room, b: Room) => a.x0 < b.x1 && b.x0 < a.x1 && a.y0 < b.y1 && b.y0 < a.y1;

/** `peaks` are where they stand on the page, and `trails` what the names keep off. A name without room is left out. `big` is how much larger than on a whole page. */
export function nameMarks(glyphs: Glyphs, peaks: readonly { name: string; at: Point; /** How far out from there the name begins, when it isn't a peak but something that is drawn already. */ away?: number }[], painting: Painting | null, palette: Palette, trails: readonly (readonly Point[])[], most = 8, big = 1, page = PAGE): Mark[] {
  const STYLE: TextStyle = { size: SIZE * big, face: "sans" }, GLOW = HALO * big, near = 0.3 * big;
  const marks: Mark[] = [], taken: Room[] = [], ends = trails.length === 1 && trails[0].length ? [trails[0][trails[0].length - 1]] : [];
  const pen = palette.night?.pen ?? palette.ink;
  let count = 0;
  const seen = peaks.filter(({ at: [x, y], away }) => away !== undefined || (fading(x, y) > 0.35 && y < 56)), reach = (p: { away?: number }) => (p.away === undefined ? near : p.away * 0.8);
  for (const { name, at: [x, y], away } of seen) {
    if (count >= most) break;
    const AWAY = away === undefined ? SPACE * big : away + 0.18 * big;
    const wide = textWidth(glyphs, name, STYLE), tall = STYLE.size * 0.72;
    const spots: [number, number, number][] = [[x + AWAY, y + tall / 2, 0], [x - AWAY - wide, y + tall / 2, 3], [x - wide / 2, y - AWAY - 0.12 * big, 5], [x - wide / 2, y + AWAY + tall + 0.1 * big, 6], [x + AWAY * 0.8, y - AWAY * 0.6, 4], [x + AWAY * 0.8, y + AWAY * 0.6 + tall, 4], [x - AWAY * 0.8 - wide, y - AWAY * 0.6, 7], [x - AWAY * 0.8 - wide, y + AWAY * 0.6 + tall, 7]];
    // Where it is crowded a name may slide along above or below.
    if (away !== undefined) for (const slide of [0.75, 0.25]) spots.push([x - wide * slide, y - AWAY - 0.12 * big, 8], [x - wide * slide, y + AWAY + tall + 0.1 * big, 9]);
    let best: { left: number; base: number; room: Room; cost: number; colour: Rgb } | null = null;
    for (const [left, base, dislike] of spots) {
      const room = { x0: left - GLOW, x1: left + wide + GLOW, y0: base - tall - GLOW, y1: base + 0.2 * big + GLOW };
      if (room.x0 < 2 || room.x1 > page.w - 2 || room.y0 < 1.5 || taken.some((r) => crosses(r, room))) continue;
      // Other peaks may be named later, and their marks shouldn't be written over.
      const over = seen.filter((p) => p.name !== name && crosses(room, { x0: p.at[0] - reach(p), x1: p.at[0] + reach(p), y0: p.at[1] - reach(p), y1: p.at[1] + reach(p) })).length;
      const walked = trails.reduce((sum, l) => sum + l.filter(([a, b]) => a > room.x0 && a < room.x1 && b > room.y0 && b < room.y1).length, 0);
      // On a map that is always the same the names stay where they are, whatever is painted.
      const { colour, mixed } = under(painting, room, page.w), cost = dislike + (away === undefined ? mixed * 0.5 : 0) + over * 40 + (walked ? 25 + Math.min(walked, 25) : 0);
      if (!best || cost < best.cost) best = { left, base, room, cost, colour };
    }
    if (!best) continue;
    count++;
    taken.push(best.room, { x0: x - near, x1: x + near, y0: y - near, y1: y + near });
    const { fill, glow } = readable(best.colour, pen), text = textMark(glyphs, name, { ...STYLE, x: best.left, y: best.base, anchor: "start", fill });
    marks.push({ path: text.path, stroke: glow, width: GLOW * 2, alpha: 0.8 });
    // Where the way ends there is a dot already.
    if (away === undefined && !ends.some((e) => Math.hypot(e[0] - x, e[1] - y) < 0.5 * big)) {
      const here = readable(under(painting, { x0: x - near, x1: x + near, y0: y - near, y1: y + near }, page.w).colour, pen);
      marks.push({ path: circle(x, y, near), fill: here.glow, alpha: 0.8 }, { path: triangle(x, y, 0.2 * big), fill: here.fill });
    }
    marks.push(text);
  }
  return marks;
}
