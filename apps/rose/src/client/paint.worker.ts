/** Paints away from the page, so that nothing stops while it does. */
import type { Grid } from "@/shared/heights";
import type { Frame } from "@/shared/edge";
import { nightOf } from "@/shared/night";
import { darkness, paint, piecesShape, shapeOf, type Dark, type Motif, type Order, type Painting, type Pieces, type Shape } from "@/shared/paint";
import { paletteOf, type Palette } from "@/shared/palettes";
import { unpainted } from "@/shared/parks";
import type { View } from "@/shared/places";

export interface Wish { /** What the heights are known by. */ ground: string; view: View; motif: Motif; palette: string; seed: number; free: boolean; /** The dark paper it is painted on, for the dark mode. */ night?: string; /** When it isn't the one that stands. */ page?: Frame; /** The palettes of several grounds, each with whether it is painted. */ each?: readonly (readonly [string, boolean])[] }
export interface Ask { id: number; wish: Wish; perCm: number; /** The heights, when they are others than last time. */ grid?: Grid | Pieces }
export type Answer = { id: number; painting: Painting; dark: Dark } | { id: number; error: string };

/** The same palette is the same object, which is how its coats are known. */
const had = new Map<string, Palette>();
const lit = (id: string, night?: string) => (night ? nightOf(paletteOf(id), night) : paletteOf(id));
function alike(id: string, wet: boolean, night?: string): Palette {
  const key = `${id} ${wet} ${night}`, palette = had.get(key) ?? (wet ? lit(id, night) : unpainted(lit(id, night)));
  had.set(key, palette);
  return palette;
}
let shape: Shape | null = null;
self.onmessage = ({ data: { id, wish, perCm, grid } }: MessageEvent<Ask>) => {
  try {
    if (grid) shape = "pieces" in grid ? piecesShape(grid) : shapeOf(wish.view, grid, wish.page);
    if (!shape) throw new Error("no heights");
    const order: Order = { view: wish.view, motif: wish.motif, palette: lit(wish.palette, wish.night), seed: wish.seed, free: wish.free, each: wish.each?.map(([id, wet]) => alike(id, wet, wish.night)) };
    const painting = paint(order, shape, perCm), dark = darkness(order, shape);
    self.postMessage({ id, painting, dark } satisfies Answer, { transfer: [painting.data.buffer, dark.is.buffer] });
  } catch (e) {
    self.postMessage({ id, error: String(e) } satisfies Answer);
  }
};
