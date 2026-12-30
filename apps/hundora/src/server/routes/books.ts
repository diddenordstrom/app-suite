import { Hono, type Context } from "hono";
import { and, eq, inArray } from "drizzle-orm";
import { createRateLimiter } from "@homelab/server-kit";
import { aboutFor, findAbout } from "../about";
import type { Catalogue } from "../catalogue";
import type { Db } from "../db";
import { books, covers, hearts, readings, thoughts } from "../db/schema";
import { heartsFor } from "../hearts";
import { maySeeLine, reached, saidStatus } from "../hold";
import type { ListeningService } from "../listening";
import { loansOf } from "../loans";
import { ApiError, badRequest, forbidden, idParam, int, notFound, oneOf, optStr, readBody, str } from "../http";
import { earlier, pageOf, readingOf, setChapters, slipsIn, slipView } from "../reading";
import { reviewsOf, worldRating } from "../reviews";
import { backOpen, fillIn, findSeries, inSeries, openSeries, seriesPage } from "../series";
import { savedCover, savedFor, saveFound } from "../saved";
import { countStamps } from "../stamps";
import { longerOf, saysSomething, verdictOf } from "../verdicts";
import { friendsOf, isInside, me, peopleById, voicesOf, type AppEnv } from "../viewer";
import { briefs } from "../views";
import { bookKey, words } from "../../shared/bookkey";
import { PLACARD_MAX, WORLD_MIN } from "../../shared/api";
import type { Average, BookPage, Guess, SearchResult } from "../../shared/api";

export const CHAPTERS_MAX = 400;

export function bookOf(db: Db, c: Context<AppEnv>) {
  const book = db.select().from(books).where(eq(books.id, idParam(c, "id"))).get();
  if (!book) throw notFound();
  return book;
}
const average = (list: (number | null)[]): Average | null => {
  const given = list.filter((n) => n !== null);
  return given.length ? { rating: given.reduce((a, b) => a + b, 0) / given.length, count: given.length } : null;
};

