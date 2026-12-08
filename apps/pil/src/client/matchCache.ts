import type { StatMatch } from "@/shared/stats";

/** A match as the matches endpoint returns it; `updatedAt` drives the incremental refresh. */
export type GangMatch = StatMatch & { updatedAt: number; /** Server revision; absent in caches from before it existed. */ rev?: number };

/** What is kept per gang on the device. `syncedAt` is when the last full fetch happened. */
export interface CacheEntry {
  matches: GangMatch[];
  syncedAt: number;
}

type Store = Pick<Storage, "getItem" | "setItem">;
const defaultStore = (): Store | undefined => (typeof localStorage === "undefined" ? undefined : localStorage);
const key = (code: string) => `pil.matches.${code}`;

/** Deleted matches never show up in an incremental refresh, so a full fetch is made now and then. */
export const FULL_REFRESH_MS = 24 * 3_600_000;

const isMatch = (v: unknown): v is GangMatch => {
  const m = v as Partial<GangMatch> | null;
  return !!m && typeof m.id === "string" && typeof m.updatedAt === "number" && typeof m.startedAt === "number" && Array.isArray(m.players) && Array.isArray(m.events);
};

export function readCache(code: string, store: Store | undefined = defaultStore()): CacheEntry | null {
  try {
    const v = JSON.parse(store?.getItem(key(code)) ?? "null") as Partial<CacheEntry> | null;
    if (!v || !Array.isArray(v.matches) || typeof v.syncedAt !== "number") return null;
    return { matches: v.matches.filter(isMatch), syncedAt: v.syncedAt };
  } catch {
    return null;
  }
}

export function writeCache(code: string, entry: CacheEntry, store: Store | undefined = defaultStore()): void {
  try { store?.setItem(key(code), JSON.stringify(entry)); } catch { /* storage full or blocked: not fatal */ }
}

/** The newest updatedAt, the `since` of the next refresh; undefined for an empty cache. */
export const latestUpdate = (matches: readonly GangMatch[]): number | undefined =>
  matches.length ? Math.max(...matches.map((m) => m.updatedAt)) : undefined;

/** Incoming matches replace known ones by id; the rest is kept. */
export function mergeMatches(known: readonly GangMatch[], incoming: readonly GangMatch[]): GangMatch[] {
  const byId = new Map(known.map((m) => [m.id, m]));
  for (const m of incoming) byId.set(m.id, m);
  return [...byId.values()];
}

/** Whether the next refresh should fetch everything instead of only what changed. */
export const needsFullFetch = (entry: CacheEntry | null, now: number): boolean =>
  !entry || now - entry.syncedAt > FULL_REFRESH_MS;
