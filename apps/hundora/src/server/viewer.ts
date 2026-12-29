import type { Context } from "hono";
import { deleteCookie, getSignedCookie, setSignedCookie } from "hono/cookie";
import { createMiddleware } from "hono/factory";
import { and, eq, inArray, isNull } from "drizzle-orm";
import { localNow, type Auth, type AuthUser } from "@homelab/server-kit";
import type { Config } from "./config";
import type { Db } from "./db";
import { goneFrom, memberships, readers } from "./db/schema";
import { ApiError, randomToken } from "./http";
import type { Person } from "../shared/api";

export type Reader = typeof readers.$inferSelect;
export type AppEnv = { Variables: { user: AuthUser | null; admin: boolean; reader: Reader | null } };

const COOKIE = "reader";
/** The longest a browser keeps a cookie. It is set again on every visit, so it only runs out for someone who is gone that long. */
const COOKIE_MAX_AGE = 400 * 24 * 3600;

export async function rememberReader(c: Context, config: Config, token: string) {
  await setSignedCookie(c, COOKIE, token, config.sessionSecret, {
    httpOnly: true, sameSite: "Lax", secure: config.production, path: "/", maxAge: COOKIE_MAX_AGE,
  });
}
export const forgetReader = (c: Context) => { deleteCookie(c, COOKIE, { path: "/" }); };

export function createReader(db: Db, name: string, userId: number | null = null): Reader {
  return db.insert(readers).values({ name, token: randomToken(), userId, createdAt: Date.now() }).returning().get();
}

/**
 * Who is asking: the reader of the Pocket ID user, else the one in the cookie. Someone who came by a club's link and
 * then signs in keeps their shelf: the reader in the cookie becomes the user's. An account alone lets nobody in, since
 * the suite's other apps have accounts for people who weren't invited here: only the admin gets a reader by signing in.
 */
export function viewerMiddleware(db: Db, config: Config, auth: Auth) {
  return createMiddleware<AppEnv>(async (c, next) => {
    const user = await auth.currentUser(c);
    const token = await getSignedCookie(c, config.sessionSecret, COOKIE);
    const fromCookie = token ? db.select().from(readers).where(eq(readers.token, token)).get() ?? null : null;
    const admin = user !== null && (await auth.isAdmin(c, user));
    let reader = fromCookie;
    if (user) {
      reader = db.select().from(readers).where(eq(readers.userId, user.id)).get() ?? null;
      if (!reader && fromCookie && fromCookie.userId === null) {
        db.update(readers).set({ userId: user.id }).where(and(eq(readers.id, fromCookie.id), isNull(readers.userId))).run();
        reader = { ...fromCookie, userId: user.id };
      }
      if (!reader && admin) reader = createReader(db, (user.name ?? "").trim().split(/\s+/)[0] || "Admin", user.id);
    }
    c.set("user", user);
    c.set("admin", admin);
    c.set("reader", reader);
    await next();
  });
}

export function me(c: Context<AppEnv>): Reader {
  const r = c.get("reader");
  if (!r) throw new ApiError(401, "nobody here yet");
  return r;
}

/** Everyone the reader shares a club with, themselves not included. */
export function friendsOf(db: Db, readerId: number): Set<number> {
  const mine = db.select({ id: memberships.clubId }).from(memberships).where(eq(memberships.readerId, readerId)).all().map((m) => m.id);
  if (!mine.length) return new Set();
  const ids = db.selectDistinct({ id: memberships.readerId }).from(memberships).where(inArray(memberships.clubId, mine)).all().map((m) => m.id);
  return new Set(ids.filter((id) => id !== readerId));
}

/** Friends, and those who were until they were removed: what they wrote for the club is still there. */
export function voicesOf(db: Db, readerId: number): Set<number> {
  const gone = db.select({ id: goneFrom.readerId }).from(goneFrom).innerJoin(memberships, eq(memberships.clubId, goneFrom.clubId)).where(eq(memberships.readerId, readerId)).all();
  return new Set([...friendsOf(db, readerId), ...gone.map((g) => g.id)]);
}

/**
 * Whether the reader sees what everyone says: in a club, or signed in as admin. Someone who was removed from their only
 * club keeps their own shelf and nothing else, and can't start a club to get back in.
 */
export const isInside = (db: Db, r: Reader, admin: boolean) =>
  admin || !!db.select({ id: memberships.clubId }).from(memberships).where(eq(memberships.readerId, r.id)).get();

export const toPerson = (r: Pick<Reader, "id" | "name" | "removedAt">): Person => (r.removedAt === null ? { id: r.id, name: r.name } : { id: r.id, name: "", gone: true });
/** People by id, for the names beside what they wrote. */
export function peopleById(db: Db, ids: Iterable<number>): Map<number, Person> {
  const list = [...new Set(ids)];
  if (!list.length) return new Map();
  return new Map(db.select().from(readers).where(inArray(readers.id, list)).all().map((r) => [r.id, toPerson(r)]));
}

/** The friends live in Sweden, and so do the app's days. */
export const today = () => localNow(new Date(), "Europe/Stockholm").date;
