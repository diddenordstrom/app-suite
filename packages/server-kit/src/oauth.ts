import crypto from "node:crypto";
import { Hono, type Context } from "hono";
import { csrf } from "hono/csrf";
import { and, eq, lt } from "drizzle-orm";
import type { BetterSQLite3Database } from "drizzle-orm/better-sqlite3";
import { integer, sqliteTable, text } from "drizzle-orm/sqlite-core";
import type { Auth, AuthConfig, AuthUser, authTables } from "./auth";

/**
 * A small OAuth 2.1 authorization server for MCP clients (Claude): dynamic client registration, authorization
 * code with PKCE (S256 only), rotating refresh tokens. The sign-in itself is the app's own (Pocket ID over OIDC,
 * see ./auth.ts): `/oauth/authorize` sends a signed-out user through `/api/auth/login` and back, then asks them
 * to allow the client. Tokens are random strings stored as SHA-256 hashes and carry one scope: `read` by
 * default (a connected client can read the user's data and never change it), or the app's own when its tools also write.
 */

export const OAUTH_SCOPE = "read";
const CODE_TTL_MS = 10 * 60 * 1000;
const ACCESS_TTL_MS = 60 * 60 * 1000;
const REFRESH_TTL_MS = 90 * 24 * 3600 * 1000;
const MAX_CLIENTS = 200;

/** The OAuth tables; an app exports these from its schema so its migrations include them. */
export function oauthTables(users: ReturnType<typeof authTables>["users"]) {
  const userId = () => integer("user_id").notNull().references(() => users.id, { onDelete: "cascade" });
  const oauthClients = sqliteTable("oauth_clients", {
    id: text("id").primaryKey(),
    name: text("name").notNull(),
    /** JSON array of the redirect URIs the client registered. */
    redirectUris: text("redirect_uris").notNull(),
    createdAt: integer("created_at").notNull(),
  });
  const oauthCodes = sqliteTable("oauth_codes", {
    hash: text("hash").primaryKey(),
    clientId: text("client_id").notNull().references(() => oauthClients.id, { onDelete: "cascade" }),
    userId: userId(),
    redirectUri: text("redirect_uri").notNull(),
    codeChallenge: text("code_challenge").notNull(),
    expiresAt: integer("expires_at").notNull(),
  });
  const oauthTokens = sqliteTable("oauth_tokens", {
    hash: text("hash").primaryKey(),
    /** access or refresh. */
    kind: text("kind").notNull(),
    clientId: text("client_id").notNull().references(() => oauthClients.id, { onDelete: "cascade" }),
    userId: userId(),
    expiresAt: integer("expires_at").notNull(),
  });
  return { oauthClients, oauthCodes, oauthTokens };
}
type Tables = ReturnType<typeof oauthTables> & { users: ReturnType<typeof authTables>["users"] };

