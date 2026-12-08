import { useCallback, useEffect, useRef, useState } from "react";
import { getMatches } from "./api";
import { type CacheEntry, type GangMatch, latestUpdate, mergeMatches, needsFullFetch, readCache, writeCache } from "./matchCache";

/** Per gang, for this page load; the localStorage copy carries it across loads. */
const memory = new Map<string, CacheEntry>();

const known = (code: string): CacheEntry | null => memory.get(code) ?? readCache(code);

export interface GangMatches {
  matches: GangMatch[];
  /** True until the first data (cached or fetched) is there. */
  loading: boolean;
  /** The last refresh failed; cached matches, if any, are still shown. */
  failed: boolean;
}

/**
 * Every match of a gang, fetched once and then refreshed incrementally (`?since=` the newest updatedAt) on
 * mount and whenever the tab gets focus again. Cached in memory and in localStorage per gang. Stats only use
 * finished matches, so the caller filters; the local active match is not included.
 */
export function useGangMatches(code: string): GangMatches {
  const [entry, setEntry] = useState<CacheEntry | null>(() => known(code));
  const [failed, setFailed] = useState(false);
  const inFlight = useRef(false);

  useEffect(() => { setEntry(known(code)); setFailed(false); }, [code]);

  const refresh = useCallback(async () => {
    if (inFlight.current) return;
    inFlight.current = true;
    try {
      const cur = known(code);
      const full = needsFullFetch(cur, Date.now());
      const since = full ? undefined : latestUpdate(cur!.matches);
      const incoming = await getMatches(code, since);
      const next: CacheEntry = { matches: full ? incoming : mergeMatches(cur!.matches, incoming), syncedAt: full ? Date.now() : cur!.syncedAt };
      memory.set(code, next);
      writeCache(code, next);
      setEntry(next);
      setFailed(false);
    } catch {
      setFailed(true);
    } finally {
      inFlight.current = false;
    }
  }, [code]);

  useEffect(() => {
    void refresh();
    const onVisible = () => { if (document.visibilityState === "visible") void refresh(); };
    window.addEventListener("focus", onVisible);
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      window.removeEventListener("focus", onVisible);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [refresh]);

  return { matches: entry?.matches ?? [], loading: !entry && !failed, failed };
}
