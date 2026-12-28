/** The paints, light to dark, and what goes with them. Each is named for an animal. */
export type PaletteId = "utter" | "isbjorn" | "padda" | "rav" | "humla" | "gravling";
export interface Palette {
  /** One of ours, or the colours themselves for one of somebody's own: 1a2b3c-…, light to dark, and last the route's. */
  id: string;
  paints: readonly [string, string, string, string];
  /** No paint at all, only the lines; the paints are then for its sample. */
  bare?: boolean;
  /** The route, when nothing else is chosen. */
  trail: string;
  ink: string;
  softInk: string;
  /** The wall around a print, in light and in dark mode. */
  wall: readonly [string, string];
  /** Set in the dark mode of a background: what the paper is then, and what is drawn with where the paint is light. */
  night?: { paper: string; pen: string };
}
export const PALETTES: readonly (Palette & { id: PaletteId })[] = [
  { id: "utter", paints: ["#e2d5c9", "#c3ab9f", "#9c8482", "#4d3d40"], trail: "#b4553f", ink: "#3a3033", softInk: "#75686a", wall: ["#e6ddd4", "#2b2526"] },
  { id: "isbjorn", paints: ["#dfe7ec", "#b7c8d4", "#839bb0", "#2f4358"], trail: "#c57a35", ink: "#28323d", softInk: "#5f6d7a", wall: ["#dbe4ea", "#1f272e"] },
  { id: "padda", paints: ["#e6e2cf", "#c8c4a4", "#9a9a74", "#474a33"], trail: "#b8542f", ink: "#30362a", softInk: "#656b58", wall: ["#e2e1d0", "#26281f"] },
  { id: "rav", paints: ["#f0dcc6", "#e0af85", "#bf7048", "#4f2f2a"], trail: "#2f5560", ink: "#3d2b28", softInk: "#7d6459", wall: ["#efe0d1", "#2e2320"] },
  { id: "humla", paints: ["#f3e7c2", "#e6c878", "#cf9f3e", "#3d342c"], trail: "#7a3f4e", ink: "#37302a", softInk: "#75684f", wall: ["#f0e6cb", "#2a2620"] },
  { id: "gravling", bare: true, paints: ["#ececea", "#c8c8c5", "#8b8b89", "#2a2a2b"], trail: "#1c1b1c", ink: "#1c1b1c", softInk: "#666466", wall: ["#e7e6e3", "#232323"] },
];
/** One of ours; Grävling was called Tvättbjörn at first, and links with that name still lead to it. */
export const oursOf = (id: string | null) => PALETTES.find((p) => p.id === (id === "tvattbjorn" ? "gravling" : id));
export const paletteOf = (id: string | null): Palette => oursOf(id) ?? ownPalette(id) ?? PALETTES[0];
export const isOurs = (id: string): id is PaletteId => PALETTES.some((p) => p.id === id);

// ---------- one of somebody's own ----------
type Rgb = [number, number, number];
const rgb = (hex: string) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)) as Rgb;
export const mix = (a: string, b: string, t: number) => { const to = rgb(b); return `#${rgb(a).map((v, i) => Math.round(v + (to[i] - v) * t).toString(16).padStart(2, "0")).join("")}`; };
/** How much light a colour gives back, from 0 to 1. */
export const light = (hex: string) => { const [r, g, b] = rgb(hex).map((v) => { const s = v / 255; return s <= 0.04045 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4; }); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
/** How well two colours can be told apart, from 1 to 21, as in WCAG. */
export function contrast(a: string, b: string): number {
  const [low, high] = [light(a), light(b)].sort((x, y) => x - y);
  return (high + 0.05) / (low + 0.05);
}
const strong = (hex: string) => { const c = rgb(hex); return Math.max(...c) - Math.min(...c); };
const far = (a: string, b: string) => { const p = rgb(a), q = rgb(b); return Math.hypot(...p.map((v, i) => v - q[i])); };
/** Darker until it can be read on white paper. */
export function readable(hex: string, least: number): string {
  for (let t = 0; t < 1; t += 0.05) { const c = mix(hex, "#000000", t); if (contrast(c, "#ffffff") >= least) return c; }
  return "#000000";
}

/** The colours in anything pasted: a list of codes, a few lines of CSS or a link that has them in it. At most ten, none twice. */
export function coloursIn(text: string): string[] {
  const found = [...text.matchAll(/(?<![0-9a-z])(#?)([0-9a-f]{8}|[0-9a-f]{6}|[0-9a-f]{3})(?![0-9a-z])/gi)]
    // Three letters or numbers without # can be anything, and so can eight.
    .filter(([, mark, hex]) => mark || hex.length === 6)
    .map(([, , hex]) => `#${(hex.length === 3 ? [...hex].map((c) => c + c).join("") : hex.slice(0, 6)).toLowerCase()}`);
  return [...new Set(found)].slice(0, 10);
}
/** Four paints from light to dark and a route, from two colours or more: with five or more the strongest is the route. */
export function arranged(colours: readonly string[]): string | null {
  if (colours.length < 2) return null;
  let rest = [...colours], trail: string | null = null;
  if (rest.length > 4) { trail = rest.reduce((a, b) => (strong(b) > strong(a) ? b : a)); rest = rest.filter((c) => c !== trail); }
  rest.sort((a, b) => light(b) - light(a));
  const paints = [0, 1, 2, 3].map((k) => { const at = (k * (rest.length - 1)) / 3, i = Math.min(Math.floor(at), rest.length - 2); return mix(rest[i], rest[i + 1], at - i); });
  // Otherwise the one of ours that stands out the most from the paints.
  trail ??= TRAILS.map((c) => ({ hex: c.hex as string, near: Math.min(...paints.map((p) => far(p, c.hex))) })).reduce((a, b) => (b.near > a.near ? b : a)).hex;
  return [...paints, trail].map((c) => c.slice(1)).join("-");
}
export function ownPalette(id: string | null): Palette | null {
  if (!id || !/^[0-9a-f]{6}(-[0-9a-f]{6}){4}$/.test(id)) return null;
  const [a, b, c, d, trail] = id.split("-").map((h) => `#${h}`), ink = readable(mix(d, "#241f21", 0.35), 9);
  return { id, paints: [a, b, c, d], trail, ink, softInk: readable(mix(ink, "#ffffff", 0.35), 4.6), wall: [mix(a, "#f1eeea", 0.72), mix(d, "#1c1a1b", 0.75)] };
}

/** Colours for the route besides the palette's own. */
export const COAL = "#2e2a2c";
export const TRAILS = [{ id: "rost", hex: "#b4553f" }, { id: "ockra", hex: "#cf9440" }, { id: "petrol", hex: "#2f5560" }, { id: "kol", hex: COAL }] as const;
export type Way = "line" | "dashed" | "none";
