import { randomUUID } from "node:crypto";
import { Hono } from "hono";
import { setSignedCookie } from "hono/cookie";
import { beforeEach, describe, expect, it } from "vitest";
import { createApp, CHANGE_CODE_LIMIT, CREATE_GANG_LIMIT, MAX_BODY_BYTES, UNKNOWN_CODE_LIMIT } from "./app";
import { CODE_ALPHABET } from "./codes";
import { loadConfig } from "./config";
import { createDb } from "./db";
import { gangs, matches, players, sessions, trainings, users } from "./db/schema";

let t = 1_000_000;
let app: ReturnType<typeof createApp>;
/** Dev mode signs in a user who is always an admin; `ANON` acts signed out. `signedInApp` is oidc mode with a signed-in user outside the admin group. */
const devConfig = loadConfig({} as NodeJS.ProcessEnv);
const ANON = "dev_anon=1";
const makeApp = (config = devConfig) => createApp(createDb(":memory:"), config, { now: () => (t += 10) });

const oidcConfig = loadConfig({ AUTH_MODE: "oidc", OIDC_ISSUER: "https://i", OIDC_CLIENT_ID: "c", SESSION_SECRET: "x".repeat(32) } as NodeJS.ProcessEnv);
/** A cookie signed like server-kit signs its own, for the session row and the groups claim planted below. */
async function signedCookie(name: string, value: string) {
  const a = new Hono();
  a.get("/", async (c) => { await setSignedCookie(c, name, value, oidcConfig.sessionSecret); return c.text("ok"); });
  return (await a.request("/")).headers.get("set-cookie")!.split(";")[0];
}
/** An oidc-mode app and the cookie of a user signed in with the given groups (as Pocket ID would have sent them at sign-in). */
async function signedInApp(groups: string[]) {
  const db = createDb(":memory:");
  const user = db.insert(users).values({ sub: "someone", email: "someone@example.com", name: "Someone", createdAt: 0 }).returning().get();
  db.insert(sessions).values({ id: "sid-1", userId: user.id, expiresAt: Date.now() + 3_600_000 }).run();
  const cookie = `${await signedCookie("sid", "sid-1")}; ${await signedCookie("grp", JSON.stringify({ sub: "someone", groups }))}`;
  return { app: createApp(db, oidcConfig, { now: () => (t += 10) }), cookie };
}
beforeEach(() => {
  t = 1_000_000;
  app = makeApp();
});

