import { clamp, D, norm, sum, turnTo, type Vec } from "@/shared/vec";

/*
 * Which way the back of the phone points, from its motion sensors. Android gives an angle from magnetic north. An iPhone
 * gives an angle from wherever it happened to be, plus a compass that can only be trusted while it lies flat, so the
 * two are put together while it does. Directions here are east, north and up.
 */
export interface Turned { type: string; alpha: number | null; beta: number | null; gamma: number | null; absolute: boolean; webkitCompassHeading?: number; webkitCompassAccuracy?: number }
export interface Aim { forward: Vec; up: Vec }

/** The W3C's angles as directions: z, then x, then y. */
export function pointing(alpha: number, beta: number, gamma: number): Aim {
  const a = alpha * D, b = beta * D, g = gamma * D;
  const cA = Math.cos(a), sA = Math.sin(a), cB = Math.cos(b), sB = Math.sin(b), cG = Math.cos(g), sG = Math.sin(g);
  return { forward: [-(cA * sG + cG * sA * sB), -(sA * sG - cA * cG * sB), -cB * cG], up: [-cB * sA, cA * cB, sB] };
}
export const bearing = (v: Vec) => Math.atan2(v[0], v[1]) / D;

/** This many readings lying flat are enough to know north. */
const FLAT = 20;
/** How much of each reading is taken in; the rest steadies the hand. */
const TAKE = 0.3;

/** `east`: how far east of true north a compass points here. */
export function createCompass(east: number) {
  let north: number | null = null, flat = 0, absolute = false, fix = 0, aim: Aim | null = null;
  return {
    feel(e: Turned) {
      if (e.beta === null || e.gamma === null) return;
      const abs = e.type === "deviceorientationabsolute" || e.absolute;
      if (absolute && !abs) return;
      absolute = absolute || abs;
      const raw = e.alpha ?? 0;
      if (!abs && e.webkitCompassHeading !== undefined && (e.webkitCompassAccuracy ?? -1) >= 0 && Math.abs(e.beta) < 40 && Math.abs(e.gamma) < 30) {
        const o = 360 - e.webkitCompassHeading - raw;
        north = north === null ? o : north + turnTo(north, o) * 0.15;
        flat++;
      }
      const now = pointing(raw + (abs ? 0 : (north ?? 0)) - east - fix, e.beta, e.gamma);
      aim = aim ? { forward: norm(sum([aim.forward, 1 - TAKE], [now.forward, TAKE])), up: norm(sum([aim.up, 1 - TAKE], [now.up, TAKE])) } : now;
    },
    aim: () => aim,
    /** Does it know where north is yet? */
    knows: () => absolute || flat >= FLAT,
    /** What it points at now is known to stand at this bearing. `trust`: how much of the difference to believe. */
    set(az: number, trust = 1) { if (aim) { fix += turnTo(bearing(aim.forward), az) * clamp(trust, 0, 1); aim = null; } },
    fix: () => fix,
    /** Carry on with what an earlier aim the same evening found out. */
    start(f: number) { fix = f; },
  };
}
export type Compass = ReturnType<typeof createCompass>;
