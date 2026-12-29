import { useRef, type MouseEvent } from "react";
import { useDrag } from "./drag";

export const calm = () => matchMedia("(prefers-reduced-motion: reduce)").matches;
type By = { dx: number; dy: number };
/** A thing one takes hold of. It can be tapped too, and with the keyboard, which always does what the drag does. */
export function useGrip({ onHold, onMove, onDrop, onTap }: { onHold?: () => void; onMove?: (by: By) => void; onDrop: (by: By) => void; onTap: () => void }) {
  const moved = useRef(false);
  const drag = useDrag((at) => { if (moved.current) onDrop(at); else onTap(); return true; }, (at) => { if (Math.hypot(at.dx, at.dy) > 6) moved.current = true; if (moved.current) onMove?.(at); });
  return {
    held: drag.dragging && moved.current, dx: drag.dx, dy: drag.dy,
    props: {
      ...drag.handlers,
      onPointerDown: (e: Parameters<typeof drag.handlers.onPointerDown>[0]) => { moved.current = false; onHold?.(); drag.handlers.onPointerDown(e); },
      // A click without a pointer is the keyboard, or a screen reader.
      onClick: (e: MouseEvent) => { if (e.detail === 0) onTap(); },
    },
  };
}
