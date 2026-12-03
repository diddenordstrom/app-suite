/**
 * A small stale-while-revalidate cache for GET data, so a page that was seen before renders at once
 * when it mounts again (a tab switch) and refreshes in the background (docs/decisions/fartlek-instant-tabs.md).
 *
 * - Entries live for the whole page load, keyed by API path (or another key for a custom loader).
 * - Every mount revalidates, unless the entry was fetched in the last moment and nothing changed since.
 * - A successful write through `api()` marks every entry stale (`markAllStale`), so the next mount
 *   refetches instead of trusting a recent copy; the page that wrote still calls its own `reload()`.
 * - `clearCache()` forgets everything (sign-out, another user, demo switch).
 */

export interface Entry<T = unknown> {
  data?: T;
  error?: string;
  /** A fetch the user waits for is running: the first load, or `reload()`. Background revalidation does not set it. */
  loading: boolean;
  /** When the data was fetched, and the write count at the time (see `markAllStale`). */
  at: number;
  mark: number;
}

type Fetcher<T> = (key: string) => Promise<T>;
interface Slot {
  entry: Entry;
  seq: number;
  inflight?: { p: Promise<void>; mark: number };
  fetcher?: Fetcher<unknown>;
  listeners: Set<() => void>;
}

/** Within this long of a fetch, with no write since, a mount trusts the copy (dedupes StrictMode and twin consumers). */
export const FRESH_MS = 2000;

const slots = new Map<string, Slot>();
let writes = 0;
let generation = 0;

function slot(key: string): Slot {
  let s = slots.get(key);
  if (!s) slots.set(key, (s = { entry: { loading: false, at: 0, mark: -1 }, seq: 0, listeners: new Set() }));
  return s;
}

function update(s: Slot, patch: Partial<Entry>) {
  s.entry = { ...s.entry, ...patch };
  for (const l of s.listeners) l();
}

/** Keep the old object when nothing changed, so a revalidation that brings nothing new re-renders nothing. */
function same(a: unknown, b: unknown) {
  if (a === undefined) return false;
  try { return JSON.stringify(a) === JSON.stringify(b); } catch { return false; }
}

export function peek<T>(key: string): Entry<T> | undefined {
  return slots.get(key)?.entry as Entry<T> | undefined;
}

export function subscribe(key: string, fn: () => void): () => void {
  const s = slot(key);
  s.listeners.add(fn);
  return () => { s.listeners.delete(fn); };
}

/** Counts cache resets; a hook only carries data over from an earlier key within one generation. */
export const cacheGeneration = () => generation;

/**
 * Fetch `key` now. `foreground`: someone waits for it (shows `loading`, and an error replaces nothing
 * but is reported). In the background, an error with data at hand is ignored: the copy stays on screen.
 * Only the newest fetch of a key may write its result.
 */
export function fetchInto<T>(key: string, fetcher: Fetcher<T>, foreground: boolean): Promise<void> {
  const s = slot(key);
  s.fetcher = fetcher as Fetcher<unknown>;
  const seq = ++s.seq, gen = generation, mark = writes;
  const current = () => gen === generation && seq === s.seq;
  if (foreground || s.entry.data === undefined) update(s, { loading: true });
  const p = fetcher(key).then(
    (d) => { if (current()) update(s, { data: same(s.entry.data, d) ? s.entry.data : d, error: undefined, loading: false, at: Date.now(), mark }); },
    (e: unknown) => {
      if (!current()) return;
      const message = e instanceof Error ? e.message : String(e);
      update(s, foreground || s.entry.data === undefined ? { error: message, loading: false } : { loading: false });
    },
  ).finally(() => { if (s.inflight?.p === p) s.inflight = undefined; });
  s.inflight = { p, mark };
  return p;
}

/** On mount: refetch in the background unless a fresh copy is at hand or an up-to-date fetch is already running. */
export function revalidate<T>(key: string, fetcher: Fetcher<T>): Promise<void> {
  const s = slots.get(key);
  if (s?.inflight && s.inflight.mark === writes) return s.inflight.p;
  if (s && s.entry.data !== undefined && s.entry.mark === writes && Date.now() - s.entry.at < FRESH_MS) return Promise.resolve();
  return fetchInto(key, fetcher, false);
}

/** Change an entry in place (e.g. append a page loaded on demand); a fetch already running for it no longer writes. */
export function setData<T>(key: string, fn: (prev: T | undefined) => T) {
  const s = slot(key);
  s.seq++;
  s.inflight = undefined;
  update(s, { data: fn(s.entry.data as T | undefined), error: undefined, loading: false, at: Date.now(), mark: writes });
}

/** Something was written: no copy is fresh any more, so every next mount refetches. */
export function markAllStale() {
  writes++;
}

/** Forget everything (sign-out, another user, demo). Keys still on screen fetch again at once. */
export function clearCache() {
  generation++;
  writes++;
  for (const [key, s] of [...slots]) {
    s.seq++;
    s.inflight = undefined;
    if (!s.listeners.size) { slots.delete(key); continue; }
    update(s, { data: undefined, error: undefined, loading: false, at: 0, mark: -1 });
    if (s.fetcher) void fetchInto(key, s.fetcher, true);
  }
}

/** Settles when every fetch running now has (for a transition that waits for the new data before it shows it). */
export function pendingFetches(): Promise<void> {
  return Promise.all([...slots.values()].flatMap((s) => (s.inflight ? [s.inflight.p] : []))).then(() => undefined);
}
