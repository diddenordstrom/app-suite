import { useCallback, useEffect, useRef, useState } from "react";
import type { MatchConfig } from "@/shared/api";
import { putMatch } from "./api";

/** What the sync needs of a stored game: its event list, which changes with every dart. */
type Syncable = { events: MatchConfig["events"] };

const DEBOUNCE_MS = 1500;

interface Options {
  /** Push right away instead of waiting: a turn ended, a leg was won or the match is over. */
  urgent: boolean;
  /** The match is over; called once a PUT of the finished match went through. */
  finished: boolean;
  onFinalSynced: () => void;
  /** The last attempt before this screen is known to have failed (e.g. the create call). */
  initiallyFailed?: boolean;
}

/**
 * Keeps the server copy of the match up to date: debounced while darts go in, immediate when a turn
 * ends. A failed PUT only sets `failed`; the next change (or the browser coming back online) retries.
 * `discard` stops all syncing, for a cancelled match. Training sessions use it too, with their own `put`.
 */
export function useMatchSync<T extends Syncable = MatchConfig>(
  code: string,
  match: T,
  { urgent, finished, onFinalSynced, initiallyFailed = false }: Options,
  put: (code: string, m: T) => Promise<unknown> = putMatch as unknown as (code: string, m: T) => Promise<unknown>,
) {
  const [failed, setFailed] = useState(initiallyFailed);
  const latest = useRef({ match, finished, onFinalSynced });
  latest.current = { match, finished, onFinalSynced };
  const sentEvents = useRef<Syncable["events"] | null>(null); // events of the last successful PUT
  const inFlight = useRef<Promise<void> | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const dead = useRef(false);

  const push = useCallback(async (): Promise<void> => {
    clearTimeout(timer.current);
    if (dead.current) return;
    if (inFlight.current) return inFlight.current; // its loop sends anything newer too
    const run = (async () => {
      for (;;) {
        const { match: m, finished: fin } = latest.current;
        if (dead.current || sentEvents.current === m.events) return;
        try { await put(code, m); } catch { setFailed(true); return; }
        sentEvents.current = m.events;
        setFailed(false);
        if (fin && !dead.current) latest.current.onFinalSynced();
      }
    })();
    inFlight.current = run;
    try { await run; } finally { inFlight.current = null; }
  }, [code, put]);

  // A change: push now when urgent, otherwise after a quiet moment.
  useEffect(() => {
    if (sentEvents.current === match.events) return;
    clearTimeout(timer.current);
    if (urgent || finished) void push();
    else timer.current = setTimeout(() => void push(), DEBOUNCE_MS);
    return () => clearTimeout(timer.current);
  }, [match.events, urgent, finished, push]);

  // Back online: retry what failed.
  useEffect(() => {
    const retry = () => { if (sentEvents.current !== latest.current.match.events) void push(); };
    window.addEventListener("online", retry);
    return () => window.removeEventListener("online", retry);
  }, [push]);

  // Leaving the screen with a pending change: send it now.
  useEffect(() => () => {
    if (!dead.current && sentEvents.current !== latest.current.match.events) void push();
  }, [push]);

  const discard = useCallback(async () => {
    dead.current = true;
    clearTimeout(timer.current);
    await inFlight.current;
  }, []);

  /** Whether `events` (this phone's latest, which may not have rendered yet) has not reached the server. */
  const pending = useCallback((events: Syncable["events"]) => sentEvents.current !== events, []);
  /** Takes `events` as what the server has (they came from it), so they are not sent back. */
  const markSynced = useCallback((events: Syncable["events"]) => { sentEvents.current = events; setFailed(false); }, []);

  return { failed, discard, pending, markSynced };
}
