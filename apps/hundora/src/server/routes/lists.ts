import { Hono, type Context } from "hono";
import { and, count, eq, max } from "drizzle-orm";
import type { Db } from "../db";
import { books, listBooks, lists, SEE } from "../db/schema";
import { arr, badRequest, conflict, forbidden, idParam, int, notFound, oneOf, optStr, readBody, str, type Body } from "../http";
import { listPage, listsFor, mayAdd, maySeeList, togetherPage, viewerOf, wantPage, type Viewer } from "../lists";
import { me, peopleById, type AppEnv } from "../viewer";
import { LIST_TITLE_MAX, LIST_WHY_MAX } from "../../shared/api";

const LISTS_MAX = 100;
const BOOKS_MAX = 500;

export function listRoutes(db: Db) {
  const app = new Hono<AppEnv>();
  const viewer = (c: Context<AppEnv>) => viewerOf(db, me(c), c.get("admin"));
  /** The list in the path. To someone who may not see it, it doesn't exist. */
  const listOf = (c: Context<AppEnv>) => {
    const v = viewer(c);
    const l = db.select().from(lists).where(eq(lists.id, idParam(c, "id"))).get();
    if (!l || !maySeeList(l, v)) throw notFound();
    return { l, v };
  };
  const ownList = (c: Context<AppEnv>) => {
    const { l, v } = listOf(c);
    if (l.ownerId !== v.reader.id) throw forbidden("only its owner");
    return { l, v };
  };
  const touch = (id: number) => db.update(lists).set({ updatedAt: Date.now() }).where(eq(lists.id, id)).run();

  /** Who sees it, as asked for: only a club one is in, and everyone only from someone who is one of them. */
  const audience = (b: Body, v: Viewer) => {
    const see = oneOf(b.see, "see", SEE);
    if (see === "all" && !v.inside) throw forbidden("not in a club");
    const clubId = see === "club" ? int(b.clubId, "clubId", 1) : null;
    if (clubId !== null && !v.clubs.some((k) => k.id === clubId)) throw badRequest("not in that club");
    return { see, clubId };
  };

  app.get("/", (c) => {
    const book = Number(c.req.query("book"));
    return c.json(listsFor(db, viewer(c), Number.isSafeInteger(book) && book > 0 ? book : null));
  });
  app.get("/want", (c) => c.json(wantPage(db, viewer(c))));
  app.get("/:id{together-[0-9]+}", (c) => {
    const page = togetherPage(db, viewer(c), Number(c.req.param("id").slice("together-".length)));
    if (!page) throw notFound();
    return c.json(page);
  });
  app.get("/:id", (c) => { const { l, v } = listOf(c); return c.json(listPage(db, l, v)); });

  app.post("/", async (c) => {
    const v = viewer(c);
    const b = await readBody(c);
    if (db.select({ n: count() }).from(lists).where(eq(lists.ownerId, v.reader.id)).get()!.n >= LISTS_MAX) throw conflict("too many lists");
    const now = Date.now();
    const { id } = db.insert(lists).values({
      ownerId: v.reader.id, title: str(b, "title", LIST_TITLE_MAX), ...audience(b, v), othersAdd: b.othersAdd === true, ranked: b.ranked === true, createdAt: now, updatedAt: now,
    }).returning().get();
    return c.json({ id });
  });

  app.patch("/:id", async (c) => {
    const { l, v } = ownList(c);
    const b = await readBody(c);
    const seen = b.see === undefined ? null : audience(b, v);
    db.transaction((tx) => {
      tx.update(lists).set({
        ...(seen ?? {}), updatedAt: Date.now(), ...(b.title === undefined ? {} : { title: str(b, "title", LIST_TITLE_MAX) }),
        ...(b.othersAdd === undefined ? {} : { othersAdd: b.othersAdd === true }), ...(b.ranked === undefined ? {} : { ranked: b.ranked === true }),
      }).where(eq(lists.id, l.id)).run();
      // Opening a list to everyone opens what its owner wrote. What others wrote for friends stays among friends.
      if (seen?.see === "all") tx.update(listBooks).set({ toAll: true }).where(and(eq(listBooks.listId, l.id), eq(listBooks.readerId, v.reader.id))).run();
    });
    return c.json({ ok: true });
  });
  app.delete("/:id", (c) => {
    const { l } = listOf(c);
    // One whose owner was removed is nobody's to take down but the admin's.
    const orphan = l.ownerId !== null && c.get("admin") && peopleById(db, [l.ownerId]).get(l.ownerId)?.gone;
    db.delete(lists).where(eq(lists.id, orphan ? l.id : ownList(c).l.id)).run();
    return c.json({ ok: true });
  });

  app.post("/:id/books", async (c) => {
    const { l, v } = listOf(c);
    if (!mayAdd(l, v)) throw forbidden("not open for others");
    const b = await readBody(c);
    const bookId = int(b.bookId, "bookId", 1);
    if (!db.select({ id: books.id }).from(books).where(eq(books.id, bookId)).get()) throw badRequest("no such book");
    const old = db.select({ id: listBooks.id }).from(listBooks).where(and(eq(listBooks.listId, l.id), eq(listBooks.bookId, bookId))).get();
    if (old) return c.json(old);
    const now = db.select({ n: count(), last: max(listBooks.place) }).from(listBooks).where(eq(listBooks.listId, l.id)).get()!;
    if (now.n >= BOOKS_MAX) throw conflict("the list is full");
    const { id } = db.insert(listBooks).values({
      listId: l.id, bookId, readerId: v.reader.id, why: optStr(b, "why", LIST_WHY_MAX) ?? null, whySpoils: b.whySpoils === true, toAll: l.see === "all", // Last, also in a ranked list: only its owner puts books in order.
      place: (now.last ?? 0) + 1, addedAt: Date.now(),
    }).returning().get();
    touch(l.id);
    return c.json({ id });
  });

  const itemOf = (c: Context<AppEnv>) => {
    const { l, v } = listOf(c);
    const item = db.select().from(listBooks).where(and(eq(listBooks.id, idParam(c, "item")), eq(listBooks.listId, l.id))).get();
    if (!item) throw notFound();
    return { l, v, item };
  };
  /** The reason is its writer's, also in somebody else's list. */
  app.patch("/:id/books/:item", async (c) => {
    const { l, v, item } = itemOf(c);
    if (item.readerId !== v.reader.id) throw forbidden("somebody else's");
    const b = await readBody(c);
    db.update(listBooks).set({ why: optStr(b, "why", LIST_WHY_MAX) ?? null, whySpoils: b.whySpoils === true, toAll: l.see === "all" }).where(eq(listBooks.id, item.id)).run();
    return c.json({ ok: true });
  });
  app.delete("/:id/books/:item", (c) => {
    const { l, v, item } = itemOf(c);
    if (!listPage(db, l, v).items.find((i) => i.id === item.id)?.mayRemove) throw forbidden("somebody else's");
    db.delete(listBooks).where(eq(listBooks.id, item.id)).run();
    return c.json({ ok: true });
  });

  /** The whole order. A book somebody added in the meantime isn't in it, and stays last. */
  app.put("/:id/order", async (c) => {
    const { l } = ownList(c);
    if (!l.ranked) throw conflict("not ranked");
    const asked = arr((await readBody(c)).items, "items", BOOKS_MAX).map((n) => int(n, "items", 1));
    const now = db.select({ id: listBooks.id }).from(listBooks).where(eq(listBooks.listId, l.id)).orderBy(listBooks.place, listBooks.id).all().map((i) => i.id);
    const order = [...new Set([...asked.filter((id) => now.includes(id)), ...now])];
    db.transaction((tx) => { order.forEach((id, i) => tx.update(listBooks).set({ place: i + 1 }).where(eq(listBooks.id, id)).run()); });
    touch(l.id);
    return c.json({ ok: true });
  });

  return app;
}
