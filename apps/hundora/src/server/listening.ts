/**
 * Audiobookshelf: a reader's own server tells what they listen to and how far they have come, and the bookmark follows.
 * Every app that plays from such a server (AudioBooth, Plappa, its own) reports there, so none of them is known here.
 * Only read from, never written to. How far in the book that is: place.ts.
 */
import { and, eq } from "drizzle-orm";
import { createCipher, createOutside, localNow, OutsideError, type Outside } from "@homelab/server-kit";
import type { Config } from "./config";
import type { Db } from "./db";
import { books, heard, listened, listening } from "./db/schema";
import { languageOf, type FileBook } from "./goodreads";
import { sortOut } from "./import";
import { guessChapters, guessSkip, placeIn, tracksDone, type Track } from "./place";
import { finish, fullPos, moveTo, readingOf, save } from "./reading";
import { briefs } from "./views";
import { bookKey, mainTitle } from "../shared/bookkey";
import type { HeardBook, Listening } from "../shared/api";

type Connection = typeof listening.$inferSelect;
type Row = typeof heard.$inferSelect;
type Switches = Pick<Connection, "moves" | "shelves" | "asks">;

interface AbsProgress { libraryItemId?: string | null; mediaItemType?: string; episodeId?: string | null; duration?: number; progress?: number; currentTime?: number; ebookProgress?: number | null; isFinished?: boolean; hideFromContinueListening?: boolean; lastUpdate?: number; startedAt?: number; finishedAt?: number | null }
interface AbsSession { id?: string; libraryItemId?: string | null; mediaType?: string; timeListening?: number; startedAt?: number; updatedAt?: number }
interface AbsItem { id?: string; mediaType?: string; media?: { duration?: number; chapters?: { title?: string; end?: number }[]; metadata?: { title?: string | null; authorName?: string | null; authors?: { name?: string }[]; publishedYear?: string | null; isbn?: string | null } } }

/** What went wrong, as the reader is told: the address, the key, no answer, or a server on the inside of this one's network. */
export class ListeningError extends Error { constructor(readonly why: "address" | "key" | "away" | "inside") { super(why); } }

const DAY = 86_400_000;
/** One that was put down long ago isn't on the night table, until somebody listens to it again. */
const STALE = 60 * DAY;
const dayOf = (ms: number | null | undefined) => (ms ? localNow(new Date(ms), "Europe/Stockholm").date : null);

