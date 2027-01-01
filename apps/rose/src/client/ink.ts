import { CLOSE, CURVE, LINE, MOVE, type Mark, type Path } from "@/shared/draw";

const ready = new WeakMap<Path, Path2D>();
function shape(d: Path): Path2D {
  const had = ready.get(d);
  if (had) return had;
  const p = new Path2D();
  for (let i = 0; i < d.length;) {
    const op = d[i++];
    if (op === MOVE) { p.moveTo(d[i], d[i + 1]); i += 2; }
    else if (op === LINE) { p.lineTo(d[i], d[i + 1]); i += 2; }
    else if (op === CURVE) { p.bezierCurveTo(d[i], d[i + 1], d[i + 2], d[i + 3], d[i + 4], d[i + 5]); i += 6; }
    else if (op === CLOSE) p.closePath();
  }
  ready.set(d, p);
  return p;
}

/** Draws marks where a centimetre is `k` dots. */
export function ink(c: CanvasRenderingContext2D, marks: readonly Mark[], k: number) {
  c.save();
  c.scale(k, k);
  c.lineCap = "round";
  c.lineJoin = "round";
  for (const m of marks) {
    c.save();
    if (m.clip) { c.beginPath(); c.rect(m.clip.x0, m.clip.y0, m.clip.x1 - m.clip.x0, m.clip.y1 - m.clip.y0); c.clip(); }
    const p = shape(m.path);
    c.globalAlpha = m.alpha ?? 1;
    if (m.fill) { c.fillStyle = m.fill; c.fill(p); }
    // On a small screen the thinnest lines would fade away, so none is drawn thinner than a fifth of a dot.
    if (m.stroke) { c.strokeStyle = m.stroke; c.lineWidth = Math.max(m.width ?? 0.02, 0.2 / k); c.stroke(p); }
    c.restore();
  }
  c.restore();
}