const call = (method: string, path: string, body?: unknown, ip = "1.1.1.1", cookie?: string, target = app) =>
  target.request(`/api${path}`, {
    method,
    headers: { "content-type": "application/json", "cf-connecting-ip": ip, ...(cookie ? { cookie } : {}) },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
const json = async <T = any>(r: Response): Promise<T> => r.json() as Promise<T>; // eslint-disable-line @typescript-eslint/no-explicit-any

async function newGang(name = "Pub", ip = "2.2.2.2") {
  const r = await call("POST", "/gangs", { name }, ip);
  expect(r.status).toBe(201);
  return (await json<{ code: string }>(r)).code;
}
async function addPlayer(code: string, name: string) {
  const r = await call("POST", `/gangs/${code}/players`, { name });
  expect(r.status).toBe(201);
  return (await json<{ id: string }>(r)).id;
}

const T20 = { type: "dart", dart: { segment: 20, multiplier: 3 } };
const T19 = { type: "dart", dart: { segment: 19, multiplier: 3 } };
const D12 = { type: "dart", dart: { segment: 12, multiplier: 2 } };
/** 501 in nine darts: 3x T20, 3x T20, T20 + T19 + D12 (60+60+60+60+60+60+60+57+24 = 501). */
const nineDarter = [T20, T20, T20, T20, T20, T20, T20, T19, D12];
const matchBody = (playerId: string, over: Record<string, unknown> = {}) => ({
  game: "501", out: "double", legsToWin: 1, players: [{ playerId }], events: nineDarter, startedAt: 5000, ...over,
});

describe("server", () => {
  it("answers the health check", async () => {
    expect(await json(await call("GET", "/health"))).toEqual({ ok: true, demo: false });
  });

  it("reads its settings from the environment and rejects nonsense", () => {
    const c = loadConfig({} as NodeJS.ProcessEnv);
    expect(c).toMatchObject({ port: 3600, databasePath: "./data/app.db", adminGroup: "admin", authMode: "dev" });
    expect(loadConfig({ PORT: "3000", DATABASE_PATH: "/x.db", PUBLIC_URL: "https://p" } as NodeJS.ProcessEnv)).toMatchObject({ port: 3000, databasePath: "/x.db", publicUrl: "https://p" });
    expect(() => loadConfig({ PORT: "abc" } as NodeJS.ProcessEnv)).toThrow();
  });

  it("reads the admin group from ADMIN_GROUP, default admin", () => {
    expect(loadConfig({ ADMIN_GROUP: " owners " } as NodeJS.ProcessEnv).adminGroup).toBe("owners");
  });

  it("needs a long session secret in production now that it signs sign-in cookies", () => {
    const prod = { NODE_ENV: "production", AUTH_MODE: "oidc", OIDC_ISSUER: "https://i", OIDC_CLIENT_ID: "c" };
    expect(() => loadConfig({ ...prod, SESSION_SECRET: "short" } as NodeJS.ProcessEnv)).toThrow(/SESSION_SECRET/);
    expect(loadConfig({ ...prod, SESSION_SECRET: "x".repeat(32) } as NodeJS.ProcessEnv).authMode).toBe("oidc");
  });
});

describe("gangs", () => {
  it("creates a gang with a 5-character code from the safe alphabet", async () => {
    const r = await call("POST", "/gangs", { name: "  Pub darts " });
    expect(r.status).toBe(201);
    const g = await json(r);
    expect(g).toMatchObject({ name: "Pub darts", players: [] });
    expect(g.code).toHaveLength(5);
    expect([...g.code].every((ch: string) => CODE_ALPHABET.includes(ch))).toBe(true);
  });

  it("rejects a missing or empty name", async () => {
    expect((await call("POST", "/gangs", {})).status).toBe(400);
    expect((await call("POST", "/gangs", { name: "  " })).status).toBe(400);
    const bad = await app.request("/api/gangs", { method: "POST", body: "nope" });
    expect(bad.status).toBe(400);
  });

  it("looks a gang up case-insensitively and renames it", async () => {
    const code = await newGang();
    const g = await json(await call("GET", `/gangs/${code.toLowerCase()}`));
    expect(g).toEqual({ code, name: "Pub", players: [] });
    const r = await call("PATCH", `/gangs/${code.toLowerCase()}`, { name: "Bar" });
    expect((await json(r)).name).toBe("Bar");
    expect((await json(await call("GET", `/gangs/${code}`))).name).toBe("Bar");
    expect((await call("PATCH", `/gangs/${code}`, { name: 5 })).status).toBe(400);
  });

  it("answers 404 for an unknown code and 429 after too many misses from one IP", async () => {
    for (let i = 0; i < UNKNOWN_CODE_LIMIT.max; i++) expect((await call("GET", "/gangs/ZZZZZ")).status).toBe(404);
    expect((await call("GET", "/gangs/ZZZZZ")).status).toBe(429);
    // Blocked even for a real code, but other IPs are unaffected.
    const code = await newGang();
    expect((await call("GET", `/gangs/${code}`)).status).toBe(429);
    expect((await call("GET", `/gangs/${code}`, undefined, "9.9.9.9")).status).toBe(200);
    // The window passes.
    t += UNKNOWN_CODE_LIMIT.windowMs;
    expect((await call("GET", `/gangs/${code}`)).status).toBe(200);
  });

  it("does not count requests for known codes against the limit", async () => {
    const code = await newGang();
    for (let i = 0; i < UNKNOWN_CODE_LIMIT.max + 5; i++) expect((await call("GET", `/gangs/${code}`)).status).toBe(200);
  });

  it("limits gang creation per IP", async () => {
    for (let i = 0; i < CREATE_GANG_LIMIT.max; i++) expect((await call("POST", "/gangs", { name: "g" }, "3.3.3.3")).status).toBe(201);
    expect((await call("POST", "/gangs", { name: "g" }, "3.3.3.3")).status).toBe(429);
    expect((await call("POST", "/gangs", { name: "g" }, "4.4.4.4")).status).toBe(201);
  });
});

describe("players", () => {
  it("adds, lists, rejects duplicates ignoring case, renames and archives", async () => {
    const code = await newGang();
    const anna = await addPlayer(code, " Anna ");
    const bo = await addPlayer(code, "Bo");
    expect((await call("POST", `/gangs/${code}/players`, { name: "ANNA" })).status).toBe(409);
    expect((await call("POST", `/gangs/${code}/players`, { name: "" })).status).toBe(400);
    expect((await call("POST", `/gangs/${code}/players`, { name: "x".repeat(31) })).status).toBe(400);

    expect((await call("PATCH", `/gangs/${code}/players/${bo}`, { name: "anna" })).status).toBe(409);
    expect(await json(await call("PATCH", `/gangs/${code}/players/${anna}`, { name: "ANNA" }))).toEqual({ id: anna, name: "ANNA", archived: false });
    expect(await json(await call("PATCH", `/gangs/${code}/players/${bo}`, { archived: true }))).toEqual({ id: bo, name: "Bo", archived: true });
    expect((await call("PATCH", `/gangs/${code}/players/${bo}`, { archived: "yes" })).status).toBe(400);
    expect((await call("PATCH", `/gangs/${code}/players/${bo}`, {})).status).toBe(400);
    expect((await call("PATCH", `/gangs/${code}/players/${randomUUID()}`, { archived: true })).status).toBe(404);

    const g = await json(await call("GET", `/gangs/${code}`));
    expect(g.players).toEqual([{ id: anna, name: "ANNA", archived: false }, { id: bo, name: "Bo", archived: true }]);
  });

  it("allows the same name in different gangs and hides players across gangs", async () => {
    const a = await newGang("A");
    const b = await newGang("B");
    const pa = await addPlayer(a, "Anna");
    await addPlayer(b, "Anna");
    expect((await call("PATCH", `/gangs/${b}/players/${pa}`, { archived: true })).status).toBe(404);
  });
});

describe("matches", () => {
  it("derives finishedAt and winnerIndex from a replayed nine-darter, ignoring client values", async () => {
    const code = await newGang();
    const p = await addPlayer(code, "Anna");
    const id = randomUUID();
    const r = await call("PUT", `/gangs/${code}/matches/${id}`, matchBody(p, { finishedAt: 1, winnerIndex: 5 }));
    expect(r.status).toBe(200);
    const m = await json(r);
    expect(m).toMatchObject({ id, game: "501", out: "double", legsToWin: 1, players: [{ playerId: p }], startedAt: 5000, winnerIndex: 0 });
    expect(m.finishedAt).toBe(m.updatedAt);
    expect(m.events).toHaveLength(9);
  });

  it("leaves an unfinished match open", async () => {
    const code = await newGang();
    const p = await addPlayer(code, "Anna");
    const m = await json(await call("PUT", `/gangs/${code}/matches/${randomUUID()}`, matchBody(p, { events: [T20] })));
    expect(m.finishedAt).toBeNull();
    expect(m.winnerIndex).toBeNull();
  });

  it("is idempotent: the same id twice is one row, updated, and keeps finishedAt", async () => {
    const code = await newGang();
    const p = await addPlayer(code, "Anna");
    const id = randomUUID();
    const first = await json(await call("PUT", `/gangs/${code}/matches/${id}`, matchBody(p, { events: [T20] })));
    const second = await json(await call("PUT", `/gangs/${code}/matches/${id}`, matchBody(p)));
    const third = await json(await call("PUT", `/gangs/${code}/matches/${id}`, matchBody(p)));
    expect(second.updatedAt).toBeGreaterThan(first.updatedAt);
    expect(third.finishedAt).toBe(second.finishedAt);
    const list = await json(await call("GET", `/gangs/${code}/matches`));
    expect(list).toHaveLength(1);
    expect(list[0].events).toHaveLength(9);
  });

  describe("live matches on several phones", () => {
    const putAt = (code: string, id: string, p: string, events: unknown[], baseRev?: number) =>
      call("PUT", `/gangs/${code}/matches/${id}`, matchBody(p, { events, ...(baseRev === undefined ? {} : { baseRev }) }));

    it("bumps rev on every change, and not on a repeat", async () => {
      const code = await newGang();
      const p = await addPlayer(code, "Anna");
      const id = randomUUID();
      expect((await json(await putAt(code, id, p, []))).rev).toBe(0);
      expect((await json(await putAt(code, id, p, [T20], 0))).rev).toBe(1);
      const again = await json(await putAt(code, id, p, [T20], 0)); // a retry with the old base: same events, so fine
      expect(again.rev).toBe(1);
      expect((await json(await putAt(code, id, p, [T20, T20], 1))).rev).toBe(2);
    });

    it("refuses a write based on an older revision and sends the current match", async () => {
      const code = await newGang();
      const p = await addPlayer(code, "Anna");
      const id = randomUUID();
      await putAt(code, id, p, [], 0);
      await putAt(code, id, p, [T20], 0); // phone A: rev 1
      const r = await putAt(code, id, p, [T19], 0); // phone B never saw A's dart
      expect(r.status).toBe(409);
      const body = await json(r);
      expect(body.match.rev).toBe(1);
      expect(body.match.events).toEqual([T20]);
      expect(await json(await call("GET", `/gangs/${code}/matches/${id}`))).toMatchObject({ rev: 1, events: [T20] });
      // Without baseRev (an older client) the last write still wins.
      expect((await putAt(code, id, p, [T19])).status).toBe(200);
      expect((await call("PUT", `/gangs/${code}/matches/${id}`, matchBody(p, { events: [], baseRev: -1 }))).status).toBe(400);
    });

    it("serves one match only to its own gang", async () => {
      const a = await newGang("A");
      const b = await newGang("B", "3.3.3.3");
      const p = await addPlayer(a, "Anna");
      const id = randomUUID();
      await putAt(a, id, p, []);
      expect((await call("GET", `/gangs/${a}/matches/${id}`)).status).toBe(200);
      expect((await call("GET", `/gangs/${b}/matches/${id}`)).status).toBe(404);
      expect((await call("GET", `/gangs/${a}/matches/not-a-uuid`)).status).toBe(404);
      expect((await call("GET", `/gangs/${b}/matches/${id}/live`)).status).toBe(404);
    });

    it("streams the match, every change, followers and the cancel", async () => {
      const code = await newGang();
      const p = await addPlayer(code, "Anna");
      const id = randomUUID();
      await putAt(code, id, p, []);
      const ac = new AbortController();
      const r = await app.request(`/api/gangs/${code}/matches/${id}/live`, { signal: ac.signal });
      expect(r.headers.get("content-type")).toContain("text/event-stream");
      const reader = r.body!.getReader();
      const dec = new TextDecoder();
      let buf = "";
      const messages = () => buf.split("\n").filter((l) => l.startsWith("data:")).map((l) => JSON.parse(l.slice(5)));
      const until = async (n: number) => { while (messages().length < n) buf += dec.decode((await reader.read()).value); };
      await until(1);
      expect(messages()[0]).toMatchObject({ type: "match", viewers: 1, players: [], match: { id, rev: 0, events: [] } });
      await until(2);
      expect(messages()[1]).toEqual({ type: "viewers", viewers: 1, players: [] });
      // A second phone that says it is Anna; an unknown id counts as nobody.
      const ac2 = new AbortController();
      const r2 = await app.request(`/api/gangs/${code}/matches/${id}/live?player=${p}`, { signal: ac2.signal });
      const r2reader = r2.body!.getReader();
      await until(3);
      expect(messages()[2]).toEqual({ type: "viewers", viewers: 2, players: [p] });
      ac2.abort();
      await r2reader.cancel().catch(() => undefined);
      await until(4);
      expect(messages()[3]).toEqual({ type: "viewers", viewers: 1, players: [] });
      const ac3 = new AbortController();
      const r3 = await app.request(`/api/gangs/${code}/matches/${id}/live?player=${randomUUID()}`, { signal: ac3.signal });
      const r3reader = r3.body!.getReader();
      await until(5);
      expect(messages()[4]).toEqual({ type: "viewers", viewers: 2, players: [] });
      ac3.abort();
      await r3reader.cancel().catch(() => undefined);
      await until(6);
      await putAt(code, id, p, [T20], 0);
      await until(7);
      expect(messages()[6]).toMatchObject({ type: "match", viewers: 1, players: [], match: { rev: 1, events: [T20] } });
      await call("DELETE", `/gangs/${code}/matches/${id}`);
      await until(8);
      expect(messages()[7]).toEqual({ type: "deleted" });
      ac.abort();
      await reader.cancel().catch(() => undefined);
    });
  });

  it("scores cricket with no out rule", async () => {
    const code = await newGang();
    const p = await addPlayer(code, "Anna");
    const r = await call("PUT", `/gangs/${code}/matches/${randomUUID()}`, { game: "cricket", legsToWin: 1, players: [{ playerId: p }, { guest: "Gäst" }], events: [T20], startedAt: 1 });
    expect(r.status).toBe(200);
    expect((await json(r)).out).toBeNull();
    expect((await call("PUT", `/gangs/${code}/matches/${randomUUID()}`, { game: "cricket", out: "double", legsToWin: 1, players: [{ guest: "G" }], events: [], startedAt: 1 })).status).toBe(400);
  });

  it("rejects bad input with 400", async () => {
    const code = await newGang();
    const p = await addPlayer(code, "Anna");
    const put = (body: unknown, id: string = randomUUID()) => call("PUT", `/gangs/${code}/matches/${id}`, body);
    const bad = { segment: 21, multiplier: 1 };
    expect((await put(matchBody(p, { events: [{ type: "dart", dart: bad }] }))).status).toBe(400);
    expect((await put(matchBody(p, { events: [{ type: "dart", dart: { segment: 25, multiplier: 3 } }] }))).status).toBe(400);
    expect((await put(matchBody(p, { events: [{ type: "nope" }] }))).status).toBe(400);
    expect((await put(matchBody(p, { events: new Array(5001).fill({ type: "endTurn" }) }))).status).toBe(400);
    expect((await put(matchBody(p, { game: "701" }))).status).toBe(400);
    expect((await put(matchBody(p, { out: undefined }))).status).toBe(400);
    expect((await put(matchBody(p, { legsToWin: 4 }))).status).toBe(400);
    expect((await put(matchBody(p, { startedAt: "now" }))).status).toBe(400);
    expect((await put(matchBody(p, { players: [] }))).status).toBe(400);
    expect((await put(matchBody(p, { players: Array.from({ length: 9 }, (_, i) => ({ guest: `G${i}` })) }))).status).toBe(400);
    expect((await put(matchBody(p, { players: [{ playerId: p }, { playerId: p }] }))).status).toBe(400);
    expect((await put(matchBody(p), "not-a-uuid")).status).toBe(400);
  });

  it("accepts a ghost match and replays it with the ghost's turns", async () => {
    const code = await newGang();
    const p = await addPlayer(code, "Anna");
    const ghost = { average: 1, checkout: 0, label: "form" };
    const put = (body: unknown) => call("PUT", `/gangs/${code}/matches/${randomUUID()}`, body);
    const r = await put(matchBody(p, { players: [{ playerId: p }, { ghost }] }));
    expect(r.status).toBe(200);
    const m = await json(r);
    expect(m.players[1]).toEqual({ ghost: { ...ghost, game: "x01" } });
    expect(m.events).toHaveLength(9);
    expect(m.winnerIndex).toBe(0);
    expect(m.finishedAt).not.toBeNull();
    // Unfinished: only the player's darts are stored, the ghost's turns are not.
    const open = await json(await put(matchBody(p, { players: [{ playerId: p }, { ghost }], events: nineDarter.slice(0, 3) })));
    expect(open.finishedAt).toBeNull();
    expect(open.events).toHaveLength(3);
  });

  it("rejects ghosts that break the rules", async () => {
    const code = await newGang();
    const p = await addPlayer(code, "Anna");
    const q = await addPlayer(code, "Ben");
    const ghost = { average: 50, checkout: 0.2, label: "best" };
    const put = (body: unknown) => call("PUT", `/gangs/${code}/matches/${randomUUID()}`, body);
    const ok = (players: unknown[], over: Record<string, unknown> = {}) => put(matchBody(p, { players, events: [], ...over }));
    expect((await ok([{ playerId: p }, { ghost }])).status).toBe(200);
    expect((await ok([{ playerId: p }, { ghost }], { game: "cricket", out: null })).status).toBe(400);
    expect((await ok([{ playerId: p }, { playerId: q }, { ghost }])).status).toBe(400);
    expect((await ok([{ ghost }, { playerId: p }])).status).toBe(400);
    expect((await ok([{ guest: "Gus" }, { ghost }])).status).toBe(400);
    expect((await ok([{ ghost }])).status).toBe(400);
    expect((await ok([{ playerId: p }, { ghost }, { ghost }])).status).toBe(400);
    for (const bad of [{ average: 0 }, { average: 181 }, { average: "50" }, { checkout: -0.1 }, { checkout: 1.1 }, { label: "worst" }, { label: undefined }])
      expect((await ok([{ playerId: p }, { ghost: { ...ghost, ...bad } }])).status).toBe(400);
    // A dart on the ghost's turn (an end-turn hands it over, then a second player's dart) is refused.
    expect((await ok([{ playerId: p }, { ghost }], { events: [{ type: "endTurn" }, T20] })).status).toBe(200);
  });

  it("accepts a Cricket ghost under the same rules", async () => {
    const code = await newGang();
    const p = await addPlayer(code, "Anna");
    const q = await addPlayer(code, "Ben");
    const ghost = { game: "cricket", mpr: 2.4, label: "form" };
    const put = (body: unknown) => call("PUT", `/gangs/${code}/matches/${randomUUID()}`, body);
    const ok = (players: unknown[], over: Record<string, unknown> = {}) => put(matchBody(p, { game: "cricket", out: null, players, events: [], ...over }));
    const r = await ok([{ playerId: p }, { ghost }], { events: [T20, T20, T20] });
    expect(r.status).toBe(200);
    const m = await json(r);
    expect(m.players[1]).toEqual({ ghost });
    expect(m.events).toHaveLength(3);
    expect((await ok([{ playerId: p }, { ghost: { ...ghost, mpr: 0 } }])).status).toBe(200);
    expect((await ok([{ playerId: p }, { ghost: { ...ghost, mpr: 9 } }])).status).toBe(200);
    // The profile has to be for the game played, and the same seat rules apply.
    expect((await ok([{ playerId: p }, { ghost: { average: 50, checkout: 0.2, label: "form" } }])).status).toBe(400);
    expect((await put(matchBody(p, { players: [{ playerId: p }, { ghost }] }))).status).toBe(400);
    expect((await ok([{ playerId: p }, { playerId: q }, { ghost }])).status).toBe(400);
    expect((await ok([{ ghost }, { playerId: p }])).status).toBe(400);
    expect((await ok([{ ghost }])).status).toBe(400);
    expect((await ok([{ guest: "Gus" }, { ghost }])).status).toBe(400);
    for (const bad of [{ mpr: -1 }, { mpr: 9.5 }, { mpr: "2" }, { mpr: undefined }, { label: "worst" }, { game: "darts" }])
      expect((await ok([{ playerId: p }, { ghost: { ...ghost, ...bad } }])).status).toBe(400);
  });

  it("still replays an x01 ghost stored without a game", async () => {
    const code = await newGang();
    const p = await addPlayer(code, "Anna");
    const ghost = { average: 1, checkout: 0, label: "form" };
    const r = await call("PUT", `/gangs/${code}/matches/${randomUUID()}`, matchBody(p, { players: [{ playerId: p }, { ghost: { ...ghost, game: "x01" } }] }));
    expect(r.status).toBe(200);
    expect((await json(r)).winnerIndex).toBe(0);
  });

  it("rejects a player id from another gang, accepts guests", async () => {
    const a = await newGang("A");
    const b = await newGang("B");
    const pa = await addPlayer(a, "Anna");
    const pb = await addPlayer(b, "Bo");
    expect((await call("PUT", `/gangs/${a}/matches/${randomUUID()}`, matchBody(pb))).status).toBe(400);
    expect((await call("PUT", `/gangs/${a}/matches/${randomUUID()}`, matchBody(randomUUID()))).status).toBe(400);
    const r = await call("PUT", `/gangs/${a}/matches/${randomUUID()}`, matchBody(pa, { players: [{ guest: "Kalle" }, { playerId: pa }], events: [] }));
    expect(r.status).toBe(200);
    expect((await json(r)).players).toEqual([{ guest: "Kalle" }, { playerId: pa }]);
  });

  it("filters by since, newest first", async () => {
    const code = await newGang();
    const p = await addPlayer(code, "Anna");
    const ids = [randomUUID(), randomUUID(), randomUUID()];
    const stamps: number[] = [];
    for (const id of ids) stamps.push((await json(await call("PUT", `/gangs/${code}/matches/${id}`, matchBody(p, { events: [] })))).updatedAt);
    const all = await json(await call("GET", `/gangs/${code}/matches`));
    expect(all.map((m: { id: string }) => m.id)).toEqual([...ids].reverse());
    const since = await json(await call("GET", `/gangs/${code}/matches?since=${stamps[0]}`));
    expect(since.map((m: { id: string }) => m.id)).toEqual([ids[2], ids[1]]);
    expect((await call("GET", `/gangs/${code}/matches?since=abc`)).status).toBe(400);
  });

  it("deletes a match", async () => {
    const code = await newGang();
    const p = await addPlayer(code, "Anna");
    const id = randomUUID();
    await call("PUT", `/gangs/${code}/matches/${id}`, matchBody(p));
    expect((await call("DELETE", `/gangs/${code}/matches/${id}`)).status).toBe(204);
    expect(await json(await call("GET", `/gangs/${code}/matches`))).toEqual([]);
    expect((await call("DELETE", `/gangs/${code}/matches/${id}`)).status).toBe(404);
  });

  it("keeps matches private to their gang", async () => {
    const a = await newGang("A");
    const b = await newGang("B");
    const pa = await addPlayer(a, "Anna");
    const id = randomUUID();
    await call("PUT", `/gangs/${a}/matches/${id}`, matchBody(pa));
    expect(await json(await call("GET", `/gangs/${b}/matches`))).toEqual([]);
    expect((await call("PUT", `/gangs/${b}/matches/${id}`, matchBody(pa, { players: [{ guest: "G" }], events: [] }))).status).toBe(404);
    expect((await call("DELETE", `/gangs/${b}/matches/${id}`)).status).toBe(404);
    const stillA = await json(await call("GET", `/gangs/${a}/matches`));
    expect(stillA).toHaveLength(1);
    expect(stillA[0].players).toEqual([{ playerId: pa }]);
  });

  it("refuses a body over the size limit", async () => {
    const code = await newGang();
    const r = await call("PUT", `/gangs/${code}/matches/${randomUUID()}`, { pad: "x".repeat(MAX_BODY_BYTES) });
    expect(r.status).toBe(413);
  });
});

describe("trainings", () => {
  const D20 = { type: "dart", dart: { segment: 20, multiplier: 2 } };
  const body = (playerId: string, over: Record<string, unknown> = {}) => ({
    playerId,
    mode: "checkout",
    options: { range: { fixed: 40 }, dartsPerAttempt: 3 },
    events: [D20],
    startedAt: 7000,
    ...over,
  });
  const url = (code: string, id: string = randomUUID()) => `/gangs/${code}/trainings/${id}`;

  it("stores an unfinished session without a score", async () => {
    const code = await newGang();
    const p = await addPlayer(code, "Anna");
    const r = await call("PUT", url(code), body(p, { finishedAt: 1, score: 99 }));
    expect(r.status).toBe(200);
    expect(await json(r)).toMatchObject({ playerId: p, mode: "checkout", finishedAt: null, score: null, startedAt: 7000 });
  });

  it("derives finishedAt and score by replay and keeps finishedAt on later saves", async () => {
    const code = await newGang();
    const p = await addPlayer(code, "Anna");
    const id = randomUUID();
    const events = Array.from({ length: 10 }, () => D20);
    const done = await json(await call("PUT", url(code, id), body(p, { events })));
    expect(done.score).toBe(10);
    expect(done.finishedAt).toEqual(done.updatedAt);
    const again = await json(await call("PUT", url(code, id), body(p, { events })));
    expect(again.finishedAt).toBe(done.finishedAt);
    expect(again.updatedAt).toBeGreaterThan(done.updatedAt);
    const clock = await json(await call("PUT", url(code), { playerId: p, mode: "clock", options: { ring: "single" }, events: [], startedAt: 1 }));
    expect(clock).toMatchObject({ score: null, options: { ring: "single" } });
    const bob = await json(await call("PUT", url(code), { playerId: p, mode: "bobs27", options: {}, events: [], startedAt: 1 }));
    expect(bob.finishedAt).toBeNull();
  });

  it("lists, filters by since and deletes", async () => {
    const code = await newGang();
    const p = await addPlayer(code, "Anna");
    const ids = [randomUUID(), randomUUID()];
    const stamps: number[] = [];
    for (const id of ids) stamps.push((await json(await call("PUT", url(code, id), body(p)))).updatedAt);
    const all = await json(await call("GET", `/gangs/${code}/trainings`));
    expect(all.map((x: { id: string }) => x.id)).toEqual([ids[1], ids[0]]);
    expect((await json(await call("GET", `/gangs/${code}/trainings?since=${stamps[0]}`))).map((x: { id: string }) => x.id)).toEqual([ids[1]]);
    expect((await call("GET", `/gangs/${code}/trainings?since=abc`)).status).toBe(400);
    expect((await call("DELETE", url(code, ids[0]))).status).toBe(204);
    expect((await call("DELETE", url(code, ids[0]))).status).toBe(404);
    expect(await json(await call("GET", `/gangs/${code}/trainings`))).toHaveLength(1);
  });

  it("rejects invalid sessions with 400", async () => {
    const code = await newGang();
    const p = await addPlayer(code, "Anna");
    const put = (b: unknown, id: string = randomUUID()) => call("PUT", url(code, id), b);
    expect((await put(body(p), "not-a-uuid")).status).toBe(400);
    expect((await put(body(p, { mode: "golf" }))).status).toBe(400);
    expect((await put(body(p, { options: { range: "41-100", dartsPerAttempt: 5 } }))).status).toBe(400);
    expect((await put(body(p, { options: { range: { fixed: 159 }, dartsPerAttempt: 3 } }))).status).toBe(400);
    expect((await put(body(p, { options: { range: "9-10", dartsPerAttempt: 3 } }))).status).toBe(400);
    expect((await put({ playerId: p, mode: "clock", options: { ring: "quad" }, events: [], startedAt: 1 })).status).toBe(400);
    expect((await put(body(p, { events: [{ type: "dart", dart: { segment: 21, multiplier: 1 } }] }))).status).toBe(400);
    expect((await put(body(p, { events: "x" }))).status).toBe(400);
    expect((await put(body(p, { startedAt: -1 }))).status).toBe(400);
    expect((await put(body(p, { options: null }))).status).toBe(400);
  });

  it("rejects an unknown player or one from another gang", async () => {
    const a = await newGang("A");
    const b = await newGang("B");
    const pa = await addPlayer(a, "Anna");
    expect((await call("PUT", url(a), body(randomUUID()))).status).toBe(400);
    expect((await call("PUT", url(b), body(pa))).status).toBe(400);
  });

  it("keeps trainings private to their gang", async () => {
    const a = await newGang("A");
    const b = await newGang("B");
    const pa = await addPlayer(a, "Anna");
    const pb = await addPlayer(b, "Bo");
    const id = randomUUID();
    await call("PUT", url(a, id), body(pa));
    expect(await json(await call("GET", `/gangs/${b}/trainings`))).toEqual([]);
    expect((await call("PUT", url(b, id), body(pb))).status).toBe(404);
    expect((await call("DELETE", url(b, id))).status).toBe(404);
    expect(await json(await call("GET", `/gangs/${a}/trainings`))).toHaveLength(1);
    expect((await call("GET", "/gangs/ZZZZZ/trainings")).status).toBe(404);
  });

  it("refuses a body over the size limit", async () => {
    const code = await newGang();
    expect((await call("PUT", url(code), { pad: "x".repeat(MAX_BODY_BYTES) })).status).toBe(413);
  });

  it("replaces a gang's code: the new one works, the old one is gone", async () => {
    const old = await newGang();
    const id = await addPlayer(old, "Ann");
    const r = await call("POST", `/gangs/${old}/code`);
    expect(r.status).toBe(200);
    const { code } = await json<{ code: string }>(r);
    expect(code).toMatch(new RegExp(`^[${CODE_ALPHABET}]{5}$`));
    expect(code).not.toBe(old);
    const g = await json(await call("GET", `/gangs/${code}`));
    expect(g.name).toBe("Pub");
    expect(g.players.map((p: { id: string }) => p.id)).toEqual([id]);
    expect((await call("GET", `/gangs/${old}`)).status).toBe(404);
    expect((await call("POST", `/gangs/${old}/code`)).status).toBe(404);
  });

  it("limits code changes per IP", async () => {
    let code = await newGang();
    for (let i = 0; i < CHANGE_CODE_LIMIT.max; i++) {
      const r = await call("POST", `/gangs/${code}/code`, undefined, "5.5.5.5");
      expect(r.status).toBe(200);
      code = (await json<{ code: string }>(r)).code;
    }
    expect((await call("POST", `/gangs/${code}/code`, undefined, "5.5.5.5")).status).toBe(429);
    expect((await call("POST", `/gangs/${code}/code`, undefined, "6.6.6.6")).status).toBe(200);
  });
});

describe("who may create and manage gangs", () => {
  it("tells the client who is signed in and whether they are an admin", async () => {
    expect(await json(await call("GET", "/me"))).toEqual({ user: { name: "Dev User", email: "dev@example.com" }, admin: true, authMode: "dev" });
    expect(await json(await call("GET", "/me", undefined, "1.1.1.1", ANON))).toEqual({ user: null, admin: false, authMode: "dev" });
    const plain = await signedInApp(["users"]);
    expect(await json(await call("GET", "/me", undefined, "1.1.1.1", plain.cookie, plain.app))).toEqual({ user: { name: "Someone", email: "someone@example.com" }, admin: false, authMode: "oidc" });
    const boss = await signedInApp(["users", "admin"]);
    expect(await json(await call("GET", "/me", undefined, "1.1.1.1", boss.cookie, boss.app))).toMatchObject({ admin: true, authMode: "oidc" });
  });

  it("answers 401 to an anonymous visitor, 403 to a signed-in non-admin and 201 to an admin when creating a gang", async () => {
    expect((await call("POST", "/gangs", { name: "Pub" }, "1.1.1.1", ANON)).status).toBe(401);
    const plain = await signedInApp(["users"]);
    expect((await call("POST", "/gangs", { name: "Pub" }, "1.1.1.1", plain.cookie, plain.app)).status).toBe(403);
    expect((await call("POST", "/gangs", { name: "Pub" }, "1.1.1.1", undefined, makeApp(oidcConfig))).status).toBe(401);
    expect((await call("POST", "/gangs", { name: "Pub" })).status).toBe(201);
    const boss = await signedInApp(["admin"]);
    expect((await call("POST", "/gangs", { name: "Pub" }, "1.1.1.1", boss.cookie, boss.app)).status).toBe(201);
  });

  it("lets anyone with the code join and play without an account", async () => {
    const code = await newGang();
    const anon = (method: string, path: string, body?: unknown) => call(method, path, body, "9.9.9.9", ANON);
    expect(await json(await anon("GET", `/gangs/${code}`))).toMatchObject({ code, name: "Pub", players: [] });
    const p = await anon("POST", `/gangs/${code}/players`, { name: "Alex" });
    expect(p.status).toBe(201);
    const id = (await json<{ id: string }>(p)).id;
    expect((await anon("PUT", `/gangs/${code}/matches/${randomUUID()}`, matchBody(id))).status).toBe(200);
    expect((await anon("POST", `/gangs/${code}/code`)).status).toBe(200);
  });

  it("keeps the per-IP limit on creating gangs for admins", async () => {
    for (let i = 0; i < CREATE_GANG_LIMIT.max; i++) expect((await call("POST", "/gangs", { name: "g" }, "7.7.7.7")).status).toBe(201);
    expect((await call("POST", "/gangs", { name: "g" }, "7.7.7.7")).status).toBe(429);
  });
});

describe("admin routes", () => {
  type Row = { id: string; name: string; code: string; createdAt: number; players: number; matches: number; lastActive: number };
  const list = async () => json<Row[]>(await call("GET", "/admin/gangs"));

  it("is closed to anonymous visitors and non-admins", async () => {
    const code = await newGang();
    const [g] = await list();
    const nobody = await signedInApp(["users"]);
    for (const [method, path, body] of [["GET", "/admin/gangs"], ["PATCH", `/admin/gangs/${g.id}`, { name: "X" }], ["POST", `/admin/gangs/${g.id}/code`], ["DELETE", `/admin/gangs/${g.id}`]] as const) {
      expect((await call(method, path, body, "1.1.1.1", ANON)).status, `${method} ${path} anonymous`).toBe(401);
      expect((await call(method, path, body, "1.1.1.1", nobody.cookie, nobody.app)).status, `${method} ${path} non-admin`).toBe(403);
    }
    expect((await call("GET", `/gangs/${code}`)).status).toBe(200);
  });

  it("lists gangs with counts, newest activity first", async () => {
    const quiet = await newGang("Quiet");
    const busy = await newGang("Busy");
    const alex = await addPlayer(busy, "Alex");
    await addPlayer(busy, "Sam");
    expect((await call("PUT", `/gangs/${busy}/matches/${randomUUID()}`, matchBody(alex))).status).toBe(200);
    expect((await call("PUT", `/gangs/${busy}/trainings/${randomUUID()}`, { playerId: alex, mode: "bobs27", options: {}, events: [], startedAt: 1 })).status).toBe(200);
    const rows = await list();
    expect(rows.map((r) => r.name)).toEqual(["Busy", "Quiet"]);
    expect(rows[0]).toMatchObject({ code: busy, players: 2, matches: 1 });
    expect(rows[1]).toMatchObject({ code: quiet, players: 0, matches: 0, lastActive: rows[1].createdAt });
    expect(rows[0].lastActive).toBeGreaterThan(rows[0].createdAt);
  });

  it("renames a gang with the same checks as the gang's own rename", async () => {
    const code = await newGang();
    const [g] = await list();
    expect((await call("PATCH", `/admin/gangs/${g.id}`, { name: "  Nytt namn " })).status).toBe(200);
    expect(await json(await call("GET", `/gangs/${code}`))).toMatchObject({ name: "Nytt namn" });
    expect((await call("PATCH", `/admin/gangs/${g.id}`, { name: " " })).status).toBe(400);
    expect((await call("PATCH", "/admin/gangs/nope", { name: "X" })).status).toBe(404);
  });

  it("gives a gang a new code and the old one stops working", async () => {
    const old = await newGang();
    const [g] = await list();
    const r = await call("POST", `/admin/gangs/${g.id}/code`);
    expect(r.status).toBe(200);
    const { code } = await json<{ code: string }>(r);
    expect(code).not.toBe(old);
    expect((await call("GET", `/gangs/${old}`)).status).toBe(404);
    expect((await call("GET", `/gangs/${code}`)).status).toBe(200);
    expect((await call("POST", "/admin/gangs/nope/code")).status).toBe(404);
  });

  it("deletes a gang with its players, matches and trainings, and leaves other gangs alone", async () => {
    const db = createDb(":memory:");
    const a = makeApp2(db);
    const make = async (name: string) => {
      const code = (await json<{ code: string }>(await call("POST", "/gangs", { name }, "5.5.5.5", undefined, a))).code;
      const pid = (await json<{ id: string }>(await call("POST", `/gangs/${code}/players`, { name: "P" }, "1.1.1.1", undefined, a))).id;
      await call("PUT", `/gangs/${code}/matches/${randomUUID()}`, matchBody(pid), "1.1.1.1", undefined, a);
      await call("PUT", `/gangs/${code}/trainings/${randomUUID()}`, { playerId: pid, mode: "bobs27", options: {}, events: [], startedAt: 1 }, "1.1.1.1", undefined, a);
      return code;
    };
    const doomed = await make("Doomed");
    const kept = await make("Kept");
    const rows = await json<Row[]>(await call("GET", "/admin/gangs", undefined, "1.1.1.1", undefined, a));
    const gone = rows.find((r) => r.code === doomed)!;
    expect((await call("DELETE", `/admin/gangs/${gone.id}`, undefined, "1.1.1.1", undefined, a)).status).toBe(204);
    expect((await call("GET", `/gangs/${doomed}`, undefined, "1.1.1.1", undefined, a)).status).toBe(404);
    expect(db.select().from(gangs).all().map((g) => g.code)).toEqual([kept]);
    expect(db.select().from(players).all()).toHaveLength(1);
    expect(db.select().from(matches).all()).toHaveLength(1);
    expect(db.select().from(trainings).all()).toHaveLength(1);
    expect((await call("DELETE", `/admin/gangs/${gone.id}`, undefined, "1.1.1.1", undefined, a)).status).toBe(404);
  });
});

const makeApp2 = (db: ReturnType<typeof createDb>) => createApp(db, devConfig, { now: () => (t += 10) });
