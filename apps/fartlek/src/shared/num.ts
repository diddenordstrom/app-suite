/* Rounding and clamping, one definition for the whole app. */

/** Rounded to one decimal. */
export const r1 = (n: number) => Math.round(n * 10) / 10;
/** Rounded to two decimals. */
export const r2 = (n: number) => Math.round(n * 100) / 100;
/** Rounded to the nearest half (km). */
export const half = (n: number) => Math.round(n * 2) / 2;
/** Rounded down to the half (km); `+ 0` turns −0 into 0. */
export const floorHalf = (n: number) => Math.floor(n * 2) / 2 + 0;
/** `x` held to `lo`…`hi` (`lo` wins when they cross). */
export const clamp = (x: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, x));