/** "https://books.example.com/audiobookshelf/" as it was pasted, to what the questions are put after. */
export function serverAddress(text: string, trusted: string[]): string {
  let url: URL;
  try { url = new URL(/^[a-z]+:\/\//i.test(text.trim()) ? text.trim() : `https://${text.trim()}`); } catch { throw new ListeningError("address"); }
  if (!/^https?:$/.test(url.protocol) || url.username || url.password) throw new ListeningError("address");
  // The key goes with every question, so not in the clear, unless whoever runs this server has said so.
  if (url.protocol !== "https:" && !trusted.some((t) => new URL(t).origin === url.origin)) throw new ListeningError("address");
  return url.origin + url.pathname.replace(/\/+$/, "");
}

export function createListening(db: Db, config: Pick<Config, "sessionSecret" | "audiobookshelf">, outside: Outside = createOutside({ trusted: config.audiobookshelf })) {
  const cipher = createCipher(config.sessionSecret);
  const running = new Map<number, Promise<void>>();

  async function ask<T>(url: string, key: string, path: string, body?: unknown): Promise<T> {
    let r: Awaited<ReturnType<Outside>>;
    try {
      // Never sent on: the key would go with it.
      r = await outside(url + path, { method: body ? "POST" : "GET", maxBytes: 30_000_000, timeoutMs: 20_000, headers: { authorization: `Bearer ${key}`, accept: "application/json", "user-agent": "hundora", ...(body ? { "content-type": "application/json" } : {}) }, ...(body ? { body: JSON.stringify(body) } : {}) });
    } catch (e) { throw new ListeningError(e instanceof OutsideError && e.why === "inside" ? "inside" : "away"); }
    if (r.status === 401 || r.status === 403) throw new ListeningError("key");
    if (r.status >= 500) throw new ListeningError("away");
    if (r.status !== 200) throw new ListeningError("address");
    try { return JSON.parse(r.data.toString("utf8")) as T; } catch { throw new ListeningError("address"); }
  }
  const progressOf = async (url: string, key: string) => {
    const { mediaProgress } = await ask<{ mediaProgress?: AbsProgress[] }>(url, key, "/api/me");
    if (!Array.isArray(mediaProgress)) throw new ListeningError("address");
    return mediaProgress.filter((p): p is AbsProgress & { libraryItemId: string } => typeof p.libraryItemId === "string" && /^[\w-]{1,80}$/.test(p.libraryItemId) && !p.episodeId && p.mediaItemType !== "podcastEpisode");
  };
  const nameOf = (item: AbsItem) => {
    const m = item.media?.metadata;
    const title = mainTitle(m?.title ?? "").slice(0, 200);
    const author = (m?.authors?.[0]?.name ?? m?.authorName?.split(",")[0] ?? "").trim().slice(0, 120);
    const year = Number(m?.publishedYear);
    return title && author ? { title, author, key: bookKey(title, author), year: Number.isSafeInteger(year) && year > 0 && year < 2200 ? year : null, isbns: [(m?.isbn ?? "").replace(/[\s-]/g, "")].filter((i) => /^(\d{9}[\dX]|\d{13})$/.test(i)) } : null;
  };

  const connectionOf = (readerId: number) => db.select().from(listening).where(eq(listening.readerId, readerId)).get();
  const rowsOf = (readerId: number) => db.select().from(heard).where(eq(heard.readerId, readerId)).all();
  const bookAt = (id: number) => db.select().from(books).where(eq(books.id, id)).get()!;
  const skipOf = (row: Row, chapters: number | null) => row.skip ?? guessSkip(row.tracks, chapters);

  /** Moves the bookmark to where the listening has come. Only forward, unless the reader has just said how the tracks are to be counted. */
  function follow(row: Row, on: Switches, again = false) {
    if (!on.moves || !row.follow) return;
    const book = bookAt(row.bookId);
    const r = readingOf(db, row.readerId, book.id);
    const fresh = !r || r.status === "want";
    if (fresh ? !on.shelves : r.status !== "reading") return;
    const { pos } = placeIn(row, book.chapters, skipOf(row, book.chapters));
    if (fresh || pos > r.pos || (again && pos !== r.pos)) moveTo(db, row.readerId, book, pos);
    if (fresh) save(db, row.readerId, book, { startedOn: dayOf(row.startedAt) });
    // Otherwise it waits at the end, with the question what they thought.
    if (row.finished && !on.asks) { finish(db, row.readerId, book); }
  }

  /** Asked for once after a start, and then when something has been listened to. */
  const timed = new Set<number>();
  /** How long each time was, for the day's goal. The newest first, ten at a time, until one that is known as it is. */
  async function clock(c: Connection, key: string) {
    const rows: (typeof listened.$inferInsert)[] = [];
    let known = false;
    for (let page = 0; page < 100 && !known; page++) {
      const { sessions } = await ask<{ sessions?: AbsSession[] }>(c.url, key, `/api/me/listening-sessions?itemsPerPage=10&page=${page}`);
      if (!Array.isArray(sessions)) return;
      const books = new Map(rowsOf(c.readerId).map((r) => [r.itemId, r.bookId]));
      for (const s of sessions) {
        const [start, end, seconds] = [s.startedAt, s.updatedAt, Math.floor(Number(s.timeListening))];
        if (typeof s.id !== "string" || s.id.length > 80 || s.mediaType !== "book" || !start || !end || !(seconds > 0 && seconds < 86_400)) continue;
        const old = db.select().from(listened).where(and(eq(listened.readerId, c.readerId), eq(listened.sessionId, s.id))).get();
        if (old?.updatedAt === end) { known = true; break; }
        rows.push({ readerId: c.readerId, sessionId: s.id, bookId: books.get(s.libraryItemId ?? "") ?? null, day: dayOf(start)!, startedAt: start, updatedAt: end, seconds });
      }
      if (sessions.length < 10) break;
    }
    // All of it or nothing, or what is older than a broken-off question would never be asked for.
    if (connectionOf(c.readerId)?.keyEnc !== c.keyEnc) return;
    db.transaction((tx) => { for (const row of rows) tx.insert(listened).values(row).onConflictDoUpdate({ target: [listened.readerId, listened.sessionId], set: row }).run(); });
  }

  async function look(c: Connection) {
    const key = cipher.decrypt(c.keyEnc);
    let news = !timed.has(c.readerId);
    const known = new Map(rowsOf(c.readerId).map((r) => [r.itemId, r]));
    for (const p of await progressOf(c.url, key)) {
      const at = p.lastUpdate ?? 0;
      const old = known.get(p.libraryItemId);
      const part = p.progress || p.ebookProgress || 0;
      if (old?.at === at || (!part && !p.currentTime && !p.isFinished)) continue;
      // What was over before Hundöra was told is history: the reader may bring it along by itself.
      if (!old && (p.isFinished ? (p.finishedAt ?? at) <= c.createdAt : p.hideFromContinueListening || at < Date.now() - STALE)) continue;
      news = true;
      let base: Pick<Row, "bookId" | "tracks">;
      if (old) base = old; else {
        const item = await ask<AbsItem>(c.url, key, `/api/items/${p.libraryItemId}?expanded=1`).catch((e: unknown) => { if (e instanceof ListeningError && (e.why === "address" || e.why === "key")) return null; throw e; });
        const name = item && nameOf(item);
        if (!name) continue;
        const there = db.select({ id: books.id }).from(books).where(eq(books.key, name.key)).get()?.id;
        const bookId = there ?? db.insert(books).values({ key: name.key, title: name.title, author: name.author, year: name.year, language: languageOf(name.isbns), source: "audiobookshelf", addedBy: c.readerId, createdAt: Date.now() }).returning().get().id;
        const tracks: Track[] = (item.media?.chapters ?? []).slice(0, 1000).flatMap((t) => (typeof t.end === "number" ? [{ title: String(t.title ?? "").slice(0, 100), end: t.end }] : []));
        base = { bookId, tracks };
      }
      // Somebody may have disconnected while the server was thinking.
      if (connectionOf(c.readerId)?.keyEnc !== c.keyEnc) return;
      const values = { ...base, time: p.currentTime ?? 0, progress: part, finished: p.isFinished === true, startedAt: p.startedAt ?? null, at };
      const row = db.insert(heard).values({ readerId: c.readerId, itemId: p.libraryItemId, ...values }).onConflictDoUpdate({ target: [heard.readerId, heard.itemId], set: values }).returning().get();
      follow(row, connectionOf(c.readerId)!);
    }
    // A server that is too old to tell how long is no worse for the bookmark.
    if (news) await clock(c, key).then(() => { timed.add(c.readerId); }, (e: unknown) => { if (!(e instanceof ListeningError) || e.why === "key") throw e; });
  }

  /** Asks the reader's server. What went wrong is kept with the connection; a key that is refused isn't tried again. */
  function sync(readerId: number): Promise<void> {
    const now = running.get(readerId);
    if (now) return now;
    const c = connectionOf(readerId);
    if (!c || c.error === "key") return Promise.resolve();
    const done = (error: Connection["error"]) => { db.update(listening).set({ checkedAt: Date.now(), error }).where(and(eq(listening.readerId, readerId), eq(listening.keyEnc, c.keyEnc))).run(); };
    const job = look(c).then(() => done(null), (e: unknown) => {
      if (!(e instanceof ListeningError)) console.warn(`listening: ${(e as Error).message}`);
      // A secret that can't be read any longer is as good as no key.
      done(e instanceof ListeningError ? e.why === "key" ? "key" : "away" : /cipher|decrypt|authenticate/i.test((e as Error).message) ? "key" : "away");
    }).finally(() => { running.delete(readerId); });
    running.set(readerId, job);
    return job;
  }

  async function connect(readerId: number, address: string, key: string) {
    const url = serverAddress(address, config.audiobookshelf);
    await progressOf(url, key);
    const old = connectionOf(readerId);
    // A new key for the same server goes on where the old one was.
    if (old && old.url !== url) disconnect(readerId);
    const row = { url, keyEnc: cipher.encrypt(key), checkedAt: null, error: null };
    db.insert(listening).values({ readerId, ...row, createdAt: Date.now() }).onConflictDoUpdate({ target: listening.readerId, set: row }).run();
    await sync(readerId);
  }
  function disconnect(readerId: number) {
    timed.delete(readerId);
    db.transaction((tx) => {
      tx.delete(heard).where(eq(heard.readerId, readerId)).run();
      tx.delete(listened).where(eq(listened.readerId, readerId)).run();
      tx.delete(listening).where(eq(listening.readerId, readerId)).run();
    });
  }
  function set(readerId: number, on: Partial<Switches>) {
    db.update(listening).set(on).where(eq(listening.readerId, readerId)).run();
    const c = connectionOf(readerId);
    // Turned on, it is so for what is known already.
    if (c && Object.values(on).includes(true)) for (const row of rowsOf(readerId)) follow(row, c);
  }
  /** How the tracks are counted in a book, and whether the bookmark goes with them. */
  function setBook(readerId: number, bookId: number, change: { skip?: number; follow?: boolean }): boolean {
    const row = latest(readerId, bookId);
    const c = connectionOf(readerId);
    if (!row || !c) return false;
    follow(db.update(heard).set(change).where(and(eq(heard.readerId, readerId), eq(heard.itemId, row.itemId))).returning().get(), c, true);
    return true;
  }
  /** Two editions of a book on the server: the one that was listened to last. */
  const latest = (readerId: number, bookId: number) => db.select().from(heard).where(and(eq(heard.readerId, readerId), eq(heard.bookId, bookId))).all().sort((a, b) => b.at - a.at)[0] as Row | undefined;

  /** For the reader's own eyes: a friend sees the book and the chapter, never that it was listened to, or when. */
  function heardBook(readerId: number, bookId: number): HeardBook | null {
    const c = connectionOf(readerId);
    const row = c?.moves ? latest(readerId, bookId) : undefined;
    const r = row && readingOf(db, readerId, bookId);
    if (!c || !row || r?.status !== "reading") return null;
    const book = bookAt(bookId);
    const skip = skipOf(row, book.chapters);
    const full = fullPos(book);
    return {
      book: briefs(db, [bookId]).get(bookId)!, pos: r.pos, at: row.at, follow: row.follow, skip, tracks: row.tracks.length, track: Math.min(row.tracks.length, tracksDone(row) + 1),
      exact: placeIn(row, book.chapters, skip).exact, suggested: book.chapters === null ? guessChapters(row.tracks) : null,
      over: c.asks && row.finished && r.pos >= full,
    };
  }
  const heardBooks = (readerId: number) => [...new Set(rowsOf(readerId).sort((a, b) => b.at - a.at).map((r) => r.bookId))].map((id) => heardBook(readerId, id)).filter((b) => b !== null);

  function state(readerId: number): Listening | null {
    const c = connectionOf(readerId);
    return c ? { url: c.url, moves: c.moves, shelves: c.shelves, asks: c.asks, checkedAt: c.checkedAt, error: c.error, books: heardBooks(readerId) } : null;
  }

  /** What was listened to the end before the connection, as books to put on the shelf like those from Goodreads. */
  async function finishedThere(readerId: number) {
    const c = connectionOf(readerId);
    if (!c) return null;
    const key = cipher.decrypt(c.keyEnc);
    const known = new Set(rowsOf(readerId).map((r) => r.itemId));
    const over = (await progressOf(c.url, key)).filter((p) => p.isFinished && !known.has(p.libraryItemId));
    const found: FileBook[] = [];
    for (let i = 0; i < over.length; i += 100) {
      const { libraryItems = [] } = await ask<{ libraryItems?: AbsItem[] }>(c.url, key, "/api/items/batch/get", { libraryItemIds: over.slice(i, i + 100).map((p) => p.libraryItemId) });
      for (const item of libraryItems) {
        const name = nameOf(item);
        const p = over.find((o) => o.libraryItemId === item.id);
        if (!name || !p || found.some((f) => f.key === name.key)) continue;
        found.push({ ...name, language: languageOf(name.isbns), status: "finished", rating: null, rounded: false, endedOn: dayOf(p.finishedAt), addedOn: null, times: 1, note: null });
      }
    }
    return sortOut(db, readerId, found);
  }

  /** Every ten minutes, one server after another, so that the club sees where people are without them opening the app. */
  async function syncAll() { for (const { id } of db.select({ id: listening.readerId }).from(listening).all()) await sync(id); }

  return {
    connect, disconnect, sync, syncAll, set, setBook, state, heardBook, heardBooks, finishedThere,
    connected: (readerId: number) => connectionOf(readerId) !== undefined,
    /** The reader put the bookmark further back than it was: what they say goes before what was listened to. */
    letGo: (readerId: number, bookId: number) => { db.update(heard).set({ follow: false }).where(and(eq(heard.readerId, readerId), eq(heard.bookId, bookId))).run(); },
  };
}
export type ListeningService = ReturnType<typeof createListening>;
