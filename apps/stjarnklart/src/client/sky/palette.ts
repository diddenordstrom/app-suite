import type { Planet } from "@/shared/ephemeris";

/** The sky is drawn on a canvas, which cannot read CSS variables itself: this is tokens.css as the canvas wants it. */
export const NAMES = ["hill-near", "space", "star-0", "star-1", "star-2", "star-3", "star-4", "sky-line", "sky-way", "sky-text", "moon", "moon-dark", "venus", "jupiter", "mars", "saturn", "mercury"] as const;
export type Palette = Record<(typeof NAMES)[number], string> & { font: string };
export function readPalette(): Palette {
  const css = getComputedStyle(document.documentElement);
  return { ...(Object.fromEntries(NAMES.map((n) => [n, css.getPropertyValue(`--${n}`).trim()])) as Record<(typeof NAMES)[number], string>), font: css.getPropertyValue("--font-sans") };
}
export const PLANET_COLOR: Record<Planet, "venus" | "jupiter" | "mars" | "saturn" | "mercury"> = { Venus: "venus", Jupiter: "jupiter", Mars: "mars", Saturnus: "saturn", Merkurius: "mercury" };
export const glowOf = (i: number) => `glow-${(i % 5) + 1}` as "glow-1";
