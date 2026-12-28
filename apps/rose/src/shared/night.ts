/** The dark mode of a background: the same picture at night. The paper is nearly black with a little of the palette in it, the paints go from dark valleys to a light summit, and the lines are light. */
import { COAL, contrast, light, mix, type Palette } from "./palettes";

const BLACK = "#0b0a0c";
/** Darker until it gives back no more light than this. */
function down(hex: string, most: number, from = 0): string {
  for (let t = from; t < 1; t += 0.02) { const c = mix(hex, BLACK, t); if (light(c) <= most) return c; }
  return BLACK;
}
/** Lighter until it can be read on the paper. */
function up(hex: string, paper: string, least: number): string {
  for (let t = 0; t < 1; t += 0.05) { const c = mix(hex, "#ffffff", t); if (contrast(c, paper) >= least) return c; }
  return "#ffffff";
}
/** A colour made lighter with its hue kept, until it can be told from the paper; mixed with white it would only turn grey. */
export function glowing(hex: string, paper: string, least = 5.2): string {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255), high = Math.max(r, g, b), low = Math.min(r, g, b), wide = high - low, l0 = (high + low) / 2;
  const h = !wide ? 0 : high === r ? ((g - b) / wide + 6) % 6 : high === g ? (b - r) / wide + 2 : (r - g) / wide + 4, s = !wide ? 0 : Math.min(0.75, (wide / (1 - Math.abs(2 * l0 - 1))) * 1.2);
  for (let l = l0; l < 0.95; l += 0.01) {
    const a = s * Math.min(l, 1 - l), of = (n: number) => { const k = (n + h * 2) % 12; return Math.round((l - a * Math.max(-1, Math.min(k - 3, 9 - k, 1))) * 255).toString(16).padStart(2, "0"); }, c = `#${of(0)}${of(8)}${of(4)}`;
    if (contrast(c, paper) >= least) return c;
  }
  return "#ffffff";
}
/** What is black by day stays so on light paint, and `trailMarks` turns it light on the rest. */
export const trailAt = (hex: string, paper: string) => (hex === COAL || light(hex) < 0.02 ? COAL : glowing(hex, paper));

/** The same palette is the same object, as it is by day. */
const had = new Map<string, Palette>();
/** `on` is the paper of another palette, when several share one. */
export function nightOf(p: Palette, on?: string): Palette {
  if (p.night) return p;
  const paper = on ?? down(p.paints[3], 0.012, 0.68), key = `${p.id} ${!!p.bare} ${paper}`, before = had.get(key);
  if (before) return before;
  const [a, b, c] = p.paints, night: Palette = {
    ...p, paints: [mix(c, paper, 0.64), mix(c, paper, 0.5), mix(c, paper, 0.3), mix(b, a, 0.35)],
    trail: trailAt(p.trail, paper), ink: up(mix(a, "#ffffff", 0.1), paper, 9), softInk: up(mix(a, paper, 0.38), paper, 4.6), night: { paper, pen: "#1c1a1d" },
  };
  had.set(key, night);
  return night;
}

/** The colours behind a star sign at night: over the whole screen, as a patch or a disc on it, and the paper around that. */
export function groundAt(hex: string): { full: string; patch: string; paper: string } {
  // A light colour has so little hue that it would only turn grey, so it is made deeper first.
  const deep = light(hex) > 0.5 ? `#${[1, 3, 5].map((i) => Math.round(255 * (parseInt(hex.slice(i, i + 2), 16) / 255) ** 3).toString(16).padStart(2, "0")).join("")}` : hex;
  return { full: down(deep, 0.02, 0.5), patch: down(deep, 0.055, 0.2), paper: down(deep, 0.006, 0.8) };
}
