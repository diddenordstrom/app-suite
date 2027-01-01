import { useRef, useState, type PointerEvent } from "react";

/** Dragging something from where it lies. The same thing can always be done with a tap or a key; this is the fun way. */
export function useDrag(onDrop: (at: { x: number; y: number; dx: number; dy: number }) => boolean, onMove?: (at: { x: number; y: number; dx: number; dy: number }) => void) {
  // Of the page and not the window: it can scroll under the finger, as when the keyboard goes away.
  const from = useRef<[number, number] | null>(null);
  const [by, setBy] = useState<{ dx: number; dy: number } | null>(null);
  const at = (e: PointerEvent) => ({ x: e.clientX, y: e.clientY, dx: e.pageX - from.current![0], dy: e.pageY - from.current![1] });
  return {
    dragging: by !== null,
    dx: by?.dx ?? 0,
    dy: by?.dy ?? 0,
    handlers: {
      onPointerDown: (e: PointerEvent<HTMLElement>) => {
        if (e.button !== 0) return;
        e.currentTarget.setPointerCapture(e.pointerId);
        from.current = [e.pageX, e.pageY];
        setBy({ dx: 0, dy: 0 });
      },
      onPointerMove: (e: PointerEvent<HTMLElement>) => { if (from.current) { const p = at(e); setBy(p); onMove?.(p); } },
      onPointerUp: (e: PointerEvent<HTMLElement>) => { if (from.current) { const p = at(e); from.current = null; setBy(null); onDrop(p); } },
      onPointerCancel: () => { from.current = null; setBy(null); },
    },
  };
}

/**
 * Where on a thing one took hold of it, so that this very point stays under the finger while the thing turns and shrinks.
 * `rest` is how many degrees it is turned where it lies.
 */
export interface Held { originX: number; originY: number; x: number; y: number }
export function heldAt(el: HTMLElement, x: number, y: number, rest: number): Held {
  const r = el.getBoundingClientRect();
  const [ux, uy] = [x - (r.left + r.width / 2), y - (r.top + r.height / 2)];
  const a = (-rest * Math.PI) / 180;
  const [px, py] = [ux * Math.cos(a) - uy * Math.sin(a), ux * Math.sin(a) + uy * Math.cos(a)];
  return { originX: el.offsetWidth / 2 + px, originY: el.offsetHeight / 2 + py, x: ux - px, y: uy - py };
}
export const heldStyle = (h: Held | null, dx: number, dy: number, degrees: number, scale = 1) => ({
  transformOrigin: h ? `${h.originX}px ${h.originY}px` : undefined,
  transform: `translate(${dx + (h?.x ?? 0)}px, ${dy + (h?.y ?? 0)}px) rotate(${degrees}deg) scale(${scale})`,
});
