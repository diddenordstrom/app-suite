import crypto from "node:crypto";
import { describe, expect, it } from "vitest";
import { createApp } from "./app";
import { loadConfig } from "./config";
import { createDb } from "./db";
import * as schema from "./db/schema";

const ORIGIN = "http://localhost:5173";
const REDIRECT = "https://claude.ai/api/mcp/auth_callback";

function setup(env: Record<string, string> = {}) {
  const app = createApp(createDb(":memory:"), loadConfig({ AUTH_MODE: "dev", ...env } as NodeJS.ProcessEnv));
  const rpc = (token: string | null, body: unknown) => app.request("/mcp", {
    method: "POST", body: JSON.stringify(body),
    headers: { "content-type": "application/json", ...(token ? { authorization: `Bearer ${token}` } : {}) },
  });
  const form = (path: string, data: Record<string, string>, origin = true) => app.request(path, {
    method: "POST", body: new URLSearchParams(data),
    headers: { "content-type": "application/x-www-form-urlencoded", ...(origin ? { origin: ORIGIN } : {}) },
  });
  async function connect() {
    const reg = await (await app.request("/oauth/register", { method: "POST", body: JSON.stringify({ client_name: "Claude", redirect_uris: [REDIRECT] }), headers: { "content-type": "application/json" } })).json() as { client_id: string };
    const verifier = crypto.randomBytes(32).toString("base64url");
    const challenge = crypto.createHash("sha256").update(verifier).digest("base64url");
    const params = { client_id: reg.client_id, redirect_uri: REDIRECT, state: "xyz", code_challenge: challenge };
    const page = await app.request(`/oauth/authorize?${new URLSearchParams({ ...params, response_type: "code", code_challenge_method: "S256" })}`);
    const allow = await form("/oauth/authorize", { ...params, decision: "allow" });
    const code = new URL(allow.headers.get("location")!).searchParams.get("code")!;
    const token = (data: Record<string, string>) => form("/oauth/token", { client_id: reg.client_id, ...data }, false);
    return { reg, verifier, page, allow, code, token };
  }
  return { app, rpc, form, connect };
}

