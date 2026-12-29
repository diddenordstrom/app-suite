/** What the world reads just now, from Open Library. Asked for seldom and kept here: the answer takes some ten seconds. */
import type { Catalogue } from "./catalogue";
import type { Found } from "../shared/api";

const FRESH = 12 * 3600_000;
const RETRY = 10 * 60_000;

export function createTrending(catalogue: Catalogue) {
  let kept: Found[] = [];
  let next = 0;
  let asking: Promise<void> | null = null;
  return async (): Promise<Found[]> => {
    if (!asking && Date.now() >= next) {
      asking = catalogue.trending().then(
        (found) => { kept = found; next = Date.now() + FRESH; },
        // What was there last stays until it answers again.
        (e: unknown) => { console.warn(`trending: ${(e as Error).message}`); next = Date.now() + RETRY; },
      ).finally(() => { asking = null; });
    }
    if (!kept.length && asking) await asking;
    return kept;
  };
}
export type Trending = ReturnType<typeof createTrending>;
