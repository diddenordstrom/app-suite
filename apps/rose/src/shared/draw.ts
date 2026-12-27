/** What a print is made of: paths in centimetres on a page, y downwards. The same marks are drawn on a canvas and in the PDF. */
export const INK = "#111111";
export const TRAIL = "#c8402f";
export const PAPER = "#ffffff";

export interface Box { x0: number; y0: number; x1: number; y1: number }

/** Numbers in a row: 0 x y (move), 1 x y (line), 2 x y x y x y (curve), 3 (close). */
export type Path = number[];
export const MOVE = 0, LINE = 1, CURVE = 2, CLOSE = 3;

export interface Mark {
  path: Path;
  /** Stroke colour, with a width in centimetres. */
  stroke?: string;
  width?: number;
  fill?: string;
  /** Nothing is drawn outside this. */
  clip?: Box;
}

export type Point = readonly [number, number];

export function polyline(points: readonly Point[], closed = false): Path {
  const d: Path = [];
  points.forEach(([x, y], i) => d.push(i ? LINE : MOVE, x, y));
  if (closed) d.push(CLOSE);
  return d;
}

/** A soft line through the middle of each step, so that a height line drawn from squares has no corners. */
export function soft(points: readonly Point[], closed: boolean): Path {
  const n = points.length;
  if (n < 3) return polyline(points);
  const mid = (a: Point, b: Point): Point => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
  const d: Path = [];
  let from: Point;
  const bend = (c: Point, to: Point) => {
    d.push(CURVE, from[0] + (c[0] - from[0]) * 2 / 3, from[1] + (c[1] - from[1]) * 2 / 3, to[0] + (c[0] - to[0]) * 2 / 3, to[1] + (c[1] - to[1]) * 2 / 3, to[0], to[1]);
    from = to;
  };
  if (closed) {
    from = mid(points[n - 1], points[0]);
    d.push(MOVE, from[0], from[1]);
    for (let i = 0; i < n; i++) bend(points[i], mid(points[i], points[(i + 1) % n]));
    d.push(CLOSE);
  } else {
    from = points[0];
    d.push(MOVE, from[0], from[1]);
    for (let i = 1; i < n - 1; i++) bend(points[i], i === n - 2 ? points[n - 1] : mid(points[i], points[i + 1]));
  }
  return d;
}

export function circle(x: number, y: number, r: number): Path {
  const k = r * 0.5523;
  return [MOVE, x + r, y, CURVE, x + r, y + k, x + k, y + r, x, y + r, CURVE, x - k, y + r, x - r, y + k, x - r, y, CURVE, x - r, y - k, x - k, y - r, x, y - r, CURVE, x + k, y - r, x + r, y - k, x + r, y, CLOSE];
}

export const triangle = (x: number, y: number, r: number): Path => [MOVE, x, y - r, LINE, x + r * 0.95, y + r * 0.75, LINE, x - r * 0.95, y + r * 0.75, CLOSE];
export const rect = (b: Box): Path => [MOVE, b.x0, b.y0, LINE, b.x1, b.y0, LINE, b.x1, b.y1, LINE, b.x0, b.y1, CLOSE];

/** Ink that is `share` of itself on white paper: lighter lines without transparency, which some printers handle badly. */
export function faded(hex: string, share: number): string {
  const part = (i: number) => Math.round(255 - (255 - parseInt(hex.slice(i, i + 2), 16)) * share).toString(16).padStart(2, "0");
  return `#${part(1)}${part(3)}${part(5)}`;
}
