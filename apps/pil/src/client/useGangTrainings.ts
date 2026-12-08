import { useCallback, useEffect, useRef, useState } from "react";
import { getTrainings, type GangTraining } from "./api";
import {
  type TrainingCacheEntry, latestTrainingUpdate, mergeTrainings, needsFullTrainingFetch, readTrainingCache, writeTrainingCache,
} from "./trainingCache";

/** Per gang, for this page load; the localStorage copy carries it across loads. */
const memory = new Map<string, TrainingCacheEntry>();
const known = (code: string): TrainingCacheEntry | null => memory.get(code) ?? readTrainingCache(code);

export interface GangTrainings {
  trainings: GangTraining[];
  /** True until the first data (cached or fetched) is there. */
  loading: boolean;
  failed: boolean;
}

/**
 * Every training session of a gang, fetched once and then refreshed incrementally on mount and when the tab gets
 * focus again, like useGangMatches. Bests and summaries only use finished sessions, so the caller passes them on
 * to trainingBest / trainingSummary as they are.
 */
export function useGangTrainings(code: string): GangTrainings {
  const [entry, setEntry] = useState<TrainingCacheEntry | null>(() => known(code));
  const [failed, setFailed] = useState(false);
  const inFlight = useRef(false);

  useEffect(() => { setEntry(known(code)); setFailed(false); }, [code]);

  const refresh = useCallback(async () => {
    if (inFlight.current) return;
    inFlight.current = true;
    try {
      const cur = known(code);
      const full = needsFullTrainingFetch(cur, Date.now());
      const incoming = await getTrainings(code, full ? undefined : latestTrainingUpdate(cur!.trainings));
      const next: TrainingCacheEntry = { trainings: full ? incoming : mergeTrainings(cur!.trainings, incoming), syncedAt: full ? Date.now() : cur!.syncedAt };
      memory.set(code, next);
      writeTrainingCache(code, next);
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

  return { trainings: entry?.trainings ?? [], loading: !entry && !failed, failed };
}
