import { useEffect, useRef, useState, type PointerEvent, type RefObject } from "react";

const HOLD_MS = 350;
/** Further than this before the time is up is a scroll or a swipe. */
const STILL_PX = 8;
const EDGE_PX = 90, END_PX = 24;
export interface Lifted { id: number; dy: number; /** The day it is held over, when it can be put there. */ over: string | null }

/**
 * A dish that is held for a moment comes loose and can be dragged to another day. Days are the elements in `list` with
 * data-day. Scrolling, swiping and tapping work as before until then, and "Ändra" does the same without a drag.
 */
export function useLift(list: RefObject<HTMLElement | null>, can: (day: string) => boolean, onDrop: (id: number, day: string) => void) {
  const [lifted, setLifted] = useState<Lifted | null>(null);
  const loose = useRef(false), stop = useRef<() => void>(() => {});
  const now = useRef({ can, onDrop });
  useEffect(() => { now.current = { can, onDrop }; });
  useEffect(() => () => stop.current(), []);
  // Said from the start of a touch and not first when something is held, or the browser scrolls anyway.
  useEffect(() => {
    const el = list.current;
    const still = (e: TouchEvent) => { if (loose.current && e.cancelable) e.preventDefault(); };
    el?.addEventListener("touchmove", still, { passive: false });
    return () => el?.removeEventListener("touchmove", still);
  }, [list]);

  const down = (e: PointerEvent, id: number, from: string) => {
    if (!e.isPrimary || e.button !== 0) return;
    stop.current();
    const pointer = e.pointerId, x = e.clientX, y = e.clientY, top = scrollY;
    let at = y, over: string | null = null, edge = 0;
    const show = () => {
      const day = [...(list.current?.querySelectorAll<HTMLElement>("[data-day]") ?? [])].find((d) => { const r = d.getBoundingClientRect(); return at >= r.top && at < r.bottom; })?.dataset.day;
      over = day && day !== from && now.current.can(day) ? day : null;
      setLifted({ id, dy: at - y + scrollY - top, over });
    };
    const timer = setTimeout(() => {
      loose.current = true;
      show();
      // Near an edge of the screen the page follows along, until the first or last day is in view under the finger.
      edge = window.setInterval(() => { const r = list.current?.getBoundingClientRect(), way = !r ? 0 : at < EDGE_PX && r.top < END_PX ? -1 : at > innerHeight - EDGE_PX && r.bottom > innerHeight - END_PX ? 1 : 0; if (way) { scrollBy(0, way * 7); show(); } }, 16);
    }, HOLD_MS);
    const move = (m: globalThis.PointerEvent) => {
      if (m.pointerId !== pointer) return;
      if (!loose.current) { if (Math.hypot(m.clientX - x, m.clientY - y) > STILL_PX) stop.current(); return; }
      m.stopPropagation(); // or the row is swiped as well
      at = m.clientY;
      show();
    };
    const up = (u: globalThis.PointerEvent) => {
      if (u.pointerId !== pointer) return;
      const held = loose.current, day = over;
      stop.current();
      if (!held) return;
      // Letting go is no tap on the recipe.
      const tap = (c: MouseEvent) => { c.preventDefault(); c.stopPropagation(); };
      addEventListener("click", tap, { capture: true, once: true });
      setTimeout(() => removeEventListener("click", tap, { capture: true }), 50);
      if (u.type === "pointerup" && day) now.current.onDrop(id, day);
    };
    const menu = (m: Event) => m.preventDefault();
    stop.current = () => {
      clearTimeout(timer); clearInterval(edge);
      removeEventListener("pointermove", move, true); removeEventListener("pointerup", up, true); removeEventListener("pointercancel", up, true); removeEventListener("contextmenu", menu, true);
      loose.current = false;
      setLifted(null);
      stop.current = () => {};
    };
    addEventListener("pointermove", move, true); addEventListener("pointerup", up, true); addEventListener("pointercancel", up, true); addEventListener("contextmenu", menu, true);
  };
  return { lifted, down };
}
