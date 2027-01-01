import crypto from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import Database from "better-sqlite3";
import { drizzle } from "drizzle-orm/better-sqlite3";
import { Hono } from "hono";
import { setSignedCookie } from "hono/cookie";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { authTables, createAuth, groupsFromClaim, loadAuthConfig, SECRET_FILE, safeReturnTo, type AuthConfig, type AuthEnv } from "./auth";

const DEFAULTS = { databasePath: "/data/app.db", publicUrl: "http://localhost:5173" };
const OIDC = { AUTH_MODE: "oidc", OIDC_ISSUER: "https://i", OIDC_CLIENT_ID: "c" };

/** An app with the shared tables, /api/auth and one route behind requireUser. */
function setup(config: AuthConfig) {
  const sqlite = new Database(":memory:");
  sqlite.exec(`create table users (id integer primary key autoincrement, sub text not null unique, email text, name text, created_at integer not null);
    create table sessions (id text primary key, user_id integer not null references users(id) on delete cascade, expires_at integer not null);`);
  const tables = authTables();
  const auth = createAuth(drizzle(sqlite, { schema: tables }), config, tables);
  const app = new Hono<AuthEnv>();
  app.route("/api/auth", auth.routes());
  app.get("/api/private", auth.requireUser, (c) => c.json(c.get("user")));
  app.get("/api/admin", auth.requireAdmin, (c) => c.json({ ok: true }));
  return { app, auth, sqlite };
}
/** A cookie signed like the app's own, for a session row or a groups claim a test plants. */
async function signed(secret: string, name: string, value: string) {
  const a = new Hono();
  a.get("/", async (c) => { await setSignedCookie(c, name, value, secret); return c.text("ok"); });
  return (await a.request("/")).headers.get("set-cookie")!.split(";")[0];
}
const me = async (app: Hono<AuthEnv>, cookie = "") => (await app.request("/api/auth/me", { headers: { cookie } })).json();

describe("loadAuthConfig", () => {
  it("defaults to dev locally and oidc in production", () => {
    expect(loadAuthConfig({}, DEFAULTS).authMode).toBe("dev");
    const prod = { NODE_ENV: "production", SESSION_SECRET: "x".repeat(32), ...OIDC };
    expect(loadAuthConfig(prod, DEFAULTS)).toMatchObject({ authMode: "oidc", production: true, demo: { enabled: false } });
  });
  it("refuses dev mode in production, a short secret, missing oidc settings and demo from the environment", () => {
    expect(() => loadAuthConfig({ NODE_ENV: "production", AUTH_MODE: "dev", SESSION_SECRET: "x".repeat(32) }, DEFAULTS)).toThrow();
    expect(() => loadAuthConfig({ NODE_ENV: "production", SESSION_SECRET: "short", ...OIDC }, DEFAULTS)).toThrow();
    expect(() => loadAuthConfig({ AUTH_MODE: "oidc" }, DEFAULTS)).toThrow();
    expect(() => loadAuthConfig({ AUTH_MODE: "demo" }, DEFAULTS)).toThrow();
  });
  it("strips a trailing slash from the public URL", () => {
    expect(loadAuthConfig({ PUBLIC_URL: "https://x.dev/" }, DEFAULTS).publicUrl).toBe("https://x.dev");
  });
});

describe("the session secret an app makes itself", () => {
  const PROD = { NODE_ENV: "production", ...OIDC };
  let dir: string;
  beforeEach(() => { dir = fs.mkdtempSync(path.join(os.tmpdir(), "secret-")); vi.spyOn(console, "log").mockImplementation(() => {}); });
  afterEach(() => { vi.restoreAllMocks(); fs.rmSync(dir, { recursive: true, force: true }); });
  const load = (env: Record<string, string> = {}, sub = "") => loadAuthConfig({ ...PROD, DATABASE_PATH: path.join(dir, sub, "app.db"), ...env }, DEFAULTS).sessionSecret;

  it("is made once, next to the database, and kept over restarts", () => {
    const secret = load({}, "new");
    expect(secret).toMatch(/^[0-9a-f]{64}$/);
    expect(load({}, "new")).toBe(secret);
    expect(fs.readdirSync(path.join(dir, "new"))).toEqual([SECRET_FILE]);
    expect(fs.statSync(path.join(dir, "new", SECRET_FILE)).mode & 0o777).toBe(0o600);
  });
  it("is another one for another app, and never in what is logged", () => {
    const [a, b] = [load({}, "a"), load({}, "b")];
    expect(a).not.toBe(b);
    expect(JSON.stringify(vi.mocked(console.log).mock.calls)).not.toContain(a);
  });
  it("is not made when one is set, also when its value got lost on the way", () => {
    expect(load({ SESSION_SECRET: "x".repeat(32) })).toBe("x".repeat(32));
    expect(() => load({ SESSION_SECRET: "" })).toThrow(/SESSION_SECRET/);
    expect(fs.readdirSync(dir)).toEqual([]);
  });
  it("stops the app when the file is damaged, instead of signing with it", () => {
    fs.writeFileSync(path.join(dir, SECRET_FILE), "");
    expect(() => load()).toThrow(/too short/);
  });
});

