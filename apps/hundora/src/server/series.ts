/** Series: found in a catalogue or put together by a reader, and how far somebody has come in one. */
import { and, asc, eq, inArray, isNull } from "drizzle-orm";
import { findAbout } from "./about";
import type { Catalogue, FoundSeries } from "./catalogue";
import type { Db } from "./db";
import { books, covers, readings, series, seriesParts } from "./db/schema";
import { blurbOpen, hasFinished } from "./hold";
import { peopleById } from "./viewer";
import { briefs, type BookRow } from "./views";
import { bookKey } from "../shared/bookkey";
import type { Ending, InSeries, Person, SeriesPage } from "../shared/api";

const whole = (num: number) => num >= 1 && Number.isInteger(num);
/** How many parts it has: the highest number, also when one before it is missing here. */
const totalOf = (parts: { num: number }[]) => Math.max(0, ...parts.filter((p) => whole(p.num)).map((p) => p.num));
const partsOf = (db: Db, seriesId: number) => db.select().from(seriesParts).where(eq(seriesParts.seriesId, seriesId)).orderBy(asc(seriesParts.num)).all();

export function inSeries(db: Db, bookId: number): InSeries | null {
  const r = db.select().from(seriesParts).innerJoin(series, eq(series.id, seriesParts.seriesId)).where(eq(seriesParts.bookId, bookId)).get();
  return r ? { id: r.series.id, name: r.series.name, num: r.series_parts.num, total: totalOf(partsOf(db, r.series.id)) } : null;
}

/** Whether the back of a book gives nothing away to this reader: it is in no series, or they have read it or all before it. */
export function backOpen(db: Db, readerId: number, bookId: number): boolean {
  const here = inSeries(db, bookId);
  if (!here) return true;
  const parts = partsOf(db, here.id);
  const done = new Set(db.select().from(readings).where(and(eq(readings.readerId, readerId), inArray(readings.bookId, parts.map((p) => p.bookId)))).all().filter(hasFinished).map((r) => r.bookId));
  return done.has(bookId) || blurbOpen(here.num, parts.map((p) => ({ num: p.num, finished: done.has(p.bookId) })));
}

/** The next whole part, to put on the pile. Not one that is being read, has been read, or was put down. */
export function nextPart(db: Db, readerId: number, bookId: number): Ending["next"] {
  const now = inSeries(db, bookId);
  if (!now) return null;
  const next = partsOf(db, now.id).find((p) => whole(p.num) && p.num > now.num);
  if (!next) return null;
  const r = db.select().from(readings).where(and(eq(readings.readerId, readerId), eq(readings.bookId, next.bookId))).get();
  if (r && r.status !== "want") return null;
  return { ...now, num: next.num, book: briefs(db, [next.bookId]).get(next.bookId)!, wanted: r?.status === "want" };
}

export function seriesPage(db: Db, s: typeof series.$inferSelect, readerId: number, friends: Set<number>, mayEdit: boolean): SeriesPage {
  const parts = partsOf(db, s.id);
  const ids = parts.map((p) => p.bookId);
  const by = briefs(db, ids);
  const numOf = new Map(parts.map((p) => [p.bookId, p.num]));
  const blurbs = new Map(ids.length ? db.select({ id: books.id, blurb: books.blurb }).from(books).where(inArray(books.id, ids)).all().map((b) => [b.id, b.blurb]) : []);
  const rows = ids.length ? db.select().from(readings).where(and(inArray(readings.bookId, ids), inArray(readings.readerId, [readerId, ...friends]))).all() : [];
  const mine = new Map(rows.filter((r) => r.readerId === readerId).map((r) => [r.bookId, r]));

  // Where a friend is: the part they are reading, else the last one they have finished. One that was put down says nothing.
  const people = peopleById(db, friends);
  const here = new Map<number, Person[]>();
  for (const id of friends) {
    const theirs = rows.filter((r) => r.readerId === id);
    const at = theirs.filter((r) => r.status === "reading").sort((a, b) => b.updatedAt - a.updatedAt)[0]
      ?? theirs.filter((r) => r.status === "finished").sort((a, b) => numOf.get(b.bookId)! - numOf.get(a.bookId)!)[0];
    if (at) here.set(at.bookId, [...(here.get(at.bookId) ?? []), people.get(id)!]);
  }

  const read = parts.map((p) => ({ num: p.num, finished: !!mine.get(p.bookId) && hasFinished(mine.get(p.bookId)!) }));
  const total = totalOf(parts);
  const done = read.filter((p) => whole(p.num) && p.finished).length;
  return {
    id: s.id, name: s.name, total, read: done, complete: total > 0 && done === total, mayEdit,
    parts: parts.map((p) => {
      const r = mine.get(p.bookId);
      const blurb = blurbs.get(p.bookId) || null;
      const open = blurbOpen(p.num, read);
      return { num: p.num, book: by.get(p.bookId)!, status: r?.status ?? null, pos: r?.pos ?? 0, blurb: open ? blurb : null, blurbFolded: !open && blurb !== null, here: here.get(p.bookId) ?? [] };
    }),
  };
}

