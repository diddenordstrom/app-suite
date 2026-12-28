/** Where a country ends, on the page. */
import type { Point } from "./draw";
import type { View } from "./places";

/** Squares to a centimetre, and how many there are: the same as the painted shapes have. */
const PER_CM = 10, W = 501, H = 701;
/** Beyond this it is only known to be far, in centimetres. */
const FAR = 0.6;

/** How far each square is from the outline, in centimetres: more than nought inside, less outside. */
export function edgeOf(outline: readonly (readonly Point[])[], view: View): Float32Array {
  const f = new Float32Array(W * H).fill(FAR), cuts: number[][] = Array.from({ length: H }, () => []);
  for (const ring of outline) {
    const p = ring.map(([x, y]): Point => [(25 + (x - view.x) / view.scale) * PER_CM, (28 - (y - view.y) / view.scale) * PER_CM]);
    p.forEach(([ax, ay], n) => {
      const [bx, by] = p[(n + 1) % p.length], dx = bx - ax, dy = by - ay, long = dx * dx + dy * dy || 1, reach = FAR * PER_CM;
      for (let j = Math.max(0, Math.ceil(Math.min(ay, by) - reach)); j <= Math.min(H - 1, Math.max(ay, by) + reach); j++) for (let i = Math.max(0, Math.ceil(Math.min(ax, bx) - reach)); i <= Math.min(W - 1, Math.max(ax, bx) + reach); i++) {
        const t = Math.min(1, Math.max(0, ((i - ax) * dx + (j - ay) * dy) / long)), d = Math.hypot(i - ax - dx * t, j - ay - dy * t) / PER_CM;
        if (d < f[j * W + i]) f[j * W + i] = d;
      }
      for (let j = Math.max(0, Math.ceil(Math.min(ay, by))); j < Math.min(H, Math.max(ay, by)); j++) cuts[j].push(ax + ((j - ay) * dx) / dy);
    });
  }
  // Along each row the ground begins and ends where the outline is crossed.
  cuts.forEach((row, j) => {
    row.sort((a, b) => a - b);
    for (let i = 0, n = 0; i < W; i++) {
      while (n < row.length && row[n] <= i) n++;
      if (n % 2 === 0) f[j * W + i] *= -1;
    }
  });
  return f;
}
export const edgeAt = (f: Float32Array, x: number, y: number) => f[Math.min(H - 1, Math.max(0, Math.round(y * PER_CM))) * W + Math.min(W - 1, Math.max(0, Math.round(x * PER_CM)))];
