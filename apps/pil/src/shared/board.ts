import type { Dart } from "./dart";

/**
 * The Pil board, NOT TO SCALE: the treble and double rings are 3 to 4 times wider than on a real
 * board so a finger can hit them. Radii are fractions of the board radius, where 1 is the outer
 * edge of the double ring. The drawing and the hit test both use these constants.
 */
export const INNER_BULL = 0.08;
export const OUTER_BULL = 0.16;
export const INNER_SINGLE = 0.5;
export const TREBLE_RING = 0.66;
export const OUTER_SINGLE = 0.84;
export const DOUBLE_RING = 1;
/** Centre line of the printed numbers, outside the double ring. */
export const NUMBERS_RING = 1.1;

/** Segment numbers clockwise from the top; 20 is centred at the top, each segment spans 18 degrees. */
export const SEGMENT_ORDER = [20, 1, 18, 4, 13, 6, 10, 15, 2, 17, 3, 19, 7, 16, 8, 11, 14, 9, 12, 5] as const;
export const SEGMENT_ANGLE = 18;

/** The ring bands of a segment: [inner radius, outer radius, multiplier]. */
export const BANDS = [
  [OUTER_BULL, INNER_SINGLE, 1],
  [INNER_SINGLE, TREBLE_RING, 3],
  [TREBLE_RING, OUTER_SINGLE, 1],
  [OUTER_SINGLE, DOUBLE_RING, 2],
] as const;

const round3 = (n: number) => Math.round(n * 1000) / 1000 + 0; // + 0 turns -0 into 0

/** Index in SEGMENT_ORDER of the segment at a point (angle clockwise from the top). */
export function segmentIndexAt(x: number, y: number): number {
  const deg = (Math.atan2(x, -y) * 180) / Math.PI;
  return Math.floor((((deg + SEGMENT_ANGLE / 2) % 360) + 360) % 360 / SEGMENT_ANGLE) % 20;
}

/** The dart at a board position (centre 0,0; radius 1 = outer edge of the double ring). Outside is a miss. */
export function hitTest(x: number, y: number): Dart {
  const pos = { x: round3(x), y: round3(y) };
  const r = Math.hypot(x, y);
  if (r <= INNER_BULL) return { segment: 25, multiplier: 2, ...pos };
  if (r <= OUTER_BULL) return { segment: 25, multiplier: 1, ...pos };
  if (r > DOUBLE_RING) return { segment: 0, multiplier: 0, ...pos };
  const band = BANDS.find(([, outer]) => r <= outer)!;
  return { segment: SEGMENT_ORDER[segmentIndexAt(x, y)], multiplier: band[2], ...pos };
}

/** Board position at an angle (degrees clockwise from the top) and radius. */
export function polar(radius: number, degrees: number): { x: number; y: number } {
  const a = (degrees * Math.PI) / 180;
  return { x: radius * Math.sin(a), y: -radius * Math.cos(a) };
}
