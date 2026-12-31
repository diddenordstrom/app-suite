import { useCallback, useEffect, useState } from "react";
import type { Room } from "@/shared/api";
import { act, ApiError, getRoom, liveUrl, type Action } from "./api";

export type Send = (action: Action, body?: object) => Promise<boolean>;
type Fault = ApiError["code"];

/**
 * Follows a game. A phone that has been in Spotify or asleep may hold a stream that is dead without knowing it, so a
 * new one is opened each time the page comes back.
 */
export function useRoom(code: string, key: string | null) {
  const [room, setRoom] = useState<Room | null>(null);
  const [error, setError] = useState<Fault | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let es: EventSource | null = null, over = false;
    const open = () => {
      es?.close();
      es = new EventSource(liveUrl(code, key));
      es.onmessage = (e: MessageEvent<string>) => { setRoom(JSON.parse(e.data) as Room); setError(null); };
      // The stream says nothing about why it failed, so the page asks. Losing the net for a moment changes nothing on it.
      es.onerror = () => { getRoom(code, key).then((r) => { if (!over) setRoom(r); }, (err: unknown) => { if (!over && err instanceof ApiError) { setError(err.code); if (err.code === "gone") es?.close(); } }); };
    };
    const back = () => { if (document.visibilityState === "visible") open(); };
    open();
    document.addEventListener("visibilitychange", back);
    return () => { over = true; es?.close(); document.removeEventListener("visibilitychange", back); };
  }, [code, key]);

  const send: Send = useCallback(async (action, body = {}) => {
    setBusy(true);
    try {
      setRoom(await act(code, key, action, body));
      setError(null);
      return true;
    } catch (err) {
      // "late": somebody else was quicker, and the stream already shows what happened.
      const fault = err instanceof ApiError ? err.code : "server";
      if (fault !== "late") setError(fault);
      return false;
    } finally { setBusy(false); }
  }, [code, key]);

  return { room, error, busy, send };
}

/** Keeps the screen on: the TV, and the main phone while people scan its code. */
export function useAwake(on = true) {
  useEffect(() => {
    if (!on || !("wakeLock" in navigator)) return;
    let lock: WakeLockSentinel | null = null, over = false;
    const ask = () => { if (document.visibilityState === "visible") navigator.wakeLock.request("screen").then((l) => { if (over) void l.release(); else lock = l; }, () => undefined); };
    ask();
    document.addEventListener("visibilitychange", ask);
    return () => { over = true; document.removeEventListener("visibilitychange", ask); void lock?.release(); };
  }, [on]);
}
