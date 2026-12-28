import { useCallback, useEffect, useState } from "react";
import { ApiError } from "./api";

/** Fetches what a page shows, and again whenever the page comes back into view: a link that was open may have changed. */
export function useLoad<T>(get: () => Promise<T>) {
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState<"gone" | "failed" | null>(null);
  const load = useCallback(() => {
    get().then((d) => { setData(d); setError(null); }, (e: unknown) => setError(e instanceof ApiError && e.code === "gone" ? "gone" : "failed"));
  }, [get]);
  useEffect(() => {
    load();
    const back = () => { if (document.visibilityState === "visible") load(); };
    document.addEventListener("visibilitychange", back);
    return () => document.removeEventListener("visibilitychange", back);
  }, [load]);
  // Losing the net for a moment doesn't take away what is already there.
  return { data, setData, error: error === "failed" && data ? null : error, load };
}
