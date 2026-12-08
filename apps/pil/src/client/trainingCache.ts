import type { GangTraining } from "./api";

/** Training sessions per gang on the device, refreshed like the match cache (`?since=` the newest updatedAt). */
export interface TrainingCacheEntry {
  trainings: GangTraining[];
  syncedAt: number;
}

type Store = Pick<Storage, "getItem" | "setItem">;
const defaultStore = (): Store | undefined => (typeof localStorage === "undefined" ? undefined : localStorage);
const key = (code: string) => `pil.trainings.${code}`;

/** Deleted sessions never show up in an incremental refresh, so a full fetch is made now and then. */
export const FULL_REFRESH_MS = 24 * 3_600_000;

const isTraining = (v: unknown): v is GangTraining => {
  const t = v as Partial<GangTraining> | null;
  return !!t && typeof t.id === "string" && typeof t.playerId === "string" && typeof t.updatedAt === "number" && typeof t.mode === "string" && !!t.options;
};

export function readTrainingCache(code: string, store: Store | undefined = defaultStore()): TrainingCacheEntry | null {
  try {
    const v = JSON.parse(store?.getItem(key(code)) ?? "null") as Partial<TrainingCacheEntry> | null;
    if (!v || !Array.isArray(v.trainings) || typeof v.syncedAt !== "number") return null;
    return { trainings: v.trainings.filter(isTraining), syncedAt: v.syncedAt };
  } catch {
    return null;
  }
}

export function writeTrainingCache(code: string, entry: TrainingCacheEntry, store: Store | undefined = defaultStore()): void {
  // The darts are only needed to replay a session; the lists and bests need the score alone.
  const slim = { ...entry, trainings: entry.trainings.map((t) => ({ ...t, events: [] })) };
  try { store?.setItem(key(code), JSON.stringify(slim)); } catch { /* storage full or blocked: not fatal */ }
}

export const latestTrainingUpdate = (list: readonly GangTraining[]): number | undefined =>
  list.length ? Math.max(...list.map((t) => t.updatedAt)) : undefined;

export function mergeTrainings(known: readonly GangTraining[], incoming: readonly GangTraining[]): GangTraining[] {
  const byId = new Map(known.map((t) => [t.id, t]));
  for (const t of incoming) byId.set(t.id, t);
  return [...byId.values()];
}

export const needsFullTrainingFetch = (entry: TrainingCacheEntry | null, now: number): boolean =>
  !entry || now - entry.syncedAt > FULL_REFRESH_MS;
