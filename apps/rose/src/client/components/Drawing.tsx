import { useEffect, useRef } from "react";
import type { Mark } from "@/shared/draw";
import type { Painting } from "@/shared/paint";
import { ink } from "../ink";
import { cn } from "../ui";

function draw(canvas: HTMLCanvasElement, marks: readonly Mark[], page: { w: number; h: number }) {
  const ratio = Math.min(window.devicePixelRatio || 1, 2.5), wide = Math.round(canvas.clientWidth * ratio), high = Math.round(canvas.clientHeight * ratio);
  if (!wide || !high) return;
  // Setting the size also clears it.
  canvas.width = wide;
  canvas.height = high;
  const c = canvas.getContext("2d");
  if (!c) return;
  ink(c, marks, wide / page.w);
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

/** The paint under the lines. White is left to the paper it lies on; what is painted for the night has its paper with it. */
export function Paint({ painting, night, className }: { painting: Painting; night?: boolean; className?: string }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const canvas = ref.current;
    if (!canvas) return;
    canvas.width = painting.width;
    canvas.height = painting.height;
    canvas.getContext("2d")?.putImageData(new ImageData(painting.data, painting.width, painting.height), 0, 0);
  }, [painting]);
  return <canvas ref={ref} aria-hidden="true" className={cn("pointer-events-none absolute inset-0 size-full", !night && "mix-blend-multiply", className)} />;
}
