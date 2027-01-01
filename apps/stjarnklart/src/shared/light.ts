import { type Item, itemOf } from "./items";
import { clamp } from "./vec";

/*
 * How much the lamps take away of the sky at a place, and what that makes of each thing to find. What is known is how
 * much brighter than nature the sky is straight up (`ratio`: 0 is a natural sky, 1 twice as bright), from a model of
 * satellite pictures. The index is our own. It is not the Bortle scale, which is judged by eye over the whole sky, and
 * which the maker of the map asks not to be mixed up with it.
 */

/** Magnitudes per square arc second, as an amateur's light meter shows it: 22 is a natural sky, a city centre about 17. */
export const brightness = (ratio: number) => 22 - 2.5 * Math.log10(1 + ratio);
/** 0 for a natural sky to 10 for the middle of a large city, one step for each half magnitude. */
export const lightIndex = (ratio: number) => Math.round(clamp((22 - brightness(ratio)) * 2, 0, 10));
/** The faintest star most people can see straight up, by the usual formula (Schaefer's, as rewritten for light meters). */
export const faintest = (ratio: number) => 7.93 - 5 * Math.log10(10 ** (4.316 - brightness(ratio) / 5) + 1);

/** `luck` for what has nothing to do with the lamps. */
export type Ease = "easy" | "fair" | "hard" | "dark" | "luck";
/**
 * How hard something is to find from a place. An eye needs some margin to find a thing and not only to see that it is
 * there. Without a known `limit` it goes by what is generally so: fine in town, or in need of the dark.
 */
export function ease(x: Item, limit: number | null): Ease {
  if (x.level === 3) return "luck";
  if (limit === null || x.mag === undefined) return x.level === 1 ? "easy" : "hard";
  const spare = limit - x.mag;
  return spare >= 1.8 ? "easy" : spare >= 0.9 ? "fair" : spare >= 0.1 ? "hard" : "dark";
}
/** How the Milky Way does there, which is what most people want to know. */
export const milkyWay = (limit: number): Ease => ease(itemOf("MW")!, limit);
