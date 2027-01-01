/** Talking to the server, and a small cache by path so that going back shows the page at once while it loads again. */
import { useCallback, useEffect, useState, useSyncExternalStore } from "react";
import { t } from "./i18n";

export class ApiError extends Error {
  /** `reason`: what the server called it, for a page that can say more. */
  constructor(message: string, readonly status: number, readonly reason?: string) { super(message); }
}

const failure = (status: number) =>
  status === 401 ? t("error.unauthorized") : status === 403 ? t("error.forbidden") : status === 404 ? t("error.notFound")
    : status >= 500 ? t("error.server") : t("error.requestFailed", { status });

export async function api<T = unknown>(method: string, path: string, body?: unknown): Promise<T> {
  // Every write carries a JSON content-type, which the server's CSRF check asks for.
  const write = method !== "GET";
  let res: Response;
  try {
    res = await fetch(`/api${path}`, { method, headers: write ? { "content-type": "application/json" } : undefined, body: write ? JSON.stringify(body ?? {}) : undefined });
  } catch { throw new ApiError(t("error.network"), 0); }
  const data: unknown = await res.json().catch(() => null);
  if (!res.ok) throw new ApiError(failure(res.status), res.status, (data as { error?: string } | null)?.error);
  return data as T;
}

interface Entry { data?: unknown; error?: ApiError }
const cache = new Map<string, Entry>();
const mounted = new Map<string, Set<() => void>>();
const EMPTY: Entry = {};
/** Answers that were asked for before the last change are thrown away. */
let round = 0;

async function load(path: string) {
  const asked = round;
  let next: Entry;
  try { next = { data: await api("GET", path) }; } catch (e) {
    const error = e as ApiError;
    // Losing the net for a moment doesn't take away what is already there.
    next = error.status === 0 || error.status >= 500 ? { data: cache.get(path)?.data, error } : { error };
  }
  if (asked !== round) return;
  cache.set(path, next);
  mounted.get(path)?.forEach((f) => f());
}

/** After a change: what is on the screen loads again, and resolves when it has. */
export async function refresh() {
  round++;
  await Promise.all([...mounted].filter(([, s]) => s.size).map(([p]) => load(p)));
}
export const forgetAll = () => { round++; cache.clear(); };

export function useQuery<T>(path: string | null) {
  const subscribe = useCallback((cb: () => void) => {
    if (!path) return () => {};
    const set = mounted.get(path) ?? new Set();
    mounted.set(path, set);
    set.add(cb);
    void load(path);
    const back = () => { if (document.visibilityState === "visible") void load(path); };
    document.addEventListener("visibilitychange", back);
    return () => { set.delete(cb); document.removeEventListener("visibilitychange", back); };
  }, [path]);
  const entry = useSyncExternalStore(subscribe, () => (path ? cache.get(path) ?? EMPTY : EMPTY));
  return { data: entry.data as T | undefined, error: entry.data === undefined ? entry.error : undefined };
}

/** Runs something that changes things, with what a button needs to know. */
export function useAction() {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [alive] = useState({ now: true });
  useEffect(() => { alive.now = true; return () => { alive.now = false; }; }, [alive]);
  const run = useCallback(async (fn: () => Promise<unknown>) => {
    setBusy(true);
    setError(null);
    try { await fn(); return true; } catch (e) {
      if (alive.now) setError(e instanceof Error ? e.message : String(e));
      return false;
    } finally { if (alive.now) setBusy(false); }
  }, [alive]);
  return { run, busy, error };
}
