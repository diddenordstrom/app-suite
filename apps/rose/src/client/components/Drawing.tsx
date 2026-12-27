import { useEffect, useRef } from "react";
import { CLOSE, CURVE, LINE, MOVE, type Mark, type Path } from "@/shared/draw";
import type { Painting } from "@/shared/paint";
import { cn } from "../ui";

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

function draw(canvas: HTMLCanvasElement, marks: readonly Mark[], page: { w: number; h: number }) {
  const ratio = Math.min(window.devicePixelRatio || 1, 2.5), wide = Math.round(canvas.clientWidth * ratio), high = Math.round(canvas.clientHeight * ratio);
  if (!wide || !high) return;
  // Setting the size also clears it.
  canvas.width = wide;
  canvas.height = high;
  const c = canvas.getContext("2d");
  if (!c) return;
  const k = wide / page.w;
  c.scale(k, k);
  c.lineCap = "round";
  c.lineJoin = "round";
  for (const m of marks) {
    c.save();
    if (m.clip) { c.beginPath(); c.rect(m.clip.x0, m.clip.y0, m.clip.x1 - m.clip.x0, m.clip.y1 - m.clip.y0); c.clip(); }
    const p = shape(m.path);
    c.globalAlpha = m.alpha ?? 1;
    if (m.fill) { c.fillStyle = m.fill; c.fill(p); }
    // On a small screen the thinnest lines would fade away, so none is drawn thinner than a fifth of a pixel.
    if (m.stroke) { c.strokeStyle = m.stroke; c.lineWidth = Math.max(m.width ?? 0.02, 0.2 / k); c.stroke(p); }
    c.restore();
  }
}

/** Marks on a canvas that follows its box, sharp on every screen. */
export function Drawing({ marks, page, className }: { marks: readonly Mark[]; page: { w: number; h: number }; className?: string }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const canvas = ref.current;
    if (!canvas) return;
    const again = () => draw(canvas, marks, page);
    again();
    const watch = new ResizeObserver(again);
    watch.observe(canvas);
    return () => watch.disconnect();
  }, [marks, page]);
  return <canvas ref={ref} aria-hidden="true" className={cn("pointer-events-none absolute inset-0 size-full", className)} />;
}

/** The paint under the lines. White is left to the paper it lies on. */
export function Paint({ painting, className }: { painting: Painting; className?: string }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const canvas = ref.current;
    if (!canvas) return;
    canvas.width = painting.width;
    canvas.height = painting.height;
    canvas.getContext("2d")?.putImageData(new ImageData(painting.data, painting.width, painting.height), 0, 0);
  }, [painting]);
  return <canvas ref={ref} aria-hidden="true" className={cn("pointer-events-none absolute inset-0 size-full mix-blend-multiply", className)} />;
}
