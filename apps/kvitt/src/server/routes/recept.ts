/**
 * /recept: the door for Recept (apps/recept), which sends a week's shopping here. Opened with the key both apps share,
 * never by a browser. Recept says who the user is by `sub`, the same for both apps in the identity provider. It can see
 * the names of that user's households and add things to their own list, and nothing else.
 */
import crypto from "node:crypto";
import { Hono } from "hono";
import { and, desc, eq, isNull, max } from "drizzle-orm";
import type { Db } from "../db";
import { households, items, lists, memberships, users } from "../db/schema";
import type { EventBus } from "../events";
import { ApiError, arr, badRequest, forbidden, int, optStr, readBody, str, type Body } from "../http";

const hash = (s: string) => crypto.createHash("sha256").update(s).digest();

export function receptRoutes(db: Db, bus: EventBus, key: string) {
  const app = new Hono();
  app.use("*", async (c, next) => {
    if (!key) throw new ApiError(404, "not found");
    if (!crypto.timingSafeEqual(hash(c.req.header("authorization") ?? ""), hash(`Bearer ${key}`))) throw new ApiError(401, "unauthorized");
    await next();
  });

  const membershipsOf = (b: Body) => db.select({ memberId: memberships.id, id: households.id, name: households.name }).from(memberships)
    .innerJoin(users, eq(users.id, memberships.userId)).innerJoin(households, eq(households.id, memberships.householdId))
    .where(and(eq(users.sub, str(b, "sub", 300)), isNull(memberships.removedAt))).orderBy(memberships.id).all();

  app.post("/households", async (c) => c.json({ households: membershipsOf(await readBody(c)).map(({ id, name }) => ({ id, name })) }));

  /** Adds to the user's open list with that name, or makes it: a dish added on Wednesday joins the week's list. */
  app.post("/list", async (c) => {
    const b = await readBody(c);
    const householdId = int(b.householdId, "householdId", 1);
    const me = membershipsOf(b).find((m) => m.id === householdId);
    if (!me) throw forbidden("not a member of this household");
    const title = str(b, "title", 100);
    const rows = arr(b.items, "items", 300).map((v) => {
      if (!v || typeof v !== "object") throw badRequest("an item must be an object");
      const i = v as Body;
      return { text: str(i, "text", 200), quantity: optStr(i, "quantity", 50) ?? null, note: optStr(i, "note", 300) ?? null };
    });
    if (!rows.length) throw badRequest("items is empty");
    const now = Date.now();
    const listId = db.transaction((tx) => {
      const open = tx.select({ id: lists.id }).from(lists)
        .where(and(eq(lists.householdId, householdId), eq(lists.ownerId, me.memberId), eq(lists.title, title), isNull(lists.archivedAt))).orderBy(desc(lists.id)).get();
      const id = open?.id ?? tx.insert(lists).values({ householdId, ownerId: me.memberId, title, createdAt: now, updatedAt: now }).returning({ id: lists.id }).get().id;
      const top = tx.select({ p: max(items.position) }).from(items).where(eq(items.listId, id)).get()?.p ?? 0;
      tx.insert(items).values(rows.map((r, n) => ({ ...r, listId: id, position: top + 1 + n, createdAt: now, updatedAt: now }))).run();
      tx.update(lists).set({ updatedAt: now }).where(eq(lists.id, id)).run();
      return id;
    });
    bus.emit(householdId, "lists");
    return c.json({ listId });
  });
  return app;
}
