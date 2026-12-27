/** Paints away from the page, so that nothing stops while it does. */
import type { Grid } from "@/shared/heights";
import { darkness, paint, shapeOf, type Dark, type Motif, type Order, type Painting, type Shape } from "@/shared/paint";
import { paletteOf, type PaletteId } from "@/shared/palettes";
import { placeOf, type PlaceId } from "@/shared/places";

export interface Wish { place: PlaceId; motif: Motif; palette: PaletteId; seed: number; free: boolean }
export interface Ask { id: number; wish: Wish; perCm: number; /** The heights, the first time a place is painted. */ grid?: Grid }
export type Answer = { id: number; painting: Painting; dark: Dark } | { id: number; error: string };

const shapes = new Map<PlaceId, Shape>();
self.onmessage = ({ data: { id, wish, perCm, grid } }: MessageEvent<Ask>) => {
  try {
    const place = placeOf(wish.place)!;
    if (grid) shapes.set(place.id, shapeOf(place, grid));
    const shape = shapes.get(place.id)!, order: Order = { place, motif: wish.motif, palette: paletteOf(wish.palette), seed: wish.seed, free: wish.free };
    const painting = paint(order, shape, perCm), dark = darkness(order, shape);
    self.postMessage({ id, painting, dark } satisfies Answer, { transfer: [painting.data.buffer, dark.is.buffer] });
  } catch (e) {
    self.postMessage({ id, error: String(e) } satisfies Answer);
  }
};
