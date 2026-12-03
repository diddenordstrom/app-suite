import { useLayoutEffect, useRef } from "react";
import { cn } from "./cn";

interface Spot { x: number; y: number; w: number; h: number }
/**
 * Where each remembered glider last stood and when it went, so one that mounts anew right after
 * (a page that swaps its whole header) glides on from there. Coming back to a page later does not glide.
 */
const last = new Map<string, Spot & { gone: number }>();
const HANDOVER_MS = 600;

/**
 * The active-item highlight of a row of options (segmented control, tab bar), as one element that
 * glides to the active item instead of jumping. Put it inside the row, which must be `relative`, and
 * give the items `relative` too so they paint above it. It finds the active item with `selector`
 * among its siblings and follows it (`watch` re-measures when the choice changes; resizes are
 * followed on their own). `fill`: cover the item; otherwise keep the glider's own size (set it in
 * `className`) and centre it on the item. `remember`: an id to carry the position across remounts.
 * Without motion (prefers-reduced-motion) it jumps.
 */
export function Glider({ selector, watch, fill = true, remember, className }: {
  selector: string;
  watch?: unknown;
  fill?: boolean;
  remember?: string;
  className?: string;
}) {
  const ref = useRef<HTMLSpanElement>(null);

  useLayoutEffect(() => {
    const el = ref.current;
    const row = el?.parentElement;
    if (!el || !row) return;
    const set = (p: Spot) => {
      el.style.transform = `translate(${p.x}px, ${p.y}px)`;
      if (fill) { el.style.width = `${p.w}px`; el.style.height = `${p.h}px`; }
    };
    const place = () => {
      const on = row.querySelector<HTMLElement>(`:scope > ${selector}`);
      if (!on) { el.style.opacity = "0"; return; }
      const p = fill
        ? { x: on.offsetLeft, y: on.offsetTop, w: on.offsetWidth, h: on.offsetHeight }
        : { x: on.offsetLeft + (on.offsetWidth - el.offsetWidth) / 2, y: 0, w: 0, h: 0 };
      el.style.opacity = "";
      set(p);
      if (remember) last.set(remember, { ...p, gone: -Infinity });
    };
    const ro = new ResizeObserver(() => { if ("ready" in el.dataset) place(); });
    ro.observe(row);
    for (const c of row.children) if (c !== el) ro.observe(c);
    let frame = 0;
    if ("ready" in el.dataset) place();
    else {
      // First placement: where the last glider of this id stood (then glide on), or straight on the item.
      const from = remember ? last.get(remember) : undefined;
      if (from && performance.now() - from.gone < HANDOVER_MS) set(from); else place();
      frame = requestAnimationFrame(() => {
        frame = requestAnimationFrame(() => { el.dataset.ready = ""; place(); });
      });
    }
    return () => {
      cancelAnimationFrame(frame);
      ro.disconnect();
      const p = remember ? last.get(remember) : undefined;
      if (p) p.gone = performance.now();
    };
  }, [selector, watch, fill, remember]);

  return (
    <span ref={ref} aria-hidden
      className={cn("pointer-events-none absolute top-0 left-0 data-[ready]:transition-[transform,width,height,opacity] data-[ready]:duration-200 data-[ready]:ease-out motion-reduce:transition-none!", className)} />
  );
}