export function bookRoutes(db: Db, catalogue: Catalogue, listening: ListeningService) {
  const app = new Hono<AppEnv>();
  const asks = createRateLimiter({ max: 60, windowMs: 60_000 });
  const mayAsk = (c: Context<AppEnv>) => { if (!asks.hit(String(me(c).id), Date.now())) throw new ApiError(409, "slow down"); };

  /** `here=1`: only what this server knows, at once. Otherwise the catalogues are asked, and what they say is kept. */
  app.get("/search", async (c) => {
    const near = c.req.query("here") === "1";
    if (near) me(c); else mayAsk(c);
    const q = (c.req.query("q") ?? "").slice(0, 100);
    const asked = words(q);
    if (!asked.length) return c.json({ books: [], found: [], partial: false, loans: [], lends: false } satisfies SearchResult);
    const all = db.select({ id: books.id, key: books.key, title: books.title, author: books.author, original: books.original }).from(books).all();
    const here = all.filter((b) => { const w = words(`${b.title} ${b.author} ${b.original ?? ""}`); return asked.every((a) => w.some((x) => x.startsWith(a))); }).slice(0, 12);
    const { found, partial } = near ? { found: savedFor(db, q), partial: false } : await catalogue.search(q);
    if (!near) {
      saveFound(db, found, q);
      // One of them didn't answer: what it said another time is still true.
      if (partial) { const keys = new Set(found.map((f) => bookKey(f.title, f.author))); found.push(...savedFor(db, q).filter((f) => !keys.has(bookKey(f.title, f.author)))); }
    }
    const known = new Set(all.map((b) => b.key));
    // What is already here but matched only in the catalogue is shown as the one that is here.
    const keys = new Map(all.map((b) => [b.key, b.id]));
    const ids = [...new Set([...here.map((b) => b.id), ...found.flatMap((f) => keys.get(bookKey(f.title, f.author)) ?? [])])];
    const by = briefs(db, ids);
    const loans = loansOf(db, me(c).id);
    return c.json({ loans: loans.flatMap((l) => (ids.includes(l.book.id) ? { bookId: l.book.id, copyId: l.id } : [])), lends: loans.some((l) => !l.own), books: ids.map((id) => by.get(id)!), found: found.filter((f) => !known.has(bookKey(f.title, f.author))), partial } satisfies SearchResult);
  });

  const image = (c: Context, p: { type: string; data: Buffer }) =>
    c.body(new Uint8Array(p.data), 200, { "content-type": p.type, "cache-control": "private, max-age=604800", "x-content-type-options": "nosniff" });

  /** Covers in a search, fetched for the reader so that Open Library sees this server and not their phone. */
  app.get("/found-cover/:id", async (c) => {
    me(c);
    const p = await savedCover(db, catalogue, idParam(c, "id"));
    if (!p) throw notFound();
    return image(c, p);
  });

  app.post("/", async (c) => {
    const reader = me(c);
    mayAsk(c);
    const b = await readBody(c);
    const title = str(b, "title", 200);
    const author = str(b, "author", 120);
    const key = bookKey(title, author);
    const old = db.select({ id: books.id }).from(books).where(eq(books.key, key)).get();
    if (old) return c.json({ id: old.id });
    const source = oneOf(b.source ?? "manual", "source", ["libris", "openlibrary", "manual"]);
    const coverId = b.coverId == null ? null : int(b.coverId, "coverId", 1);
    const isbns = Array.isArray(b.isbns) ? b.isbns.filter((i): i is string => typeof i === "string" && /^[\dX]{10,13}$/.test(i)).slice(0, 5) : [];
    const id = db.insert(books).values({
      key, title, author, source, year: b.year == null ? null : int(b.year, "year", 0), language: typeof b.language === "string" ? b.language.slice(0, 3) : null,
      work: typeof b.work === "string" && /^OL\d+W$/.test(b.work) ? b.work : null, addedBy: reader.id, createdAt: Date.now(),
    }).returning().get().id;
    // The cover may take a while. The book is there either way, with a drawn one until the picture has come.
    const cover = catalogue.coverFor({ coverId, isbns }).then((p) => {
      if (p) db.insert(covers).values({ bookId: id, ...p, setAt: Date.now() }).onConflictDoNothing().run();
    }).catch((e: unknown) => console.warn(`cover: ${(e as Error).message}`));
    const series = source === "manual" ? null : findSeries(db, catalogue, id).catch((e: unknown) => { console.warn(`series: ${(e as Error).message}`); });
    const added = db.select().from(books).where(eq(books.id, id)).get()!;
    const world = worldRating(db, catalogue, added);
    const about = findAbout(db, catalogue, added);
    await Promise.race([Promise.all([cover, series, world, about]), new Promise((r) => setTimeout(r, 2500))]);
    return c.json({ id });
  });

  app.get("/:id/cover", (c) => {
    me(c);
    const p = db.select().from(covers).where(eq(covers.bookId, idParam(c, "id"))).get();
    if (!p) throw notFound();
    return image(c, p);
  });

  app.get("/:id/covers", async (c) => {
    mayAsk(c);
    const { work } = bookOf(db, c);
    return c.json(work ? await catalogue.coversOf(work).catch(() => []) : []);
  });
  /** Another edition's cover, or none: then one is drawn. */
  app.put("/:id/cover", async (c) => {
    mayAsk(c);
    const book = bookOf(db, c);
    const { coverId } = await readBody(c);
    if (coverId === null) { db.delete(covers).where(eq(covers.bookId, book.id)).run(); return c.json({ ok: true }); }
    const p = await catalogue.cover(int(coverId, "coverId", 1), "L");
    if (!p) throw notFound("no such cover");
    const row = { ...p, setAt: Date.now() };
    db.insert(covers).values({ bookId: book.id, ...row }).onConflictDoUpdate({ target: covers.bookId, set: row }).run();
    return c.json({ ok: true });
  });

  app.get("/:id", (c) => {
    const reader = me(c);
    const book = bookOf(db, c);
    fillIn(db, catalogue, book);
    void worldRating(db, catalogue, book);
    const friends = friendsOf(db, reader.id);
    const voices = voicesOf(db, reader.id);
    const inside = isInside(db, reader, c.get("admin"));
    const rows = db.select().from(readings).where(inside ? eq(readings.bookId, book.id) : inArray(readings.readerId, [reader.id])).all().filter((r) => r.bookId === book.id);
    const mine = rows.find((r) => r.readerId === reader.id);
    const at = reached(mine);
    const found = slipsIn(db, book.id, reader.id);
    const people = peopleById(db, [...rows.map((r) => r.readerId), ...found.map((s) => s.readerId)]);
    const ours = (r: { readerId: number }) => r.readerId === reader.id || voices.has(r.readerId);
    const liked = heartsFor(db, rows, reader.id);
    const outside = inside ? reviewsOf(db, book.id, reader.id, c.get("admin"), at) : [];
    const body: BookPage = {
      book: briefs(db, [book.id]).get(book.id)!,
      mine: mine ? {
        status: mine.status, pos: mine.pos, startedOn: mine.startedOn, endedOn: mine.endedOn, endedAbout: mine.endedAbout, rating: mine.rating, stamps: mine.stamps,
        guess: mine.guess as Guess | null, line: mine.line, lineSpoils: mine.lineSpoils, longer: mine.longer, longerSpoils: mine.longerSpoils, note: mine.note, pages: mine.pages, page: pageOf(mine, book), byPage: mine.byPage, again: mine.nth > 1,
        thought: db.select({ text: thoughts.text }).from(thoughts).where(and(eq(thoughts.readerId, reader.id), eq(thoughts.bookId, book.id))).get()?.text || null,
        earlier: earlier(db, reader.id, book.id).filter((p) => p.status === "finished").map((p) => ({ endedOn: p.endedOn, endedAbout: p.endedAbout, rating: p.rating })),
      } : null,
      friends: average(rows.filter(ours).map((r) => r.rating)),
      all: average(rows.map((r) => r.rating)),
      slips: found.map((s) => slipView(s, reader.id, at, people)),
      verdicts: rows.filter(saysSomething).sort((a, b) => Number(ours(b)) - Number(ours(a)) || (b.endedAt ?? 0) - (a.endedAt ?? 0)).slice(0, 30)
        .map((r) => verdictOf(r, reader.id, at, people.get(r.readerId)!, ours(r), liked)),
      stamps: countStamps(rows.filter(ours), reader.id, at),
      readers: rows.filter((r) => r.readerId !== reader.id && friends.has(r.readerId) && r.status !== "want").map((r) => ({ by: people.get(r.readerId)!, pos: r.pos, status: r.status })),
      critics: average(outside.map((r) => r.rating)), reviews: outside, mayReview: inside,
      world: book.worldRating !== null && book.worldCount >= WORLD_MIN ? { rating: book.worldRating, count: book.worldCount } : null,
      heard: listening.heardBook(reader.id, book.id),
      loans: loansOf(db, reader.id, [book.id]),
      placard: book.placard, series: inSeries(db, book.id), admin: c.get("admin"), mayEdit: book.addedBy === reader.id || c.get("admin"),
    };
    return c.json(body);
  });

  /** Asked for by itself, as the first who opens a book may have to wait for Libris. */
  app.get("/:id/about", async (c) => {
    const reader = me(c);
    const book = bookOf(db, c);
    // The series too: until it is known, the back of a later part would lie open.
    await Promise.all([findAbout(db, catalogue, book), openSeries(db, catalogue, book)]);
    return c.json(aboutFor(db, book.id, c.req.query("unfold") === "1" || backOpen(db, reader.id, book.id)));
  });

  /** The other books in its series, asked for by itself for the same reason. Null when no catalogue knows of one. */
  app.get("/:id/series", async (c) => {
    const reader = me(c);
    const s = await openSeries(db, catalogue, bookOf(db, c));
    return c.json(s && seriesPage(db, s, reader.id, friendsOf(db, reader.id), isInside(db, reader, c.get("admin"))));
  });

  /** All of what somebody wrote. One that is held back is answered as if there were none, like a heart on such a line. */
  app.get("/:id/longer/:rid", (c) => {
    const reader = me(c);
    const book = bookOf(db, c);
    const rid = idParam(c, "rid");
    const r = rid === reader.id || isInside(db, reader, c.get("admin")) ? readingOf(db, rid, book.id) : undefined;
    if (!r || saidStatus(r) === null || longerOf(r, reader.id, reached(readingOf(db, reader.id, book.id))) !== "open") throw notFound();
    return c.json({ text: r.longer! });
  });

  /** A heart on somebody's line, or taken back. A line the reader may not see can't be liked, and isn't said to be there. */
  app.put("/:id/lines/:rid/heart", async (c) => {
    const reader = me(c);
    const book = bookOf(db, c);
    const rid = idParam(c, "rid");
    if (rid === reader.id) throw badRequest("one's own");
    const line = isInside(db, reader, c.get("admin")) ? readingOf(db, rid, book.id) : undefined;
    if (!line || line.line === null || saidStatus(line) === null || !maySeeLine(line, reader.id, reached(readingOf(db, reader.id, book.id)))) throw notFound();
    const row = { writerId: rid, bookId: book.id, readerId: reader.id };
    if ((await readBody(c)).on === true) db.insert(hearts).values(row).onConflictDoNothing().run();
    else db.delete(hearts).where(and(eq(hearts.writerId, rid), eq(hearts.bookId, book.id), eq(hearts.readerId, reader.id))).run();
    return c.json({ ok: true });
  });

  app.patch("/:id", async (c) => {
    const reader = me(c);
    const book = bookOf(db, c);
    const b = await readBody(c);
    if (b.title !== undefined || b.author !== undefined) {
      if (book.addedBy !== reader.id && !c.get("admin")) throw forbidden();
      const title = b.title === undefined ? book.title : str(b, "title", 200);
      const author = b.author === undefined ? book.author : str(b, "author", 120);
      const key = bookKey(title, author);
      const taken = db.select({ id: books.id }).from(books).where(eq(books.key, key)).get();
      if (taken && taken.id !== book.id) throw new ApiError(409, "that book is already here");
      db.update(books).set({ title, author, key }).where(eq(books.id, book.id)).run();
    }
    if (b.placard !== undefined) {
      if (!c.get("admin")) throw forbidden("only the admin");
      db.update(books).set({ placard: optStr(b, "placard", PLACARD_MAX) }).where(eq(books.id, book.id)).run();
    }
    if (b.chapters !== undefined) {
      const n = int(b.chapters, "chapters", 1);
      if (n > CHAPTERS_MAX) throw badRequest("too many chapters");
      setChapters(db, book, n);
    }
    return c.json({ ok: true });
  });

  return app;
}