const sha256 = (s: string) => crypto.createHash("sha256").update(s).digest("hex");
const random = (n = 32) => crypto.randomBytes(n).toString("base64url");
const esc = (s: string) => s.replace(/[&<>"']/g, (ch) => `&#${ch.charCodeAt(0)};`);

/** https anywhere, plain http only on localhost (for desktop clients); no fragments. */
export function validRedirectUri(u: unknown): u is string {
  if (typeof u !== "string" || u.length > 500) return false;
  let url: URL;
  try { url = new URL(u); } catch { return false; }
  if (url.hash) return false;
  if (url.protocol === "https:") return true;
  return url.protocol === "http:" && (url.hostname === "localhost" || url.hostname === "127.0.0.1" || url.hostname === "[::1]");
}

export interface OAuthOptions {
  /** Name shown on the allow page and in the connection list, e.g. "Fartlek". */
  appName: string;
  /** The one scope tokens carry; `read` unless the app's tools also write. */
  scope?: string;
  /** What the client asks for and may do, as plain text on the allow page. Say it when the tools write. */
  access?: string;
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export function createOAuth(db: BetterSQLite3Database<any>, config: AuthConfig, auth: Auth, tables: Tables, opts: OAuthOptions) {
  const { oauthClients, oauthCodes, oauthTokens, users } = tables;
  const issuer = config.publicUrl;
  const scope = opts.scope ?? OAUTH_SCOPE;
  const resource = `${issuer}/mcp`;
  const metadataUrl = `${issuer}/.well-known/oauth-protected-resource`;

  const oauthError = (c: Context, error: string, description: string, status: 400 | 401 = 400) =>
    c.json({ error, error_description: description }, status, { "cache-control": "no-store" });

  function clientOf(id: unknown) {
    if (typeof id !== "string") return null;
    const row = db.select().from(oauthClients).where(eq(oauthClients.id, id)).get();
    return row ? { id: row.id, name: row.name, redirectUris: JSON.parse(row.redirectUris) as string[] } : null;
  }

  function issueTokens(userId: number, clientId: string) {
    const access = random(), refresh = random();
    const now = Date.now();
    db.insert(oauthTokens).values([
      { hash: sha256(access), kind: "access", clientId, userId, expiresAt: now + ACCESS_TTL_MS },
      { hash: sha256(refresh), kind: "refresh", clientId, userId, expiresAt: now + REFRESH_TTL_MS },
    ]).run();
    return {
      access_token: access, token_type: "Bearer", expires_in: ACCESS_TTL_MS / 1000, refresh_token: refresh, scope,
    };
  }

  /** Metadata documents (RFC 9728 and RFC 8414) and the protocol endpoints; mount at the app's root. */
  function routes() {
    const app = new Hono();

    const protectedResource = (c: Context) => c.json({ resource, authorization_servers: [issuer], scopes_supported: [scope], bearer_methods_supported: ["header"] });
    app.get("/.well-known/oauth-protected-resource", protectedResource);
    app.get("/.well-known/oauth-protected-resource/mcp", protectedResource);
    app.get("/.well-known/oauth-authorization-server", (c) => c.json({
      issuer,
      authorization_endpoint: `${issuer}/oauth/authorize`,
      token_endpoint: `${issuer}/oauth/token`,
      registration_endpoint: `${issuer}/oauth/register`,
      response_types_supported: ["code"],
      grant_types_supported: ["authorization_code", "refresh_token"],
      code_challenge_methods_supported: ["S256"],
      token_endpoint_auth_methods_supported: ["none"],
      scopes_supported: [scope],
    }));

    // Dynamic client registration (RFC 7591): public clients only, PKCE instead of a secret.
    app.post("/oauth/register", async (c) => {
      const b = await c.req.json().catch(() => null) as { redirect_uris?: unknown; client_name?: unknown } | null;
      const uris = b?.redirect_uris;
      if (!Array.isArray(uris) || uris.length < 1 || uris.length > 10 || !uris.every(validRedirectUri))
        return oauthError(c, "invalid_redirect_uri", "redirect_uris must be 1–10 https URLs (http only on localhost)");
      const name = typeof b?.client_name === "string" && b.client_name.trim() ? b.client_name.trim().slice(0, 80) : "MCP client";
      const count = db.select({ id: oauthClients.id }).from(oauthClients).all().length;
      if (count >= MAX_CLIENTS) return oauthError(c, "invalid_client_metadata", "too many registered clients");
      const id = random(16);
      db.insert(oauthClients).values({ id, name, redirectUris: JSON.stringify(uris), createdAt: Date.now() }).run();
      return c.json({
        client_id: id, client_name: name, redirect_uris: uris, grant_types: ["authorization_code", "refresh_token"],
        response_types: ["code"], token_endpoint_auth_method: "none", scope,
      }, 201, { "cache-control": "no-store" });
    });

    /** What an authorize request must carry; null with a message when it cannot be trusted enough to redirect to. */
    function parseAuthorize(p: Record<string, string | undefined>) {
      const client = clientOf(p.client_id);
      if (!client) return { ok: false, error: "Unknown client" } as const;
      if (!p.redirect_uri || !client.redirectUris.includes(p.redirect_uri)) return { ok: false, error: "Redirect URI does not match the client's registration" } as const;
      return { ok: true, client, redirectUri: p.redirect_uri, state: p.state, challenge: p.code_challenge, method: p.code_challenge_method, type: p.response_type, resource: p.resource } as const;
    }
    const back = (redirectUri: string, params: Record<string, string | undefined>) => {
      const u = new URL(redirectUri);
      for (const [k, v] of Object.entries(params)) if (v !== undefined) u.searchParams.set(k, v);
      return u.href;
    };
    const page = (c: Context, title: string, body: string, status: 200 | 400 = 200) => {
      c.header("x-frame-options", "DENY");
      // Chrome holds form-action against the redirect after the post too, and against where that one leads: with only
      // 'self' nothing happens on Allow. So every address a client may register (validRedirectUri) has to be let through.
      c.header("content-security-policy", "default-src 'none'; style-src 'unsafe-inline'; form-action 'self' https: http://localhost:* http://127.0.0.1:*; frame-ancestors 'none'");
      c.header("cache-control", "no-store");
      return c.html(`<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${esc(title)}</title>
<style>body{font:16px/1.5 system-ui,sans-serif;max-width:26rem;margin:12vh auto;padding:0 1rem;color:#1c1c1e}button{font:inherit;padding:.6rem 1.1rem;border-radius:.5rem;border:1px solid #888;background:#fff;cursor:pointer}button.go{background:#1c1c1e;color:#fff;border-color:#1c1c1e}.row{display:flex;gap:.6rem;margin-top:1.5rem}@media(prefers-color-scheme:dark){body{background:#111;color:#eee}button{background:#222;color:#eee}button.go{background:#eee;color:#111}}</style></head><body>${body}</body></html>`, status);
    };

    app.get("/oauth/authorize", async (c) => {
      const q = c.req.query();
      const p = parseAuthorize(q);
      if (!p.ok) return page(c, "Cannot connect", `<h1>Cannot connect</h1><p>${esc(p.error)}.</p>`, 400);
      const fail = (error: string) => c.redirect(back(p.redirectUri, { error, state: p.state }));
      if (p.type !== "code") return fail("unsupported_response_type");
      if (p.method !== "S256" || !p.challenge) return fail("invalid_request");
      if (p.resource && p.resource !== resource) return fail("invalid_target");
      const user = await auth.currentUser(c);
      if (!user) return c.redirect(`/api/auth/login?returnTo=${encodeURIComponent(new URL(c.req.url).pathname + new URL(c.req.url).search)}`);
      const hidden = Object.entries({ client_id: p.client.id, redirect_uri: p.redirectUri, state: p.state, code_challenge: p.challenge, resource: p.resource })
        .filter(([, v]) => v !== undefined).map(([k, v]) => `<input type="hidden" name="${k}" value="${esc(String(v))}">`).join("");
      return page(c, `Connect to ${opts.appName}`, `<h1>Connect to ${esc(opts.appName)}</h1>
<p><strong>${esc(p.client.name)}</strong> wants to ${opts.access ? "use" : "read"} your ${esc(opts.appName)} data as ${esc(user.name ?? user.email ?? "you")}. ${opts.access ? esc(opts.access) : "It sees only your own data, and only to read it: your runs, plan and stats. It cannot change anything, and nobody else's data is reachable from your connection."}</p>
<form method="post" action="/oauth/authorize">${hidden}<div class="row"><button class="go" name="decision" value="allow">Allow</button><button name="decision" value="deny">Cancel</button></div></form>`);
    });

    // The form post needs the user's own session; the origin check keeps another site from posting it for them.
    app.post("/oauth/authorize", csrf({ origin: issuer }), async (c) => {
      const form = await c.req.parseBody();
      const str = (k: string) => (typeof form[k] === "string" ? (form[k] as string) : undefined);
      const p = parseAuthorize({ client_id: str("client_id"), redirect_uri: str("redirect_uri"), state: str("state"), code_challenge: str("code_challenge"), resource: str("resource") });
      if (!p.ok) return page(c, "Cannot connect", `<h1>Cannot connect</h1><p>${esc(p.error)}.</p>`, 400);
      const user = await auth.currentUser(c);
      if (!user) return page(c, "Signed out", "<h1>Signed out</h1><p>Your session ended. Start the connection again from Claude.</p>", 400);
      if (str("decision") !== "allow" || !p.challenge) return c.redirect(back(p.redirectUri, { error: "access_denied", state: p.state }), 303);
      if (p.resource && p.resource !== resource) return c.redirect(back(p.redirectUri, { error: "invalid_target", state: p.state }), 303);
      const code = random();
      db.delete(oauthCodes).where(lt(oauthCodes.expiresAt, Date.now())).run();
      db.insert(oauthCodes).values({ hash: sha256(code), clientId: p.client.id, userId: user.id, redirectUri: p.redirectUri, codeChallenge: p.challenge, expiresAt: Date.now() + CODE_TTL_MS }).run();
      return c.redirect(back(p.redirectUri, { code, state: p.state }), 303);
    });

    app.post("/oauth/token", async (c) => {
      const form = await c.req.parseBody().catch(() => ({} as Record<string, unknown>));
      const str = (k: string) => (typeof form[k] === "string" ? (form[k] as string) : "");
      const client = clientOf(str("client_id"));
      if (!client) return oauthError(c, "invalid_client", "unknown client", 401);
      const grant = str("grant_type");

      if (grant === "authorization_code") {
        const hash = sha256(str("code"));
        const row = db.select().from(oauthCodes).where(eq(oauthCodes.hash, hash)).get();
        // A code works once, whatever happens next.
        db.delete(oauthCodes).where(eq(oauthCodes.hash, hash)).run();
        if (!row || row.clientId !== client.id || row.expiresAt < Date.now() || row.redirectUri !== str("redirect_uri"))
          return oauthError(c, "invalid_grant", "the code is invalid or expired");
        const challenge = crypto.createHash("sha256").update(str("code_verifier")).digest("base64url");
        if (!str("code_verifier") || challenge !== row.codeChallenge) return oauthError(c, "invalid_grant", "PKCE verification failed");
        return c.json(issueTokens(row.userId, client.id), 200, { "cache-control": "no-store" });
      }

      if (grant === "refresh_token") {
        const hash = sha256(str("refresh_token"));
        const row = db.select().from(oauthTokens).where(and(eq(oauthTokens.hash, hash), eq(oauthTokens.kind, "refresh"))).get();
        if (!row || row.clientId !== client.id) return oauthError(c, "invalid_grant", "unknown refresh token");
        db.delete(oauthTokens).where(eq(oauthTokens.hash, hash)).run();
        if (row.expiresAt < Date.now()) return oauthError(c, "invalid_grant", "the refresh token expired");
        return c.json(issueTokens(row.userId, client.id), 200, { "cache-control": "no-store" });
      }

      return oauthError(c, "unsupported_grant_type", "use authorization_code or refresh_token");
    });

    return app;
  }

  /** The user a bearer token stands for, or null. */
  function userForBearer(header: string | undefined): AuthUser | null {
    const m = /^Bearer (.+)$/i.exec(header ?? "");
    if (!m) return null;
    const row = db.select().from(oauthTokens).where(and(eq(oauthTokens.hash, sha256(m[1]!)), eq(oauthTokens.kind, "access"))).get();
    if (!row) return null;
    if (row.expiresAt < Date.now()) {
      db.delete(oauthTokens).where(eq(oauthTokens.hash, row.hash)).run();
      return null;
    }
    const u = db.select().from(users).where(eq(users.id, row.userId)).get();
    return u ? { id: u.id, sub: u.sub, email: u.email, name: u.name } : null;
  }

  /** Connections the signed-in user has granted: one row per client with tokens, for a settings list. */
  function connectionsOf(userId: number) {
    const rows = db.select({ clientId: oauthTokens.clientId, name: oauthClients.name }).from(oauthTokens)
      .innerJoin(oauthClients, eq(oauthClients.id, oauthTokens.clientId)).where(eq(oauthTokens.userId, userId)).all();
    return [...new Map(rows.map((r) => [r.clientId, { clientId: r.clientId, name: r.name }])).values()];
  }

  /** Ends a client's access for the user (all its tokens). */
  function revoke(userId: number, clientId: string) {
    db.delete(oauthTokens).where(and(eq(oauthTokens.userId, userId), eq(oauthTokens.clientId, clientId))).run();
  }

  /** Header for a 401 from the protected resource, pointing the client at the metadata. */
  const challenge = `Bearer resource_metadata="${metadataUrl}"`;

  return { routes, userForBearer, connectionsOf, revoke, challenge, resource };
}

export type OAuth = ReturnType<typeof createOAuth>;
