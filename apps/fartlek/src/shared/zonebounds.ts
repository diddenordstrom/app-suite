import type { PaceZoneBounds, PowerZoneBounds } from "./types";

/* Zone bounds for the bike and the pool. Apart from sportzones.ts because the steps and the load read them too, and must not import what imports them. */

/**
 * Upper bound of zones 1–4 in % of FTP: Coggan's levels with everything over 105 % as one zone. Running's shares (78, 88, 95 and 102 %)
 * would call an easy ride recovery. Whole percent, so a half watt rounds the same way everywhere.
 */
export const BIKE_POWER_PCT = [55, 75, 90, 105] as const;
/** Bounds of zones 1–4 in % of CSS pace, slowest first. There is no standard: these lie close to published coaching bands. */
export const SWIM_PACE_PCT = [115, 107, 102, 98] as const;

export const bikePowerZones = (ftp: number): PowerZoneBounds => BIKE_POWER_PCT.map((p) => Math.round((ftp * p) / 100)) as PowerZoneBounds;
export const swimPaceZones = (css: number): PaceZoneBounds => SWIM_PACE_PCT.map((p) => Math.round((css * p) / 100)) as PaceZoneBounds;

/** Bounds in use, and whether they come from the threshold (`auto`) or are the runner's own. */
export interface ZonesIn<B> { bounds: B; auto: boolean }
export const pick = <B,>(own: B | null, from: number | null | undefined, make: (v: number) => B): ZonesIn<B> | null =>
  own ? { bounds: own, auto: false } : from ? { bounds: make(from), auto: true } : null;

export const bikePowerZonesIn = (own: PowerZoneBounds | null, ftp: number | null | undefined) => pick(own, ftp, bikePowerZones);
export const swimPaceZonesIn = (own: PaceZoneBounds | null, css: number | null | undefined) => pick(own, css, swimPaceZones);
