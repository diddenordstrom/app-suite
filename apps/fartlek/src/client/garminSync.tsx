import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from "react";
import { Link, useNavigate } from "react-router-dom";
import { t } from "./i18n";
import { api } from "./http";
import { markAllStale } from "./cache";
import type { GarminInfo } from "./types";
import type { Reveal } from "./reveal";

export interface NewRun { id: string; name: string }
export interface SyncResult { added: number; details: number; moreDetails: number; newRuns?: NewRun[]; reveal?: Reveal }

interface SyncState {
  /** A sync is running, whether started by the button, by visiting the app or in another tab. */
  busy: boolean;
  error: string | null;
  result: SyncResult | null;
  /** Bumps after every finished sync, so pages can reload their data. */
  version: number;
  /** Runs a sync brought in that were not opened for you: an automatic sync, or several at once. Shown as a banner until dismissed. */
  fresh: NewRun[];
  dismissFresh: () => void;
  /** What the runs of a button-pressed sync did to the race bid; shown as a sheet until closed. */
  reveal: Reveal | null;
  dismissReveal: () => void;
  run: () => Promise<void>;
}

const Ctx = createContext<SyncState>({ busy: false, error: null, result: null, version: 0, fresh: [], dismissFresh: () => {}, reveal: null, dismissReveal: () => {}, run: async () => {} });

/**
 * One sync state for the whole app (Garmin, or intervals.icu standing in for it). On load it asks the server whether a sync is running
 * or due (last one over an hour ago); if so it starts or joins it. No polling.
 */
export function SyncProvider({ enabled, children }: { enabled: boolean; children: ReactNode }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<SyncResult | null>(null);
  const [version, setVersion] = useState(0);
  const [fresh, setFresh] = useState<NewRun[]>([]);
  const [reveal, setReveal] = useState<Reveal | null>(null);
  const nav = useNavigate();
  const running = useRef<Promise<void> | null>(null);

  const start = useCallback((auto: boolean) => {
    if (running.current) return running.current;
    setBusy(true);
    setError(null);
    const p = api<SyncResult | { skipped: true }>(`/sync${auto ? "?auto=1" : ""}`, { method: "POST" })
      .then((r) => {
        markAllStale(); // new activities touch every page: no cached copy is trusted without a refetch
        if ("skipped" in r) return;
        setResult(r);
        setVersion((v) => v + 1);
        const runs = r.newRuns ?? [];
        if (r.reveal) setReveal(r.reveal);
        // The button pressed and exactly one run in: open it. Otherwise (a visit's own sync, or several runs) a banner, so the screen is never taken over.
        if (!auto && runs.length === 1) nav(`/activities/${encodeURIComponent(runs[0].id)}`);
        else if (runs.length) setFresh(runs);
      })
      .catch((e: Error) => {
        markAllStale();
        setError(e.message);
        setVersion((v) => v + 1); // lastError on the server changed
      })
      .finally(() => {
        running.current = null;
        setBusy(false);
      });
    running.current = p;
    return p;
  }, [nav]);

  useEffect(() => {
    if (!enabled) return;
    api<GarminInfo>("/garmin")
      .then((g) => { if (g.source && (g.syncing || g.autoSyncDue)) void start(true); })
      .catch(() => {}); // the pages show their own load errors
  }, [enabled, start]);

  const run = useCallback(() => start(false), [start]);
  return <Ctx.Provider value={{ busy, error, result, version, fresh, dismissFresh: () => setFresh([]), reveal, dismissReveal: () => setReveal(null), run }}>{children}</Ctx.Provider>;
}

export const useSync = () => useContext(Ctx);

/** Reload a page's data whenever a sync finishes. */
export function useReloadOnSync(reload: () => unknown) {
  const { version } = useSync();
  const first = useRef(true);
  useEffect(() => {
    if (first.current) { first.current = false; return; }
    void reload();
  }, [version]); // eslint-disable-line react-hooks/exhaustive-deps
}

/** "New run: … Open", for runs a sync brought in without opening them. Goes away when dismissed or followed. */
export function NewRunBanner() {
  const { fresh, dismissFresh } = useSync();
  if (!fresh.length) return null;
  const one = fresh.length === 1 ? fresh[0] : null;
  return (
    <div role="status" className="mb-4 flex items-center justify-between gap-3 rounded-lg border border-border bg-card px-4 py-2 text-sm">
      <span>{one ? t("sync.newRun", { name: one.name }) : t("sync.newRuns", { count: fresh.length })}</span>
      <span className="flex shrink-0 items-center gap-3">
        <Link className="font-medium underline" to={one ? `/activities/${encodeURIComponent(one.id)}` : "/activities"} onClick={dismissFresh}>{t("sync.open")}</Link>
        <button type="button" className="text-muted-foreground" aria-label={t("sync.dismiss")} onClick={dismissFresh}>✕</button>
      </span>
    </div>
  );
}
