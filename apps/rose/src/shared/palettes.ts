/** The paints, light to dark, and what goes with them. Each is named for an animal. */
export type PaletteId = "utter" | "isbjorn" | "padda" | "rav" | "tvattbjorn";
export interface Palette {
  id: PaletteId;
  paints: readonly [string, string, string, string];
  /** No paint at all, only the lines; the paints are then for its sample. */
  bare?: boolean;
  /** The route, when nothing else is chosen. */
  trail: string;
  ink: string;
  softInk: string;
  /** The wall around a print, in light and in dark mode. */
  wall: readonly [string, string];
}
export const PALETTES: readonly Palette[] = [
  { id: "utter", paints: ["#e2d5c9", "#c3ab9f", "#9c8482", "#4d3d40"], trail: "#b4553f", ink: "#3a3033", softInk: "#75686a", wall: ["#e6ddd4", "#2b2526"] },
  { id: "isbjorn", paints: ["#dfe7ec", "#b7c8d4", "#839bb0", "#2f4358"], trail: "#c57a35", ink: "#28323d", softInk: "#5f6d7a", wall: ["#dbe4ea", "#1f272e"] },
  { id: "padda", paints: ["#e6e2cf", "#c8c4a4", "#9a9a74", "#474a33"], trail: "#b8542f", ink: "#30362a", softInk: "#656b58", wall: ["#e2e1d0", "#26281f"] },
  { id: "rav", paints: ["#f0dcc6", "#e0af85", "#bf7048", "#4f2f2a"], trail: "#2f5560", ink: "#3d2b28", softInk: "#7d6459", wall: ["#efe0d1", "#2e2320"] },
  { id: "tvattbjorn", bare: true, paints: ["#ececea", "#c8c8c5", "#8b8b89", "#2a2a2b"], trail: "#1c1b1c", ink: "#1c1b1c", softInk: "#666466", wall: ["#e7e6e3", "#232323"] },
];
export const paletteOf = (id: string | null) => PALETTES.find((p) => p.id === id) ?? PALETTES[0];

/** Colours for the route besides the palette's own. */
export const TRAILS = [{ id: "rost", hex: "#b4553f" }, { id: "ockra", hex: "#cf9440" }, { id: "petrol", hex: "#2f5560" }, { id: "kol", hex: "#2e2a2c" }] as const;
export type Way = "line" | "dashed" | "none";