describe("safeReturnTo", () => {
  it("keeps same-site paths and sends everything else to /", () => {
    expect(safeReturnTo("/join/abc?auto=1")).toBe("/join/abc?auto=1");
    for (const bad of [undefined, "", "https://evil.example", "//evil.example", "/\\evil.example", 42]) expect(safeReturnTo(bad)).toBe("/");
  });
});

describe("createAuth", () => {
  it("goes back to a same-site returnTo after login, never another origin", async () => {
    const { app } = setup(loadAuthConfig({}, DEFAULTS));
    const login = (to: string) => app.request(`/api/auth/login?returnTo=${encodeURIComponent(to)}`);
    expect((await login("/join/abc?auto=1")).headers.get("location")).toBe("/join/abc?auto=1");
    expect((await login("//evil.example")).headers.get("location")).toBe("/");
  });

  it("signs in the dev user in dev mode, and acts signed out after logout until login", async () => {
    const { app } = setup(loadAuthConfig({}, DEFAULTS));
    expect(await me(app)).toMatchObject({ authMode: "dev", user: { sub: "dev-user" } });
    const out = await app.request("/api/auth/logout", { method: "POST" });
    const anon = out.headers.get("set-cookie")!.split(";")[0];
    expect(await me(app, anon)).toEqual({ authMode: "dev", user: null, isAdmin: false });
    expect((await app.request("/api/private", { headers: { cookie: anon } })).status).toBe(401);
    const back = await app.request("/api/auth/login", { headers: { cookie: anon } });
    expect(back.headers.get("location")).toBe("/");
    expect(back.headers.get("set-cookie")).toContain("dev_anon=;");
  });

  it("has one fixed demo user in demo mode", async () => {
    const { app, auth } = setup({ ...loadAuthConfig({}, DEFAULTS), authMode: "demo" });
    const user = auth.demoUser();
    expect(user).toMatchObject({ sub: "demo-user", name: "Demo" });
    expect(await (await app.request("/api/private")).json()).toEqual(user);
    expect((await app.request("/api/auth/login")).headers.get("location")).toBe("/");
  });

  it("needs a session in oidc mode and ignores a made-up cookie", async () => {
    const { app } = setup(loadAuthConfig(OIDC, DEFAULTS));
    expect(await me(app)).toEqual({ authMode: "oidc", user: null, isAdmin: false });
    expect((await app.request("/api/private", { headers: { cookie: "sid=abc" } })).status).toBe(401);
  });
});

describe("admin group", () => {
  it("makes the dev user an admin and nobody in a demo", async () => {
    const dev = setup(loadAuthConfig({}, DEFAULTS));
    expect(await me(dev.app)).toMatchObject({ isAdmin: true });
    expect((await dev.app.request("/api/admin")).status).toBe(200);
    const demo = setup({ ...loadAuthConfig({}, DEFAULTS), authMode: "demo" });
    expect(await me(demo.app)).toMatchObject({ isAdmin: false });
    expect((await demo.app.request("/api/admin")).status).toBe(403);
  });

  it("reads the groups the provider sent at sign-in, for the same user only, in the configured group", async () => {
    const config = loadAuthConfig({ ...OIDC, ADMIN_GROUP: "owners" }, DEFAULTS);
    const { app, sqlite } = setup(config);
    sqlite.exec("insert into users (id, sub, created_at) values (1, 'alice', 0), (2, 'bob', 0);" +
      ` insert into sessions (id, user_id, expires_at) values ('a', 1, ${Date.now() + 1e6}), ('b', 2, ${Date.now() + 1e6});`);
    const as = async (sid: string, sub: string, groups: unknown) =>
      `${await signed(config.sessionSecret, "sid", sid)}; ${await signed(config.sessionSecret, "grp", JSON.stringify({ sub, groups }))}`;
    const status = async (cookie: string) => (await app.request("/api/admin", { headers: { cookie } })).status;
    expect(await status(await as("a", "alice", ["owners", "other"]))).toBe(200);
    expect(await status(await as("a", "alice", ["admin"]))).toBe(403);
    expect(await status(await as("a", "alice", []))).toBe(403);
    // Alice's groups on Bob's session don't make Bob an admin.
    expect(await status(await as("b", "alice", ["owners"]))).toBe(403);
    // A groups cookie that isn't signed by the app counts for nothing.
    expect(await status(`${await signed(config.sessionSecret, "sid", "a")}; grp=${encodeURIComponent(JSON.stringify({ sub: "alice", groups: ["owners"] }))}`)).toBe(403);
    expect((await app.request("/api/admin")).status).toBe(401);
  });

  it("reads group names from a claim of names or of objects", () => {
    expect(groupsFromClaim(["admin", "users"])).toEqual(["admin", "users"]);
    expect(groupsFromClaim([{ name: "admin" }, { id: 3 }, 7])).toEqual(["admin"]);
    expect(groupsFromClaim("admin")).toBeNull();
    expect(groupsFromClaim(undefined)).toBeNull();
  });
});