/** So late that it isn't looked for again. */
const NEVER = 8.64e15;

/** The parts as a reader says they are. A book that was in another series moves; a series without parts goes away. */
export function putParts(db: Db, seriesId: number, name: string, parts: { bookId: number; num: number }[]) {
  db.transaction((tx) => {
    // One that a reader takes out isn't put back by a catalogue.
    const out = partsOf(db, seriesId).map((p) => p.bookId).filter((id) => !parts.some((p) => p.bookId === id));
    if (out.length) tx.update(books).set({ seriesAt: NEVER }).where(inArray(books.id, out)).run();
    tx.update(series).set({ name }).where(eq(series.id, seriesId)).run();
    tx.delete(seriesParts).where(eq(seriesParts.seriesId, seriesId)).run();
    for (const p of parts) tx.insert(seriesParts).values({ ...p, seriesId }).onConflictDoUpdate({ target: seriesParts.bookId, set: { seriesId, num: p.num } }).run();
    const left = tx.select({ id: series.id }).from(series).leftJoin(seriesParts, eq(seriesParts.seriesId, series.id)).where(isNull(seriesParts.bookId)).all().map((s) => s.id);
    if (left.length) tx.delete(series).where(inArray(series.id, left)).run();
  });
}

const looking = new WeakMap<Db, Map<number, Promise<number | null>>>();
/** Looks a book's series up and puts it here, all its parts included. One question at a time for the same book. */
export function findSeries(db: Db, catalogue: Catalogue, bookId: number): Promise<number | null> {
  const now = looking.get(db) ?? new Map<number, Promise<number | null>>();
  looking.set(db, now);
  const asked = now.get(bookId) ?? look(db, catalogue, bookId).finally(() => now.delete(bookId));
  now.set(bookId, asked);
  return asked;
}

const wholeOf = (s: FoundSeries) => s.parts.filter((p) => whole(p.num)).length;
/** The series as it is in English, with Swedish titles: by the original title, or the same one when there is no other. */
async function ofTranslation(db: Db, catalogue: Catalogue, book: BookRow) {
  if (book.language !== "swe") return null;
  await findAbout(db, catalogue, book);
  const original = db.select({ original: books.original }).from(books).where(eq(books.id, book.id)).get()?.original;
  return catalogue.seriesOfTranslation({ title: book.title, author: book.author, original: original ?? book.title }).catch((e: unknown) => { console.warn(`series: ${(e as Error).message}`); return null; });
}

const WEEK = 7 * 86_400_000;
/** The series of a book that somebody opens, looked for when that wasn't done lately. */
export async function openSeries(db: Db, catalogue: Catalogue, book: BookRow): Promise<typeof series.$inferSelect | null> {
  const known = inSeries(db, book.id)?.id;
  const ask = known === undefined && (book.seriesAt === null || book.seriesAt < Date.now() - WEEK);
  const id = known ?? (ask ? await findSeries(db, catalogue, book.id).catch((e: unknown) => { console.warn(`series: ${(e as Error).message}`); return null; }) : null);
  return id === null ? null : db.select().from(series).where(eq(series.id, id)).get() ?? null;
}

