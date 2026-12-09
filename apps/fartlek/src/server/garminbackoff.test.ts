import { describe, expect, it } from "vitest";
import { createGarminProvider, exchangeKey, TOKEN_BACKOFF, TOKEN_PATH, tokenLogLine, type TokenStore } from "./providers/garmin";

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
  it("after a 5xx sends no token request for a day, Sync now included; a token after that clears it", async () => {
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
    const provider = () => createGarminProvider({ baseUrl: "https://g.test", apiKey: "k", tokens, fetchFn, now: () => clock });

    await expect(provider().activities(0)).rejects.toThrow(/refusing this server/);
    expect(tokenCalls).toBe(1);
    expect(tokens.state.blockedUntil).toBe(clock + TOKEN_BACKOFF.ms);

    // Any sync during the day doesn't reach Garmin.
    clock += 23 * 3600_000;
    await expect(provider().activities(0)).rejects.toThrow(/waits before asking again/);
    expect(tokenCalls).toBe(1);

    // After the day it tries again; a token ends the back-off.
    clock += 3600_000 + 1;
    answer = 200;
    expect(await provider().activities(0)).toEqual([]);
    expect(tokenCalls).toBe(2);
    expect(tokens.state.blockedUntil).toBeNull();
  });

  it("a wrong key (401) starts no back-off", async () => {
    const tokens = memoryStore();
    const fetchFn = (async () => new Response("", { status: 401 })) as unknown as typeof fetch;
    await expect(createGarminProvider({ baseUrl: "https://g.test", apiKey: "k", tokens, fetchFn }).activities(0)).rejects.toThrow(/rejected the API key/);
    expect(tokens.state.blockedUntil).toBeNull();
  });

  it("sends the token request through the relay when one is set, with its secret", async () => {
    const seen: { url: string; secret: string | null; auth: string | null }[] = [];
    const fetchFn = (async (url: string | URL, init?: RequestInit) => {
      const h = new Headers(init?.headers);
      seen.push({ url: String(url), secret: h.get("x-relay-secret"), auth: h.get("authorization") });
      return h.get("x-relay-secret") === "s3cret" ? new Response('"x.e30.y"') : new Response("", { status: 407 });
    }) as typeof fetch;
    const relay = { url: "https://relay.test/", secret: "s3cret" };
    expect((await exchangeKey("https://g.test", "k-1", fetchFn, relay)).token).toBe("x.e30.y");
    expect(seen[0]).toEqual({ url: "https://relay.test/", secret: "s3cret", auth: "ApiKey k-1" });
    await expect(exchangeKey("https://g.test", "k-1", fetchFn, { ...relay, secret: "wrong" })).rejects.toThrow(/relay refused Fartlek/);
  });
  it("through the relay waits a few hours after a 5xx, not a day", async () => {
    const tokens = memoryStore();
    const clock = 1_000_000_000_000;
    const fetchFn = (async () => new Response("", { status: 500 })) as unknown as typeof fetch;
    const relay = { url: "https://relay.test/", secret: "s" };
    await expect(createGarminProvider({ baseUrl: "https://g.test", apiKey: "k", tokens, fetchFn, relay, now: () => clock }).activities(0)).rejects.toThrow(/through the relay too/);
    expect(tokens.state.blockedUntil).toBe(clock + TOKEN_BACKOFF.relayMs);
    expect(TOKEN_BACKOFF.relayMs).toBeLessThan(TOKEN_BACKOFF.ms);
  });

  it("logs each token request with the relay's egress address and data centre", () => {
    const r = new Response("", { status: 500, headers: { "x-relay-egress-ip": "203.0.113.7", "x-relay-colo": "ARN" } });
    expect(tokenLogLine(500, true, r)).toBe("garmin token: HTTP 500 via relay (egress 203.0.113.7, colo ARN)");
    expect(tokenLogLine(200, true, new Response(""))).toBe("garmin token: HTTP 200 via relay");
    expect(tokenLogLine(500, false)).toBe("garmin token: HTTP 500 direct");
  });
});
