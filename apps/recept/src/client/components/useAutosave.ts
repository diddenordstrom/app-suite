import { useCallback, useEffect, useRef, useState } from "react";

const PAUSE = 700;

/**
 * Saves `value` a moment after it was last changed, one save at a time so that the last one wins. `flush` saves what is
 * left at once and says whether it is safe to leave. null = not whole enough to save (a recipe without a name).
 */
export function useAutosave<T>(value: T | null, save: (value: T) => Promise<unknown>, onError: (err: unknown) => void) {
  const [status, setStatus] = useState<"" | "saving" | "saved">("");
  const text = JSON.stringify(value);
  const kept = useRef(text);
  const running = useRef<Promise<boolean> | null>(null);
  const stopped = useRef(false);
  const now = useRef({ value, text, save, onError });
  useEffect(() => { now.current = { value, text, save, onError }; });

  const flush = useCallback(async (): Promise<boolean> => {
    while (running.current) await running.current;
    const { value: v, text: x, save: put, onError: tell } = now.current;
    if (stopped.current || x === kept.current) return true;
    if (v === null) return false;
    running.current = (async () => {
      setStatus("saving");
      try { await put(v); kept.current = x; setStatus("saved"); return true; } catch (err) { setStatus(""); tell(err); return false; } finally { running.current = null; }
    })();
    return running.current;
  }, []);

  useEffect(() => {
    if (text === kept.current) return;
    const timer = setTimeout(() => void flush(), PAUSE);
    return () => clearTimeout(timer);
  }, [text, flush]);
  // Left by a swipe, or put away in the middle of it.
  useEffect(() => {
    const away = () => { if (document.visibilityState === "hidden") void flush(); };
    document.addEventListener("visibilitychange", away);
    return () => { document.removeEventListener("visibilitychange", away); void flush(); };
  }, [flush]);

  /** Before the thing itself is removed: nothing more is saved. */
  const stop = useCallback(async () => { stopped.current = true; while (running.current) await running.current; }, []);
  return { status, flush, stop };
}
