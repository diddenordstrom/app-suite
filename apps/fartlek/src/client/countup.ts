/**
 * Home's readiness score counting up when it first appears (docs/decisions/fartlek-transitions.md, E).
 */
import { useEffect, useRef, useState } from "react";
import { reducedMotion } from "./transitions";

/** Whether the count-up has played in this app session (a full reload plays it again). */
let countedUp = false;
const COUNT_MS = 600;
const easeOut = (p: number) => 1 - (1 - p) ** 2;

/**
 * A number that counts up from 0 to `target` (ease-out, 600 ms) the first time a real value is shown
 * in this app session; after that, and under reduced motion, it is `target` at once. While `target`
 * is null (no score yet) nothing is spent, so the first real score still counts up. Fractional while
 * it runs; a later change of `target` (a sync) shows at once.
 */
export function useCountUp(target: number | null): number {
  const [done, setDone] = useState(() => countedUp || reducedMotion() || typeof requestAnimationFrame !== "function");
  const [value, setValue] = useState(0);
  const goal = useRef(target ?? 0);
  goal.current = target ?? 0;
  const mine = useRef(false); // this instance holds the run (StrictMode runs the effect twice)
  const ready = target != null;
  useEffect(() => {
    if (done || !ready) return;
    if (countedUp && !mine.current) { setDone(true); return; }
    countedUp = true;
    mine.current = true;
    let frame = 0;
    const t0 = performance.now();
    const tick = (now: number) => {
      const p = Math.min(1, Math.max(0, (now - t0) / COUNT_MS)); // a frame's time can be a little before t0
      setValue(goal.current * easeOut(p));
      if (p < 1) frame = requestAnimationFrame(tick);
      else setDone(true);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [done, ready]);
  return done ? (target ?? 0) : value;
}
