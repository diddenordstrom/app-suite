import { useRef, useState, type PointerEvent } from "react";

/** Dragging something from where it lies. The same thing can always be done with a tap or a key; this is the fun way. */
export function useDrag(onDrop: (at: { x: number; y: number; dx: number; dy: number }) => boolean, onMove?: (at: { x: number; y: number; dx: number; dy: number }) => void) {
  const from = useRef<[number, number] | null>(null);
  const [by, setBy] = useState<{ dx: number; dy: number } | null>(null);
  const at = (e: PointerEvent) => ({ x: e.clientX, y: e.clientY, dx: e.clientX - from.current![0], dy: e.clientY - from.current![1] });
  return {
    dragging: by !== null,
    dx: by?.dx ?? 0,
    dy: by?.dy ?? 0,
    handlers: {
      onPointerDown: (e: PointerEvent<HTMLElement>) => {
        if (e.button !== 0) return;
        e.currentTarget.setPointerCapture(e.pointerId);
        from.current = [e.clientX, e.clientY];
        setBy({ dx: 0, dy: 0 });
      },
      onPointerMove: (e: PointerEvent<HTMLElement>) => { if (from.current) { const p = at(e); setBy(p); onMove?.(p); } },
      onPointerUp: (e: PointerEvent<HTMLElement>) => { if (from.current) { const p = at(e); from.current = null; setBy(null); onDrop(p); } },
      onPointerCancel: () => { from.current = null; setBy(null); },
    },
  };
}
