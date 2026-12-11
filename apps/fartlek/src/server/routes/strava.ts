import crypto from "node:crypto";
import { eq } from "drizzle-orm";
import { createCipher } from "@homelab/server-kit";
import type { Config } from "../config";
import type { Db } from "../db";
import * as t from "../db/schema";
import { deleteStravaData } from "../repo";
import { STRAVA_SCOPE, stravaDeauthorize, stravaToken } from "../providers/strava";
import { stravaApp, type SyncRunner } from "../sync";
import { router } from "./util";

/** How long the runner has to approve on Strava's page before the state runs out. */
const STATE_TTL_MS = 10 * 60 * 1000;

/**
 * Strava connection through OAuth (docs/decisions/fartlek-strava.md). `GET /strava/connect` sends the browser to
 * Strava's approval page; Strava sends it back to `/strava/callback` with a code that is swapped for tokens. The
 * session cookie is SameSite=Lax, so it comes along on that top-level redirect and the callback knows the user.
 * Off in the demo and when the server has no Strava app.
 */
export function stravaRoutes(db: Db, config: Config, syncer: SyncRunner, fetchFn: typeof fetch = fetch) {
  const r = router();
  const uid = (c: { get: (k: "user") => { id: number } }) => c.get("user").id;
  const app = stravaApp(config);
  /** One-time states per user, so a callback can only finish a connection that user started. */
  const states = new Map<string, { userId: number; exp: number }>();
  const back = (result: string) => `${config.publicUrl}/settings?strava=${result}#addon-strava`;

  const status = (userId: number) => {
    if (!app) return { available: false as const, connected: false as const };
    const a = db.select().from(t.stravaAccounts).where(eq(t.stravaAccounts.userId, userId)).get();
    if (!a) return { available: true as const, connected: false as const };
    const scopes = (a.scope ?? "").split(",");
    return {
      available: true as const, connected: true as const, athleteName: a.athleteName, connectedAt: a.connectedAt,
      lastSyncAt: a.lastSyncAt, syncError: a.syncError, isSource: syncer.source(userId)?.name === "strava",
      // Without these the runner unticked a box on Strava's page: private runs or shoes stay out.
      missing: ["activity:read_all", "profile:read_all"].filter((s) => !scopes.includes(s)),
    };
  };

  r.get("/strava", (c) => c.json(status(uid(c))));

  r.get("/strava/connect", (c) => {
    if (!app) return c.json({ error: "Strava isn't set up on this server" }, 404);
    const now = Date.now();
    for (const [k, v] of states) if (v.exp < now) states.delete(k);
    const state = crypto.randomBytes(24).toString("base64url");
    states.set(state, { userId: uid(c), exp: now + STATE_TTL_MS });
    const q = new URLSearchParams({
      client_id: app.clientId, response_type: "code", approval_prompt: "auto", scope: STRAVA_SCOPE, state,
      redirect_uri: `${config.publicUrl}/api/strava/callback`,
    });
    return c.redirect(`${app.baseUrl}/oauth/authorize?${q}`);
  });

  r.get("/strava/callback", async (c) => {
    if (!app) return c.redirect(back("unavailable"));
    const state = c.req.query("state") ?? "";
    const saved = states.get(state);
    states.delete(state);
    if (!saved || saved.userId !== uid(c) || saved.exp < Date.now()) return c.redirect(back("expired"));
    const code = c.req.query("code");
    // The runner pressed Cancel on Strava's page, or unticked reading activities.
    const scope = (c.req.query("scope") ?? "").split(",");
    if (c.req.query("error") || !code || !(scope.includes("activity:read") || scope.includes("activity:read_all"))) return c.redirect(back("denied"));
    let tok;
    try {
      tok = await stravaToken(app, { code }, fetchFn);
    } catch (e) {
      console.warn(`strava connect: ${(e as Error).message}`);
      return c.redirect(back("failed"));
    }
    if (!tok.athlete) return c.redirect(back("failed"));
    const cipher = createCipher(config.masterKey);
    const vals = {
      athleteId: tok.athlete.id, athleteName: tok.athlete.name, accessEnc: cipher.encrypt(tok.access), refreshEnc: cipher.encrypt(tok.refresh),
      expiresAt: tok.expiresAt, scope: tok.scope ?? scope.join(","), connectedAt: Date.now(), lastSyncAt: null, syncError: null,
    };
    db.insert(t.stravaAccounts).values({ userId: uid(c), ...vals }).onConflictDoUpdate({ target: t.stravaAccounts.userId, set: vals }).run();
    // The first sync starts right away; the Settings page shows it running when it opens.
    void syncer.run(uid(c));
    return c.redirect(back("connected"));
  });

  /** Disconnect: tell Strava, then remove everything that came from it (Strava's API terms). */
  r.delete("/strava", async (c) => {
    const userId = uid(c);
    const a = db.select().from(t.stravaAccounts).where(eq(t.stravaAccounts.userId, userId)).get();
    if (a && app) await stravaDeauthorize(app.baseUrl, createCipher(config.masterKey).decrypt(a.accessEnc), fetchFn);
    db.delete(t.stravaAccounts).where(eq(t.stravaAccounts.userId, userId)).run();
    const removed = deleteStravaData(db, userId);
    return c.json({ ...status(userId), removed });
  });

  return r;
}

