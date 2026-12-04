import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { FRESH_MS, clearCache, fetchInto, markAllStale, peek, revalidate, setData, subscribe } from "./cache";
import { api, useApi, useFreshApi } from "./http";

/** A fetch stub answering GET /api/<path> from `answers`, counting calls. */
function stubFetch(answers: Record<string, unknown>) {
  const calls: string[] = [];
  vi.stubGlobal("fetch", vi.fn(async (url: string, init?: { method?: string }) => {
    calls.push(`${init?.method ?? "GET"} ${url}`);
    const body = answers[url.replace(/^\/api/, "")] ?? {};
    return { ok: true, status: 200, text: async () => JSON.stringify(body) } as Response;
  }));
  return calls;
}

function Page() {
  const { data, loading } = useApi<{ name: string }>("/home");
  return <p>{loading && !data ? "skeleton" : data?.name}</p>;
}

const deferred = <T,>() => {
  let resolve!: (v: T) => void, reject!: (e: unknown) => void;
  const promise = new Promise<T>((res, rej) => { resolve = res; reject = rej; });
  return { promise, resolve, reject };
};

beforeEach(() => clearCache());
afterEach(() => { vi.unstubAllGlobals(); vi.useRealTimers(); });

describe("api cache", () => {
  it("useFreshApi never shows a cached copy (editors seeded from it would write stale data back)", async () => {
    stubFetch({ "/home": { name: "Today" } });
    await fetchInto("/home", (p) => api(p), false);
    function Editor() {
      const { data, loading } = useFreshApi<{ name: string }>("/home");
      return <p>{loading ? "loading" : data?.name}</p>;
    }
    expect(renderToStaticMarkup(<Editor />)).toBe("<p>loading</p>");
  });

  it("renders a page seen before at once on remount, and a new one as loading", async () => {
    expect(renderToStaticMarkup(<Page />)).toBe("<p>skeleton</p>");
    stubFetch({ "/home": { name: "Today" } });
    await fetchInto("/home", (p) => api(p), false);
    // A remount reads the cache synchronously: no skeleton frame.
    expect(renderToStaticMarkup(<Page />)).toBe("<p>Today</p>");
  });

  it("revalidates in the background and tells subscribers when fresh data arrives", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    let n = 0;
    const fetcher = vi.fn(async () => ({ n: ++n }));
    await revalidate("/x", fetcher);
    expect(peek("/x")?.data).toEqual({ n: 1 });

    // Right after a fetch a second mount trusts the copy (StrictMode, two components on one key).
    await revalidate("/x", fetcher);
    expect(fetcher).toHaveBeenCalledTimes(1);

    vi.setSystemTime(Date.now() + FRESH_MS + 1);
    const seen: unknown[] = [];
    const off = subscribe("/x", () => seen.push(peek("/x")?.data));
    const p = revalidate("/x", fetcher);
    expect(peek("/x")?.data).toEqual({ n: 1 }); // the old copy stays on screen meanwhile
    expect(peek("/x")?.loading).toBe(false); // and no spinner for a background check
    await p;
    off();
    expect(peek("/x")?.data).toEqual({ n: 2 });
    expect(seen.at(-1)).toEqual({ n: 2 });
  });

  it("keeps the same object when a revalidation brings nothing new", async () => {
    const fetcher = async () => ({ a: [1, 2] });
    await fetchInto("/same", fetcher, false);
    const first = peek("/same")?.data;
    await fetchInto("/same", fetcher, true);
    expect(peek("/same")?.data).toBe(first);
  });

  it("refetches on the next mount after any successful write through api()", async () => {
    const calls = stubFetch({ "/home": { name: "Today" } });
    await revalidate("/home", (p) => api(p));
    await revalidate("/home", (p) => api(p));
    expect(calls).toEqual(["GET /api/home"]);

    await api("/checkins/2026-12-03", { method: "PUT", body: { feel: 3 } });
    await revalidate("/home", (p) => api(p));
    expect(calls).toEqual(["GET /api/home", "PUT /api/checkins/2026-12-03", "GET /api/home"]);
  });

  it("does not reuse a fetch that started before a write", async () => {
    const old = deferred<string>();
    const fetcher = vi.fn().mockReturnValueOnce(old.promise).mockResolvedValueOnce("after");
    void revalidate("/w", fetcher);
    markAllStale();
    const p = revalidate("/w", fetcher);
    old.resolve("before");
    await p;
    expect(fetcher).toHaveBeenCalledTimes(2);
    expect(peek("/w")?.data).toBe("after"); // the older answer, arriving late, does not win
  });

  it("forgets everything on clear, and a fetch for the old user cannot write afterwards", async () => {
    await fetchInto("/home", async () => ({ name: "Alice's day" }), false);
    const late = deferred<{ name: string }>();
    const p = fetchInto("/plan", () => late.promise, true);
    clearCache();
    late.resolve({ name: "old user's plan" });
    await p;
    expect(peek("/home")).toBeUndefined();
    expect(peek("/plan")).toBeUndefined();
    expect(renderToStaticMarkup(<Page />)).toBe("<p>skeleton</p>");
  });

  it("keeps the copy when a background check fails, and reports a failed reload", async () => {
    await fetchInto("/e", async () => "ok", false);
    await fetchInto("/e", async () => { throw new Error("offline"); }, false);
    expect(peek("/e")).toMatchObject({ data: "ok", error: undefined });
    await fetchInto("/e", async () => { throw new Error("offline"); }, true);
    expect(peek("/e")).toMatchObject({ data: "ok", error: "offline", loading: false });
  });

  it("lets a page append to its entry (paging) without a running fetch overwriting it", async () => {
    const slow = deferred<number[]>();
    const p = fetchInto("/list", () => slow.promise, false);
    setData<number[]>("/list", (prev) => [...(prev ?? []), 1, 2]);
    slow.resolve([9]);
    await p;
    expect(peek("/list")?.data).toEqual([1, 2]);
  });
});

describe("api", () => {
  afterEach(() => vi.unstubAllGlobals());
  it("reports the status, not a JSON parse error, when a proxy answers with HTML", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => ({ ok: false, status: 524, text: async () => "<!DOCTYPE html><html>timeout</html>" }) as unknown as Response));
    await expect(api("/sync", { method: "POST" })).rejects.toMatchObject({ status: 524, message: expect.stringContaining("524") });
  });
});
