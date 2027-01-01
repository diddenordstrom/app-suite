import catalog from "@/shared/catalog/sky.json";
import { ITEMS } from "@/shared/items";
import type { Vec } from "@/shared/vec";

/**
 * The stars as they are: every one the eye can see from Sweden. Each belongs to something there is to find, and is dark
 * until that is found, so that one's own sky fills up. A named star also has a name, a constellation and a distance.
 */
export interface Star { v: Vec; mag: number; tint: number; /** What lights it. */ by: string[]; /** It is itself something to find. */ item: string | null; name?: string; /** As astronomers shorten it. */ con?: string; ly?: number }
type Row = [number, number, number, number, number, number, number, string?, string?, number?];
const TINTS = [0, 0.3, 0.75, 1.3];
export const STARS: Star[] = (catalog as unknown as Row[]).map(([a, b, c, mag, ci, o, x, name, con, ly]) => {
  const own = x < 0 ? null : ITEMS[x]!;
  return { v: [a, b, c], mag, tint: TINTS.filter((t) => ci >= t).length, by: [ITEMS[o]!.id, ...(own ? [own.id] : [])], item: own?.kind === "star" ? own.id : null, name, con, ly };
});
export const litBy = (s: Star, found: ReadonlySet<string>) => s.by.find((id) => found.has(id));
const last: { found: ReadonlySet<string> | null; stars: Star[] } = { found: null, stars: [] };
/** Those that are lit, brightest first: kept between two drawings, since it is asked for in each. */
export function litStars(found: ReadonlySet<string>): Star[] {
  if (last.found !== found) { last.found = found; last.stars = STARS.filter((s) => litBy(s, found)); }
  return last.stars;
}