describe("a new sign-in", () => {
  afterEach(() => vi.unstubAllGlobals());
  /** Goes to the provider and back; its answer says when the user last proved who they are. */
  async function signIn(query: string, authTime: (now: number) => number | undefined) {
    const part = (v: unknown) => Buffer.from(JSON.stringify(v)).toString("base64url");
    vi.stubGlobal("fetch", async (input: string | URL | Request) => {
      const url = new URL(input instanceof Request ? input.url : input);
      if (url.pathname.includes(".well-known")) return Response.json({ issuer: "https://i", authorization_endpoint: "https://i/authorize", token_endpoint: "https://i/token", id_token_signing_alg_values_supported: ["RS256"] });
      const s = Math.floor(Date.now() / 1000);
      const token = `${part({ alg: "RS256" })}.${part({ iss: "https://i", aud: "c", sub: "alice", iat: s, exp: s + 60, groups: [], auth_time: authTime(s) })}.${part("x")}`;
      return Response.json({ access_token: "a", token_type: "bearer", id_token: token });
    });
    const { app } = setup(loadAuthConfig(OIDC, DEFAULTS));
    const out = await app.request(`/api/auth/login?returnTo=${encodeURIComponent("/lapp/1?olast=x")}${query}`);
    const to = new URL(out.headers.get("location")!);
    const back = await app.request(`/api/auth/callback?code=1&state=${to.searchParams.get("state")}`, { headers: { cookie: out.headers.get("set-cookie")!.split(";")[0] } });
    return { prompt: to.searchParams.get("prompt"), location: back.headers.get("location") };
  }
  it("is asked for, and only one made now goes back to where the lock waits", async () => {
    expect(await signIn("&fresh=1", (s) => s)).toEqual({ prompt: "login", location: "/lapp/1?olast=x" });
    expect(await signIn("&fresh=1", (s) => s - 3600)).toEqual({ prompt: "login", location: "/?inte-ny" });
    expect(await signIn("&fresh=1", () => undefined)).toEqual({ prompt: "login", location: "/?inte-ny" });
  });
  it("proves itself with PKCE alone when the client is public, and with its secret too when it has one", async () => {
    const asked = async (env: Record<string, string>) => {
      let body = new URLSearchParams(), headers = new Headers();
      vi.stubGlobal("fetch", async (input: string | URL | Request, init?: RequestInit) => {
        if (String(input).includes(".well-known")) return Response.json({ issuer: "https://i", authorization_endpoint: "https://i/authorize", token_endpoint: "https://i/token" });
        body = new URLSearchParams(String(init?.body)); headers = new Headers(init?.headers);
        return Response.json({ error: "invalid_grant" }, { status: 400 });
      });
      vi.spyOn(console, "error").mockImplementation(() => {});
      const { app } = setup(loadAuthConfig({ ...OIDC, ...env }, DEFAULTS));
      const out = await app.request("/api/auth/login"), to = new URL(out.headers.get("location")!);
      await app.request(`/api/auth/callback?code=1&state=${to.searchParams.get("state")}`, { headers: { cookie: out.headers.get("set-cookie")!.split(";")[0] } });
      vi.restoreAllMocks();
      const verifier = body.get("code_verifier") ?? "";
      expect(to.searchParams.get("code_challenge")).toBe(crypto.createHash("sha256").update(verifier).digest("base64url"));
      return { client: body.get("client_id"), secret: body.get("client_secret") ?? headers.get("authorization") };
    };
    expect(await asked({})).toEqual({ client: "c", secret: null });
    expect((await asked({ OIDC_CLIENT_SECRET: "hush" })).secret).toBeTruthy();
  });
  it("is not needed otherwise", async () => expect(await signIn("", (s) => s - 3600)).toEqual({ prompt: null, location: "/lapp/1?olast=x" }));
});
