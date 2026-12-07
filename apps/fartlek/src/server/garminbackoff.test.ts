import { describe, expect, it } from "vitest";
import { createGarminProvider, TOKEN_BACKOFF, TOKEN_PATH, type TokenStore } from "./providers/garmin";

/** A token store in memory, back-off included. */
function memoryStore(): TokenStore & { state: { blockedUntil: number | null; triedAt: number | null } } {
  let tok: { token: string; exp: number } | null = null;
  const state = { blockedUntil: null as number | null, triedAt: null as number | null };
  return {
    state,
    get: () => tok,
    set: (token, exp) => { tok = token ? { token, exp } : null; },
    backoff: () => ({ ...state }),
    setBackoff: (v) => {
      if (v.blockedUntil !== undefined) state.blockedUntil = v.blockedUntil;
      if (v.triedAt !== undefined) state.triedAt = v.triedAt;
    },
  };
}

describe("Garmin token back-off", () => {
  it("after a 5xx sends no token request for a day; Sync now gets one try an hour; a token clears it", async () => {
    let clock = 1_000_000_000_000;
    let answer = 500;
    let tokenCalls = 0;
    const fetchFn = (async (url: string | URL) => {
      const u = new URL(String(url));
      if (u.pathname === TOKEN_PATH) {
        tokenCalls++;
        if (answer !== 200) return new Response("", { status: answer });
        const payload = Buffer.from(JSON.stringify({ exp: Math.floor(clock / 1000) + 86400 })).toString("base64url");
        return new Response(`x.${payload}.y`);
      }
      return Response.json([]);
    }) as typeof fetch;
    const tokens = memoryStore();
    const provider = (manual = false) => createGarminProvider({ baseUrl: "https://g.test", apiKey: "k", tokens, fetchFn, manual, now: () => clock });

    await expect(provider().activities(0)).rejects.toThrow(/refusing this server/);
    expect(tokenCalls).toBe(1);
    expect(tokens.state.blockedUntil).toBe(clock + TOKEN_BACKOFF.ms);

    // Automatic syncs and an early "Sync now" don't reach Garmin.
    clock += 10 * 60_000;
    await expect(provider().activities(0)).rejects.toThrow(/waits before asking again/);
    await expect(provider(true).activities(0)).rejects.toThrow(/waits before asking again/);
    expect(tokenCalls).toBe(1);

    // An hour after the last try, "Sync now" may try; another refusal starts a new day of waiting.
    clock += TOKEN_BACKOFF.manualMs;
    await expect(provider(true).activities(0)).rejects.toThrow(/refusing this server/);
    expect(tokenCalls).toBe(2);
    expect(tokens.state.blockedUntil).toBe(clock + TOKEN_BACKOFF.ms);

    // After the day, the automatic sync tries again, and a token ends the back-off.
    clock += TOKEN_BACKOFF.ms + 1;
    answer = 200;
    expect(await provider().activities(0)).toEqual([]);
    expect(tokenCalls).toBe(3);
    expect(tokens.state.blockedUntil).toBeNull();
  });

  it("a wrong key (401) starts no back-off", async () => {
    const tokens = memoryStore();
    const fetchFn = (async () => new Response("", { status: 401 })) as unknown as typeof fetch;
    await expect(createGarminProvider({ baseUrl: "https://g.test", apiKey: "k", tokens, fetchFn }).activities(0)).rejects.toThrow(/rejected the API key/);
    expect(tokens.state.blockedUntil).toBeNull();
  });
});
