/** What a reader does with a book: moves on in it, writes slips, closes it, puts it on the shelf. */
import { Hono, type Context } from "hono";
import { and, asc, desc, eq, inArray, ne } from "drizzle-orm";
import type { Db } from "../db";
import { books, ownStamps, pastReadings, progress, READING_STATUS, readings, slips, thoughts } from "../db/schema";
import { yearOf } from "../goals";
import { hasFinished, maySeeSlip, reached } from "../hold";
import type { ListeningService } from "../listening";
import { arr, badRequest, conflict, forbidden, idParam, int, notFound, oneOf, optStr, readBody, str, type Body } from "../http";
import { factsFor } from "../facts";
import { backToLast, days, finish, foldAt, fullPos, moveTo, onPage, openedByFinishing, readAgain, readingOf, save, slipView, stillOpen } from "../reading";
import { nextPart } from "../series";
import { drawerFor, keepStamps, readStamps } from "../stamps";
import { me, today, toPerson, type AppEnv } from "../viewer";
import { briefs } from "../views";
import { GUESSES, LINE_MAX, LONGER_MAX, PAGES_MAX, SLIP_MAX, THOUGHT_MAX, TROPES, type Ending, type Thinking, type Thoughts, type ShelfBook } from "../../shared/api";
import { bookOf } from "./books";

/** A slip can be unfolded while it is being laid. After that it is shut, for its writer too. */
const UNFOLD_MS = 15 * 60_000;

export function readPage(b: Body): { page: number; pages?: number } {
  const pages = b.pages == null ? undefined : int(b.pages, "pages", 1);
  if (pages !== undefined && pages > PAGES_MAX) throw badRequest(`pages is at most ${PAGES_MAX}`);
  return { page: int(b.page, "page", 0), pages };
}

