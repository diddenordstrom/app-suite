import { describe, expect, it } from "vitest";
import { FULL_REFRESH_MS, type GangMatch, latestUpdate, mergeMatches, needsFullFetch, readCache, writeCache } from "./matchCache";

const m = (id: string, updatedAt: number): GangMatch => ({
  id, game: "501", out: "double", legsToWin: 1, players: [{ guest: "A" }], events: [], startedAt: 1, finishedAt: null, winnerIndex: null, updatedAt,
});

const memStore = () => {
  const d = new Map<string, string>();
  return { getItem: (k: string) => d.get(k) ?? null, setItem: (k: string, v: string) => void d.set(k, v) };
};

describe("match cache", () => {
  it("finds the newest update", () => {
    expect(latestUpdate([])).toBeUndefined();
    expect(latestUpdate([m("a", 3), m("b", 9), m("c", 5)])).toBe(9);
  });
  it("replaces by id and keeps the rest", () => {
    const merged = mergeMatches([m("a", 1), m("b", 1)], [m("b", 2), m("c", 2)]);
    expect(merged.map((x) => `${x.id}${x.updatedAt}`).sort()).toEqual(["a1", "b2", "c2"]);
  });
  it("round-trips through storage and drops junk", () => {
    const store = memStore();
    writeCache("ABCDE", { matches: [m("a", 1)], syncedAt: 5 }, store);
    expect(readCache("ABCDE", store)?.matches).toHaveLength(1);
    store.setItem("pil.matches.X", JSON.stringify({ matches: [{ id: 1 }, m("ok", 1)], syncedAt: 1 }));
    expect(readCache("X", store)?.matches.map((x) => x.id)).toEqual(["ok"]);
    store.setItem("pil.matches.Y", "{nope");
    expect(readCache("Y", store)).toBeNull();
    expect(readCache("Z", store)).toBeNull();
  });
  it("fetches everything without a cache or when it is old", () => {
    expect(needsFullFetch(null, 1)).toBe(true);
    expect(needsFullFetch({ matches: [], syncedAt: 1000 }, 1000 + FULL_REFRESH_MS - 1)).toBe(false);
    expect(needsFullFetch({ matches: [], syncedAt: 1000 }, 1000 + FULL_REFRESH_MS + 1)).toBe(true);
  });
});