describe("MCP connection", () => {
  it("serves discovery documents and answers 401 with a pointer to them", async () => {
    const { app, rpc } = setup();
    const meta = await (await app.request("/.well-known/oauth-authorization-server")).json() as Record<string, unknown>;
    expect(meta).toMatchObject({ code_challenge_methods_supported: ["S256"], token_endpoint: `${ORIGIN}/oauth/token` });
    expect(await (await app.request("/.well-known/oauth-protected-resource")).json()).toMatchObject({ resource: `${ORIGIN}/mcp`, authorization_servers: [ORIGIN] });
    const res = await rpc(null, { jsonrpc: "2.0", id: 1, method: "ping" });
    expect(res.status).toBe(401);
    expect(res.headers.get("www-authenticate")).toContain("/.well-known/oauth-protected-resource");
  });

  it("runs the whole flow: register, allow, exchange the code with PKCE, call tools, refresh", async () => {
    const { rpc, connect } = setup();
    const c = await connect();
    expect(await c.page.text()).toContain("wants to read your Fartlek data");
    expect(c.allow.status).toBe(303);
    expect(new URL(c.allow.headers.get("location")!).searchParams.get("state")).toBe("xyz");

    const tok = await (await c.token({ grant_type: "authorization_code", code: c.code, redirect_uri: REDIRECT, code_verifier: c.verifier })).json() as { access_token: string; refresh_token: string };
    expect(tok.access_token).toBeTruthy();
    // The code is spent.
    expect((await c.token({ grant_type: "authorization_code", code: c.code, redirect_uri: REDIRECT, code_verifier: c.verifier })).status).toBe(400);

    const init = await (await rpc(tok.access_token, { jsonrpc: "2.0", id: 1, method: "initialize", params: { protocolVersion: "2025-06-18" } })).json() as { result: { protocolVersion: string } };
    expect(init.result.protocolVersion).toBe("2025-06-18");
    expect((await rpc(tok.access_token, { jsonrpc: "2.0", method: "notifications/initialized" })).status).toBe(202);
    const list = await (await rpc(tok.access_token, { jsonrpc: "2.0", id: 2, method: "tools/list" })).json() as { result: { tools: { name: string; annotations: { readOnlyHint: boolean } }[] } };
    expect(list.result.tools.map((t) => t.name)).toContain("list_activities");
    expect(list.result.tools.every((t) => t.annotations.readOnlyHint)).toBe(true);
    const call = await (await rpc(tok.access_token, { jsonrpc: "2.0", id: 3, method: "tools/call", params: { name: "list_activities", arguments: { limit: 5 } } })).json() as { result: { content: { text: string }[]; isError?: boolean } };
    expect(call.result.isError).toBeUndefined();
    expect(JSON.parse(call.result.content[0]!.text)).toMatchObject({ items: [], more: false });
    for (const name of ["get_methodology", "get_today", "get_stats", "get_trends", "get_plan", "get_races", "get_profile", "get_gym"]) {
      const r = await (await rpc(tok.access_token, { jsonrpc: "2.0", id: 4, method: "tools/call", params: { name, arguments: {} } })).json() as { result: { isError?: boolean; content: { text: string }[] } };
      expect(r.result.isError, `${name}: ${r.result.content[0]?.text}`).toBeUndefined();
    }
    const missing = await (await rpc(tok.access_token, { jsonrpc: "2.0", id: 5, method: "tools/call", params: { name: "get_activity", arguments: { id: "nope" } } })).json() as { result: { isError: boolean } };
    expect(missing.result.isError).toBe(true);

    // A refresh token gives a new pair and works once.
    const again = await (await c.token({ grant_type: "refresh_token", refresh_token: tok.refresh_token })).json() as { access_token: string };
    expect(again.access_token).not.toBe(tok.access_token);
    expect((await c.token({ grant_type: "refresh_token", refresh_token: tok.refresh_token })).status).toBe(400);
  });

  it("refuses a wrong verifier, an unregistered redirect, a post from another origin, and a denied request", async () => {
    const { app, form, connect } = setup();
    const c = await connect();
    expect((await c.token({ grant_type: "authorization_code", code: c.code, redirect_uri: REDIRECT, code_verifier: "wrong" })).status).toBe(400);

    const bad = await app.request(`/oauth/authorize?${new URLSearchParams({ client_id: c.reg.client_id, redirect_uri: "https://evil.example/cb", response_type: "code", code_challenge: "x", code_challenge_method: "S256" })}`);
    expect(bad.status).toBe(400);
    const params = { client_id: c.reg.client_id, redirect_uri: REDIRECT, code_challenge: "x", decision: "allow" };
    expect((await form("/oauth/authorize", params, false)).status).toBe(403);
    const denied = await form("/oauth/authorize", { ...params, decision: "deny" });
    expect(new URL(denied.headers.get("location")!).searchParams.get("error")).toBe("access_denied");
    const plain = await app.request(`/oauth/authorize?${new URLSearchParams({ client_id: c.reg.client_id, redirect_uri: REDIRECT, response_type: "code", code_challenge: "x" })}`);
    expect(new URL(plain.headers.get("location")!).searchParams.get("error")).toBe("invalid_request");
    const reg = await app.request("/oauth/register", { method: "POST", body: JSON.stringify({ redirect_uris: ["http://evil.example/cb"] }), headers: { "content-type": "application/json" } });
    expect(reg.status).toBe(400);
  });

  it("lists and revokes connections; revoked tokens stop working", async () => {
    const { app, rpc, connect } = setup();
    const c = await connect();
    const tok = await (await c.token({ grant_type: "authorization_code", code: c.code, redirect_uri: REDIRECT, code_verifier: c.verifier })).json() as { access_token: string };
    const list = await (await app.request("/api/mcp/connections")).json() as { clientId: string; name: string }[];
    expect(list).toEqual([{ clientId: c.reg.client_id, name: "Claude" }]);
    const del = await app.request(`/api/mcp/connections/${c.reg.client_id}`, { method: "DELETE", headers: { origin: ORIGIN } });
    expect(del.status).toBe(200);
    expect((await rpc(tok.access_token, { jsonrpc: "2.0", id: 1, method: "ping" })).status).toBe(401);
  });

  it("gives each connected user only their own data", async () => {
    const db = createDb(":memory:");
    const app = createApp(db, loadConfig({ AUTH_MODE: "dev" } as NodeJS.ProcessEnv));
    await app.request("/api/auth/me"); // creates the dev user
    const dev = db.select().from(schema.users).get()!;
    const other = db.insert(schema.users).values({ sub: "someone-else", email: null, name: "Other", createdAt: Date.now() }).returning().get();
    const run = (userId: number, id: string, name: string) => db.insert(schema.activities).values({ userId, id, name, typeKey: "running", startTimeLocal: "2026-11-01 07:00:00", date: "2026-11-01", distanceM: 10000, durationS: 3000, isRun: true }).run();
    run(dev.id, "a1", "Dev's run");
    run(other.id, "b1", "Other's run");
    const client = db.insert(schema.oauthClients).values({ id: "c", name: "Claude", redirectUris: "[]", createdAt: Date.now() }).returning().get();
    const token = (userId: number, raw: string) => {
      db.insert(schema.oauthTokens).values({ hash: crypto.createHash("sha256").update(raw).digest("hex"), kind: "access", clientId: client.id, userId, expiresAt: Date.now() + 60_000 }).run();
      return raw;
    };
    const call = async (t: string, name: string, args: Record<string, unknown> = {}) => {
      const res = await app.request("/mcp", { method: "POST", body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/call", params: { name, arguments: args } }), headers: { "content-type": "application/json", authorization: `Bearer ${t}` } });
      return (await res.json() as { result: { content: { text: string }[] } }).result.content[0]!.text;
    };
    const tDev = token(dev.id, "dev-token"), tOther = token(other.id, "other-token");
    expect(await call(tDev, "list_activities")).toContain("Dev's run");
    expect(await call(tDev, "list_activities")).not.toContain("Other's run");
    expect(await call(tOther, "list_activities")).toContain("Other's run");
    expect(await call(tOther, "list_activities")).not.toContain("Dev's run");
    // Another user's activity id is not found, not leaked.
    expect(await call(tOther, "get_activity", { id: "a1" })).toBe("not found");
    expect(await call(tDev, "get_activity", { id: "b1" })).toBe("not found");
    // Concurrent calls from two users keep their own user.
    const both = await Promise.all([call(tDev, "list_activities"), call(tOther, "list_activities"), call(tDev, "list_activities"), call(tOther, "list_activities")]);
    expect(both.map((t) => t.includes("Dev's run"))).toEqual([true, false, true, false]);
  });

  it("is off in production unless MCP_ENABLED=true", async () => {
    const off = createApp(createDb(":memory:"), loadConfig({ AUTH_MODE: "oidc", NODE_ENV: "production", SESSION_SECRET: "s".repeat(32), RUNPLAN_MASTER_KEY: "k".repeat(32), OIDC_ISSUER: "https://sso.example", OIDC_CLIENT_ID: "f", PUBLIC_URL: "https://f.example" } as NodeJS.ProcessEnv));
    expect((await off.request("/.well-known/oauth-authorization-server")).status).toBe(404);
  });
});
