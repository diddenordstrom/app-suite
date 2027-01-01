export type Vec = [number, number, number];

export const D = Math.PI / 180;
export const clamp = (x: number, a: number, b: number) => Math.min(b, Math.max(a, x));
export const dot = (a: Vec, b: Vec) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export const cross = (a: Vec, b: Vec): Vec => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
export const sum = (...p: [Vec, number][]): Vec => p.reduce<Vec>((o, [v, k]) => [o[0] + v[0] * k, o[1] + v[1] * k, o[2] + v[2] * k], [0, 0, 0]);
export const norm = (v: Vec): Vec => { const l = Math.hypot(...v); return [v[0] / l, v[1] / l, v[2] / l]; };
/** Right ascension and declination in degrees as a direction. */
export const dir = (ra: number, dec: number): Vec => [Math.cos(dec * D) * Math.cos(ra * D), Math.cos(dec * D) * Math.sin(ra * D), Math.sin(dec * D)];
/** The shortest way from one bearing to another, -180 to 180. */
export const turnTo = (from: number, to: number) => ((((to - from) % 360) + 540) % 360) - 180;
/** Degrees between two directions. */
export const apart = (a: Vec, b: Vec) => Math.acos(clamp(dot(a, b), -1, 1)) / D;