async function look(db: Db, catalogue: Catalogue, bookId: number): Promise<number | null> {
  const old = inSeries(db, bookId);
  if (old) return old.id;
  const book = db.select().from(books).where(eq(books.id, bookId)).get();
  const [here, abroad] = book ? await Promise.all([catalogue.seriesOf(book), ofTranslation(db, catalogue, book)]) : [null, null];
  // Of "Dune" the Swedish names two books and the English six.
  const found = abroad && (!here || wholeOf(abroad) > wholeOf(here)) ? abroad : here;
  // Not before the answer: a server that stops in between asks again.
  db.update(books).set({ seriesAt: Date.now() }).where(eq(books.id, bookId)).run();
  if (!book || !found) return null;
  const key = bookKey(book.title, book.author);
  const own = found.parts.find((p) => bookKey(p.title, p.author) === key || (book.work !== null && p.work === book.work));
  if (!own) return null;
  const made: { id: number; coverId: number | null }[] = [];
  const id = db.transaction((tx) => {
    const meanwhile = inSeries(db, bookId);
    if (meanwhile) return meanwhile.id;
    const parts = found.parts.map((p) => {
      const there = p === own ? bookId : tx.select({ id: books.id }).from(books).where(eq(books.key, bookKey(p.title, p.author))).get()?.id;
      if (there !== undefined) return { bookId: there, num: p.num };
      const { id: added } = tx.insert(books).values({
        key: bookKey(p.title, p.author), title: p.title, author: p.author, year: p.year, language: p.language ?? book.language, source: found.source, work: p.work, createdAt: Date.now(),
      }).returning().get();
      made.push({ id: added, coverId: p.coverId });
      return { bookId: added, num: p.num };
    });
    // Somebody has already put this series together, perhaps better: the book only takes its place in it.
    const known = tx.select().from(seriesParts).where(inArray(seriesParts.bookId, parts.map((p) => p.bookId))).get();
    const seriesId = known?.seriesId ?? tx.insert(series).values({ name: found.name, createdAt: Date.now() }).returning().get().id;
    for (const p of known ? parts.filter((x) => x.bookId === bookId) : parts) tx.insert(seriesParts).values({ ...p, seriesId }).onConflictDoNothing().run();
    return seriesId;
  });
  void dress(db, catalogue, id, made);
  return id;
}

/** Covers and backs for the parts, one after another so as not to be a burden, while the reader reads on. */
async function dress(db: Db, catalogue: Catalogue, seriesId: number, made: { id: number; coverId: number | null }[]) {
  try {
    for (const m of made) {
      const p = m.coverId === null ? null : await catalogue.cover(m.coverId, "L");
      if (p) db.insert(covers).values({ bookId: m.id, ...p, setAt: Date.now() }).onConflictDoNothing().run();
    }
    for (const { bookId } of partsOf(db, seriesId)) await blurbFor(db, catalogue, bookId);
  } catch (e) { console.warn(`series: ${(e as Error).message}`); }
}
async function blurbFor(db: Db, catalogue: Catalogue, bookId: number) {
  const b = db.select().from(books).where(eq(books.id, bookId)).get();
  if (b?.work && b.blurb === null) db.update(books).set({ blurb: await catalogue.blurbOf(b.work) }).where(eq(books.id, bookId)).run();
}

const tried = new WeakMap<Db, Set<number>>();
/** Wikidata, Goodreads' file and Audiobookshelf have little more than the title. The rest is looked up when somebody opens the book. */
export function fillIn(db: Db, catalogue: Catalogue, book: BookRow) {
  const seen = tried.get(db) ?? new Set<number>();
  tried.set(db, seen);
  if ((book.source !== "wikidata" && book.source !== "goodreads" && book.source !== "audiobookshelf") || seen.has(book.id)) return;
  seen.add(book.id);
  void (async () => {
    const hit = (await catalogue.search(`${book.title} ${book.author}`)).found.find((f) => bookKey(f.title, f.author) === book.key);
    if (!hit) return;
    db.update(books).set({ source: hit.source, work: hit.work, year: hit.year ?? book.year, language: book.language ?? hit.language }).where(eq(books.id, book.id)).run();
    const p = db.select({ id: covers.bookId }).from(covers).where(eq(covers.bookId, book.id)).get() ? null : await catalogue.coverFor(hit);
    if (p) db.insert(covers).values({ bookId: book.id, ...p, setAt: Date.now() }).onConflictDoNothing().run();
    await blurbFor(db, catalogue, book.id);
    if (book.source !== "wikidata") await findSeries(db, catalogue, book.id);
  })().catch((e: unknown) => console.warn(`series: ${(e as Error).message}`));
}
