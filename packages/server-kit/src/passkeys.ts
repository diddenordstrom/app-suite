import crypto from "node:crypto";
import type { Context } from "hono";
import { deleteCookie, getCookie, setCookie } from "hono/cookie";
import { and, asc, eq } from "drizzle-orm";
import type { BetterSQLite3Database } from "drizzle-orm/better-sqlite3";
import { blob, integer, sqliteTable, text, type AnySQLiteColumn } from "drizzle-orm/sqlite-core";
import type { AuthenticationResponseJSON, RegistrationResponseJSON } from "@simplewebauthn/server";

/**
 * Passkeys for people without an account (docs/decisions/passkeys.md): the phone keeps the private key and asks for a
 * face or a finger, the server keeps the public one. A passkey belongs to an *owner*, whatever that is in the app, and
 * says who somebody is without a name being typed. What being signed in means is still the app's to decide.
 *
 * A passkey is tied to the hostname of `publicUrl`. If that changes, every passkey is useless.
 */

/** The table; an app exports it from its schema with the table whose rows the passkeys are for. */
export function passkeyTables(owners: { id: AnySQLiteColumn }) {
  const passkeys = sqliteTable("passkeys", {
    /** The credential's id, as the phone sends it. */
    id: text("id").primaryKey(),
    ownerId: integer("owner_id").notNull().references(() => owners.id, { onDelete: "cascade" }),
    publicKey: blob("public_key", { mode: "buffer" }).notNull(),
    /** Passkeys that are synced between devices always say 0. */
    counter: integer("counter").notNull(),
    transports: text("transports", { mode: "json" }).$type<string[]>().notNull(),
    createdAt: integer("created_at").notNull(),
    lastUsedAt: integer("last_used_at"),
  });
  return { passkeys };
}
type Tables = ReturnType<typeof passkeyTables>;

export interface PasskeyConfig { publicUrl: string; production: boolean; sessionSecret: string }

const COOKIE = "passkey_flow";
const FLOW_MS = 5 * 60_000;
const MAX_FLOWS = 5000;
/** Only loaded by an app that uses passkeys, and first when somebody does. */
const library = () => import("@simplewebauthn/server");

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export function createPasskeys(db: BetterSQLite3Database<any>, config: PasskeyConfig, { passkeys }: Tables, app: { name: string }) {
  const origin = new URL(config.publicUrl).origin;
  const rpID = new URL(config.publicUrl).hostname;
  /** Challenges that wait for an answer. In memory: a restart only means pressing the button again. */
  const flows = new Map<string, { challenge: string; ownerId: number | null; until: number }>();

  function begin(c: Context, challenge: string, ownerId: number | null) {
    const now = Date.now();
    for (const [k, f] of flows) if (f.until < now || flows.size >= MAX_FLOWS) flows.delete(k);
    const id = crypto.randomBytes(24).toString("base64url");
    flows.set(id, { challenge, ownerId, until: now + FLOW_MS });
    setCookie(c, COOKIE, id, { httpOnly: true, sameSite: "Strict", secure: config.production, path: "/", maxAge: FLOW_MS / 1000 });
  }
  /** The challenge this browser was given. Good for one answer, right or wrong. */
  function take(c: Context, ownerId: number | null): string | null {
    const id = getCookie(c, COOKIE);
    const flow = id ? flows.get(id) : undefined;
    if (id) flows.delete(id);
    deleteCookie(c, COOKIE, { path: "/" });
    return flow && flow.until >= Date.now() && flow.ownerId === ownerId ? flow.challenge : null;
  }

  const of = (ownerId: number) => db.select().from(passkeys).where(eq(passkeys.ownerId, ownerId)).orderBy(asc(passkeys.createdAt)).all();

  return {
    count: (ownerId: number) => of(ownerId).length,
    list: (ownerId: number) => of(ownerId).map((p) => ({ id: p.id, createdAt: p.createdAt, lastUsedAt: p.lastUsedAt })),
    remove: (ownerId: number, id: string) => db.delete(passkeys).where(and(eq(passkeys.id, id), eq(passkeys.ownerId, ownerId))).run().changes > 0,

    /** To save a passkey: what the browser needs for `startRegistration`. The app has checked who the owner is. */
    async registrationOptions(c: Context, owner: { id: number; name: string }) {
      const { generateRegistrationOptions } = await library();
      const options = await generateRegistrationOptions({
        rpName: app.name, rpID, userName: owner.name, userDisplayName: owner.name,
        // The same for the same owner, so that a phone replaces its passkey and doesn't collect them. It says nothing about who it is.
        userID: new Uint8Array(crypto.createHmac("sha256", config.sessionSecret).update(`passkey:${owner.id}`).digest()),
        attestationType: "none",
        excludeCredentials: of(owner.id).map((p) => ({ id: p.id, transports: p.transports })),
        // Found without a name being typed, and never without a face, a finger or the phone's code: nothing else is asked for.
        authenticatorSelection: { residentKey: "required", userVerification: "required" },
      });
      begin(c, options.challenge, owner.id);
      return options;
    },

    /** Saves the passkey if the answer is right. */
    async register(c: Context, ownerId: number, response: unknown): Promise<boolean> {
      const expectedChallenge = take(c, ownerId);
      if (!expectedChallenge) return false;
      const { verifyRegistrationResponse } = await library();
      try {
        const { verified, registrationInfo } = await verifyRegistrationResponse({
          response: response as RegistrationResponseJSON, expectedChallenge, expectedOrigin: origin, expectedRPID: rpID, requireUserVerification: true,
        });
        if (!verified) return false;
        const { id, publicKey, counter, transports } = registrationInfo.credential;
        // Somebody else's passkey is never taken over: the id is the key of the table.
        return db.insert(passkeys).values({ id, ownerId, publicKey: Buffer.from(publicKey), counter, transports: transports ?? [], createdAt: Date.now() }).onConflictDoNothing().run().changes > 0;
      } catch (e) {
        console.warn(`passkey registration refused: ${(e as Error).message}`);
        return false;
      }
    },

    /** To sign in: what the browser needs for `startAuthentication`. Nobody is named; the phone offers what it has. */
    async signInOptions(c: Context) {
      const { generateAuthenticationOptions } = await library();
      const options = await generateAuthenticationOptions({ rpID, userVerification: "required", allowCredentials: [] });
      begin(c, options.challenge, null);
      return options;
    },

    /** Whose passkey it was, or null. The app signs that owner in. */
    async signIn(c: Context, response: unknown): Promise<number | null> {
      const expectedChallenge = take(c, null);
      const id = (response as { id?: unknown } | null)?.id;
      if (!expectedChallenge || typeof id !== "string") return null;
      const p = db.select().from(passkeys).where(eq(passkeys.id, id)).get();
      if (!p) return null;
      const { verifyAuthenticationResponse } = await library();
      try {
        const { verified, authenticationInfo } = await verifyAuthenticationResponse({
          response: response as AuthenticationResponseJSON, expectedChallenge, expectedOrigin: origin, expectedRPID: rpID, requireUserVerification: true,
          credential: { id: p.id, publicKey: new Uint8Array(p.publicKey), counter: p.counter, transports: p.transports },
        });
        if (!verified) return null;
        db.update(passkeys).set({ counter: authenticationInfo.newCounter, lastUsedAt: Date.now() }).where(eq(passkeys.id, p.id)).run();
        return p.ownerId;
      } catch (e) {
        console.warn(`passkey refused: ${(e as Error).message}`);
        return null;
      }
    },
  };
}
export type Passkeys = ReturnType<typeof createPasskeys>;
