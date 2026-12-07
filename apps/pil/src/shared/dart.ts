/** One thrown dart. Segment 1–20, 25 = bull (x1 outer 25, x2 inner 50), 0 with multiplier 0 = miss. */
export interface Dart {
  segment: number;
  multiplier: 0 | 1 | 2 | 3;
  /** Normalised board tap position, kept for statistics; unused by the rules. */
  x?: number;
  y?: number;
}

export const MISS: Dart = { segment: 0, multiplier: 0 };

export function isValidDart(d: Dart): boolean {
  if (d.segment === 0) return d.multiplier === 0;
  if (d.segment === 25) return d.multiplier === 1 || d.multiplier === 2;
  return Number.isInteger(d.segment) && d.segment >= 1 && d.segment <= 20 && d.multiplier >= 1 && d.multiplier <= 3;
}

export const dartScore = (d: Dart): number => d.segment * d.multiplier;
export const isDouble = (d: Dart): boolean => d.multiplier === 2 && d.segment !== 0;
export const isTreble = (d: Dart): boolean => d.multiplier === 3 && d.segment !== 25;

export function dartLabel(d: Dart): string {
  if (d.multiplier === 0) return "Miss";
  if (d.segment === 25) return d.multiplier === 2 ? "Bull" : "25";
  return `${d.multiplier === 3 ? "T" : d.multiplier === 2 ? "D" : ""}${d.segment}`;
}

/** Inverse of dartLabel ("T20", "D16", "20", "25", "Bull", "Miss"). Throws on anything else. */
export function parseDart(label: string): Dart {
  const s = label.trim();
  if (/^miss$/i.test(s)) return { ...MISS };
  if (/^bull$/i.test(s)) return { segment: 25, multiplier: 2 };
  const m = /^([TD]?)(\d{1,2})$/i.exec(s);
  if (m) {
    const multiplier = ({ "": 1, T: 3, D: 2 } as const)[m[1].toUpperCase() as "" | "T" | "D"];
    const d: Dart = { segment: Number(m[2]), multiplier };
    if (isValidDart(d)) return d;
  }
  throw new Error(`Invalid dart: ${label}`);
}
