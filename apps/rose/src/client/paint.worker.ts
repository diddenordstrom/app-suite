/** Paints away from the page, so that nothing stops while it does. */
import type { Grid } from "@/shared/heights";
import { darkness, paint, shapeOf, type Dark, type Motif, type Order, type Painting, type Shape } from "@/shared/paint";
import { paletteOf, type PaletteId } from "@/shared/palettes";
import type { View } from "@/shared/places";

export interface Wish { /** What the heights are known by. */ ground: string; view: View; motif: Motif; palette: PaletteId; seed: number; free: boolean }
export interface Ask { id: number; wish: Wish; perCm: number; /** The heights, when they are others than last time. */ grid?: Grid }
export type Answer = { id: number; painting: Painting; dark: Dark } | { id: number; error: string };

let shape: Shape | null = null;
self.onmessage = ({ data: { id, wish, perCm, grid } }: MessageEvent<Ask>) => {
  try {
    if (grid) shape = shapeOf(wish.view, grid);
    if (!shape) throw new Error("no heights");
    const order: Order = { view: wish.view, motif: wish.motif, palette: paletteOf(wish.palette), seed: wish.seed, free: wish.free };
    const painting = paint(order, shape, perCm), dark = darkness(order, shape);
    self.postMessage({ id, painting, dark } satisfies Answer, { transfer: [painting.data.buffer, dark.is.buffer] });
  } catch (e) {
    self.postMessage({ id, error: String(e) } satisfies Answer);
  }
};