export function readingRoutes(db: Db, listening: ListeningService) {
  const app = new Hono<AppEnv>();
  const mine = (c: Context<AppEnv>) => { const reader = me(c); const book = bookOf(db, c); return { reader, book, r: readingOf(db, reader.id, book.id) }; };

  app.put("/books/:id/reading", async (c) => {
    const { reader, book, r } = mine(c);
    const b = await readBody(c);
    const status = oneOf(b.status, "status", READING_STATUS);
    if (status === "finished") throw badRequest("finish it instead");
    if (status === "want") {
      // It would lose when it was read. Reading it again is a time of its own.
      if (r && hasFinished(r)) throw conflict("already read");
      save(db, reader.id, book, { status, endedOn: null, endedAt: null });
    }
    // It wasn't the end after all: back to where they were before it.
    else if (status === "reading") save(db, reader.id, book, { status, pos: r?.posBefore ?? r?.pos ?? 0, startedOn: r?.startedOn ?? today(), ...stillOpen(db, reader.id, book.id) });
    else if (r && r.nth > 1) backToLast(db, r, "put down");
    else save(db, reader.id, book, { status, pos: r?.posBefore ?? r?.pos ?? 0, posBefore: null, endedOn: today(), endedAt: Date.now(), line: optStr(b, "line", LINE_MAX) ?? null });
    return c.json({ ok: true });
  });

  app.post("/books/:id/again", (c) => { readAgain(db, mine(c).r); return c.json({ ok: true }); });
  /** This time was a mistake: the one before is the latest again. */
  app.delete("/books/:id/again", (c) => { backToLast(db, mine(c).r, "undo"); return c.json({ ok: true }); });

  /** Off the shelf, with every time it was read. */
  app.delete("/books/:id/reading", (c) => {
    const { reader, book } = mine(c);
    db.transaction((tx) => {
      tx.delete(readings).where(and(eq(readings.readerId, reader.id), eq(readings.bookId, book.id))).run();
      tx.delete(pastReadings).where(and(eq(pastReadings.readerId, reader.id), eq(pastReadings.bookId, book.id))).run();
      tx.delete(progress).where(and(eq(progress.readerId, reader.id), eq(progress.bookId, book.id))).run();
      tx.delete(slips).where(and(eq(slips.readerId, reader.id), eq(slips.bookId, book.id))).run();
      tx.delete(thoughts).where(and(eq(thoughts.readerId, reader.id), eq(thoughts.bookId, book.id))).run();
    });
    return c.json({ ok: true });
  });

  app.post("/books/:id/progress", async (c) => {
    const { reader, book, r } = mine(c);
    const pos = int((await readBody(c)).pos, "pos");
    if (pos > fullPos(book)) throw badRequest("past the end");
    if (r?.status === "reading" && pos < r.pos) listening.letGo(reader.id, book.id);
    moveTo(db, reader.id, book, pos, { page: null, byPage: false });
    return c.json({ ok: true });
  });

  /** A dog-ear on a page, for a book without chapters to go by or for whoever would rather. */
  app.post("/books/:id/page", async (c) => {
    const { reader, book, r } = mine(c);
    const at = readPage(await readBody(c));
    const { pos } = db.transaction(() => foldAt(db, reader.id, book, at.page, at.pages));
    if (r?.status === "reading" && pos < r.pos) listening.letGo(reader.id, book.id);
    return c.json({ pos, over: pos >= fullPos(book) });
  });

  app.post("/books/:id/slips", async (c) => {
    const { reader, book, r } = mine(c);
    const b = await readBody(c);
    const text = str(b, "text", SLIP_MAX);
    const pos = int(b.pos, "pos", book.chapters ? 1 : 0);
    // In the chapter they are in the middle of, at the furthest.
    if (!r || r.status === "want" || pos > (hasFinished(r) ? fullPos(book) : Math.min(fullPos(book), r.pos + 1))) throw badRequest("not read that far");
    const s = db.insert(slips).values({ readerId: reader.id, bookId: book.id, pos, text, folded: b.folded === true, createdAt: Date.now() }).returning().get();
    return c.json(slipView(s, reader.id, reached(r), new Map([[reader.id, toPerson(reader)]])));
  });

  const ownSlip = (c: Context<AppEnv>) => {
    const s = db.select().from(slips).where(and(eq(slips.id, idParam(c, "id")), eq(slips.readerId, me(c).id))).get();
    if (!s) throw notFound();
    return s;
  };
  app.patch("/slips/:id", async (c) => {
    const s = ownSlip(c);
    const folded = (await readBody(c)).folded === true;
    if (s.folded && !folded && s.createdAt < Date.now() - UNFOLD_MS && !reached(readingOf(db, s.readerId, s.bookId)).finished) throw forbidden("folded until the book is finished");
    db.update(slips).set({ folded }).where(eq(slips.id, s.id)).run();
    return c.json({ ok: true });
  });
  app.delete("/slips/:id", (c) => {
    db.delete(slips).where(eq(slips.id, ownSlip(c).id)).run();
    return c.json({ ok: true });
  });

  /** How many pages the reader's own edition has, or null for what the editions have in the middle. */
  app.put("/books/:id/pages", async (c) => {
    const { reader, book, r } = mine(c);
    if (!r) throw conflict("not on the shelf");
    const { pages } = await readBody(c);
    const n = pages === null ? null : int(pages, "pages", 1);
    if (n !== null && n > PAGES_MAX) throw badRequest(`pages is at most ${PAGES_MAX}`);
    save(db, reader.id, book, { pages: n, updatedAt: r.updatedAt });
    return c.json({ ok: true });
  });

  /** The book is finished with this alone; rating, stamp and line come after, or never. */
  app.post("/books/:id/finish", (c) => {
    const { reader, book } = mine(c);
    return c.json(openedByFinishing(db, reader.id, book.id, finish(db, reader.id, book)));
  });

  app.patch("/books/:id/reading", async (c) => {
    const { reader, book, r } = mine(c);
    if (!r || (r.status !== "finished" && r.status !== "given_up")) throw conflict("not closed yet");
    const b = await readBody(c);
    const change: Parameters<typeof save>[3] = {};
    if (b.rating !== undefined) {
      change.rating = b.rating === null ? null : int(b.rating, "rating", 1);
      if (change.rating !== null && change.rating > 10) throw badRequest("rating is at most 10");
    }
    const set = b.stamps === undefined ? null : readStamps(b.stamps, r.stamps);
    if (set) change.stamps = set.stamps;
    if (b.guess !== undefined) change.guess = b.guess === null ? null : oneOf(b.guess, "guess", GUESSES);
    if (b.line !== undefined) change.line = optStr(b, "line", LINE_MAX);
    if (b.lineSpoils !== undefined) change.lineSpoils = b.lineSpoils === true;
    if (b.longer !== undefined) change.longer = optStr(b, "longer", LONGER_MAX);
    if (b.longerSpoils !== undefined) change.longerSpoils = b.longerSpoils === true;
    // Read, and nobody knows when: no day, and no news.
    if (b.endedOn === null) Object.assign(change, { endedOn: null, endedAt: null });
    else if (b.endedOn !== undefined) {
      const day = str(b, "endedOn", 10);
      if (!/^\d{4}-\d{2}-\d{2}$/.test(day) || Number.isNaN(Date.parse(day)) || day > today()) throw badRequest("endedOn must be a day that has been");
      const about = b.endedAbout == null ? null : oneOf(b.endedAbout, "endedAbout", ["month", "year"] as const);
      if (about && !day.endsWith(about === "year" ? "-01-01" : "-01")) throw badRequest("about is the first day of it");
      change.endedOn = day;
      change.endedAbout = about;
      // A book from long ago is filled in on the shelf, not news to the others.
      change.endedAt = day === today() && !about ? r.endedAt ?? Date.now() : Date.parse(`${day}T12:00:00Z`);
      const known = about === "year" ? 4 : about === "month" ? 7 : 10;
      if (r.startedOn && r.startedOn.slice(0, known) > day.slice(0, known)) change.startedOn = null;
    }
    db.transaction(() => { if (set) keepStamps(db, reader.id, set.made); save(db, reader.id, book, change); });
    return c.json({ ok: true });
  });

  /** Thinking a book through, before writing about it. Only for one who has closed it, and the facts only for one who has read it all. */
  const closed = (c: Context<AppEnv>) => { const m = mine(c); if (!m.r || (m.r.status !== "finished" && m.r.status !== "given_up")) throw conflict("not closed yet"); return { ...m, r: m.r }; };
  app.get("/books/:id/thinking", (c) => {
    const { reader, book, r } = closed(c);
    const own = db.select().from(thoughts).where(and(eq(thoughts.readerId, reader.id), eq(thoughts.bookId, book.id))).get();
    const answer: Thinking = {
      mine: own ? { seen: own.seen, felt: own.felt, because: own.because, example: own.example, text: own.text, spoils: own.spoils } : null,
      facts: hasFinished(r) ? factsFor(book.key) : [],
    };
    return c.json(answer);
  });
  app.put("/books/:id/thinking", async (c) => {
    const { reader, book } = closed(c);
    const b = await readBody(c);
    const seen = arr(b.seen, "seen", TROPES.length).map((x) => { const { trope, turned } = (x ?? {}) as Body; return { trope: oneOf(trope, "trope", TROPES), turned: turned === true }; });
    if (new Set(seen.map((x) => x.trope)).size !== seen.length) throw badRequest("each once");
    const said = (key: string, most: number) => optStr(b, key, most) ?? "";
    const row: Thoughts & { updatedAt: number } = { seen, felt: said("felt", THOUGHT_MAX), because: said("because", THOUGHT_MAX), example: said("example", THOUGHT_MAX), text: said("text", LONGER_MAX), spoils: b.spoils === true, updatedAt: Date.now() };
    db.insert(thoughts).values({ readerId: reader.id, bookId: book.id, ...row }).onConflictDoUpdate({ target: [thoughts.readerId, thoughts.bookId], set: row }).run();
    return c.json({ ok: true });
  });
  app.delete("/books/:id/thinking", (c) => { const { reader, book } = mine(c); db.delete(thoughts).where(and(eq(thoughts.readerId, reader.id), eq(thoughts.bookId, book.id))).run(); return c.json({ ok: true }); });

  app.get("/stamps", (c) => c.json(drawerFor(db, me(c).id)));
  /** Out of the drawer. The books that have it keep it. */
  app.delete("/stamps/:text", (c) => {
    db.delete(ownStamps).where(and(eq(ownStamps.readerId, me(c).id), eq(ownStamps.text, c.req.param("text")))).run();
    return c.json({ ok: true });
  });

  /** The review from Goodreads, thrown away. It isn't written here, so it isn't changed here either: a shared one is `longer`. */
  app.delete("/books/:id/note", (c) => { const { reader, book, r } = mine(c); if (r) save(db, reader.id, book, { note: null, updatedAt: r.updatedAt }); return c.json({ ok: true }); });

  app.get("/books/:id/ending", (c) => {
    const { reader, book, r } = mine(c);
    if (r?.status !== "finished") throw conflict("not finished");
    const rows = db.select().from(progress).where(and(eq(progress.readerId, reader.id), eq(progress.bookId, book.id), eq(progress.nth, r.nth))).orderBy(asc(progress.day)).all();
    const to = r.endedOn ?? today();
    const from = r.startedOn ?? rows[0]?.day ?? null;
    const own = db.select().from(slips).where(and(eq(slips.readerId, reader.id), eq(slips.bookId, book.id), eq(slips.folded, true))).orderBy(asc(slips.pos)).all();
    const shelf = db.select({ title: books.title }).from(readings).innerJoin(books, eq(books.id, readings.bookId))
      .where(and(eq(readings.readerId, reader.id), eq(readings.status, "finished"), ne(readings.bookId, book.id))).orderBy(desc(readings.endedAt)).limit(5).all();
    const body: Ending = {
      from, to, ...(from ? days(rows, from, to) : { unit: "day" as const, counts: [] }),
      // What they hid from themselves was opened the first time.
      hidden: r.nth > 1 ? [] : own.filter((s) => maySeeSlip(s, reader.id, reached(r))).map((s) => ({ pos: s.pos, text: s.text })),
      opened: openedByFinishing(db, reader.id, book.id, r), shelf: shelf.map((s) => s.title), year: r.endedOn ? yearOf(db, reader.id, to) : null, next: nextPart(db, reader.id, book.id),
    };
    return c.json(body);
  });

  app.get("/shelf", (c) => {
    const rows = db.select().from(readings).where(eq(readings.readerId, me(c).id)).orderBy(desc(readings.endedOn), desc(readings.updatedAt)).all();
    const by = briefs(db, rows.map((r) => r.bookId));
    const whole = new Map(rows.length ? db.select().from(books).where(inArray(books.id, rows.map((r) => r.bookId))).all().map((b) => [b.id, b]) : []);
    return c.json(rows.map((r): ShelfBook => ({ onPage: onPage(r, whole.get(r.bookId)!), book: by.get(r.bookId)!, status: r.status, pos: r.pos, rating: r.rating, line: r.line, endedOn: r.endedOn })));
  });

  return app;
}
