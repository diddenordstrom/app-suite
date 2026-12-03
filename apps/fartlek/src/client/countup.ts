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
 * A number that counts up from 0 to `target` (ease-out, 600 ms) the first time it is shown in this
 * app session; after that, and under reduced motion, it is `target` at once. Fractional while it runs.
 */
export function useCountUp(target: number): number {
  const [run] = useState(() => !countedUp && !reducedMotion() && typeof requestAnimationFrame === "function");
  const [value, setValue] = useState(run ? 0 : target);
  const [done, setDone] = useState(!run);
  const goal = useRef(target);
  goal.current = target;
  useEffect(() => {
    if (!run) return;
    countedUp = true;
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
  }, [run]);
  return done ? target : value;
}
