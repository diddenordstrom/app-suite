import { t } from "./i18n";
import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react";
import { cacheGeneration, fetchInto, markAllStale, peek, revalidate, subscribe } from "./cache";

export class ApiError extends Error {
  constructor(message: string, readonly status: number, readonly data: unknown = null) { super(message); }
}

/** `body` is sent as JSON; `file` as raw bytes (a FIT upload). */
export async function api<T = unknown>(path: string, opts: { method?: string; body?: unknown; file?: Blob } = {}): Promise<T> {
  const method = opts.method ?? (opts.body !== undefined || opts.file ? "POST" : "GET");
  const r = await fetch(`/api${path}`, {
    method,
    headers: opts.file ? { "content-type": "application/octet-stream" } : opts.body !== undefined ? { "content-type": "application/json" } : undefined,
    body: opts.file ?? (opts.body !== undefined ? JSON.stringify(opts.body) : undefined),
  });
  const text = await r.text();
  // A proxy in front of the app (a timeout, a restart) answers with an HTML page, not JSON.
  let data: { errors?: string[]; error?: string } | null;
  try { data = text ? JSON.parse(text) : null; } catch {
    throw new ApiError(t("error.requestFailed", { status: r.status }), r.status);
  }
  if (!r.ok) {
    const msg = data?.errors?.join("\n") ?? data?.error ?? t("error.requestFailed", { status: r.status });
    throw new ApiError(msg, r.status, data);
  }
  if (method !== "GET") markAllStale(); // a write: every cached copy may be out of date now
  return data as T;
}

const getJson = <T>(path: string) => api<T>(path);

/**
 * Data for `key` from the shared cache (./cache.ts): a copy seen before renders at once and is
 * refreshed in the background; the first load shows `loading`. `fetcher` must be stable (module level).
 * When the key changes, the previous key's data stays visible until the new one arrives.
 * `reload()` refetches and keeps the current data visible meanwhile.
 */
export function useCached<T>(key: string | null, fetcher: (key: string) => Promise<T>) {
  const sub = useCallback((fn: () => void) => (key ? subscribe(key, fn) : () => {}), [key]);
  const snap = () => (key ? peek<T>(key) : undefined);
  const entry = useSyncExternalStore(sub, snap, snap);
  useEffect(() => { if (key) void revalidate(key, fetcher); }, [key, fetcher]);
  const reload = useCallback(() => (key ? fetchInto(key, fetcher, true) : Promise.resolve()), [key, fetcher]);
  const last = useRef<{ data: T; gen: number } | null>(null);
  const gen = cacheGeneration();
  if (entry?.data !== undefined) last.current = { data: entry.data, gen };
  const data = entry?.data ?? (key && last.current?.gen === gen ? last.current.data : null) ?? null;
  const loading = !!key && (entry ? entry.loading || (entry.data === undefined && !entry.error) : true);
  return { data, error: entry?.error ?? null, loading, reload };
}

/** Load a GET endpoint through the cache; `reload()` refetches, keeping the old data visible meanwhile. */
export function useApi<T>(path: string | null) {
  return useCached<T>(path, getJson);
}

/**
 * Load a GET endpoint past the cache: no copy from an earlier mount, a fetch on every mount and key.
 * For data that seeds an editor or a draft once (a suggested week or block, a re-plan, the gym draft):
 * a stale copy there would be edited and written back over newer changes.
 */
export function useFreshApi<T>(path: string | null) {
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(!!path);
  const seq = useRef(0);
  const load = useCallback(async () => {
    if (!path) return;
    const n = ++seq.current;
    setLoading(true);
    try {
      const d = await api<T>(path);
      if (n === seq.current) { setData(d); setError(null); }
    } catch (e) {
      if (n === seq.current) setError((e as Error).message);
    } finally {
      if (n === seq.current) setLoading(false);
    }
  }, [path]);
  useEffect(() => { void load(); }, [load]);
  return { data, error, loading, reload: load };
}

/** Wrap an async action with busy + error state, for buttons (old D44: busy label, disabled while working). */
export function useAction<A extends unknown[]>(fn: (...args: A) => Promise<unknown>, onDone?: () => void) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const run = async (...args: A) => {
    setBusy(true);
    setError(null);
    try {
      await fn(...args);
      onDone?.();
      return true;
    } catch (e) {
      setError((e as Error).message);
      return false;
    } finally {
      setBusy(false);
    }
  };
  return { run, busy, error, setError };
}
