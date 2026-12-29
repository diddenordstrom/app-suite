/** The front page and the talk. Both go through hold.ts for every text that somebody wrote. */
import { Hono } from "hono";
import { and, desc, eq, gt, inArray, isNotNull, ne, or } from "drizzle-orm";
import type { Db } from "../db";
import { books, pastReadings, readers, readings, slips } from "../db/schema";
import { onPage } from "../reading";
import { clubsOf, nextToChoose } from "../clubs";
import { fourToday } from "../four";
import { heartsFor } from "../hearts";
import type { ListeningService } from "../listening";
import { maySeeLine, maySeeSlip, reached, saidStatus } from "../hold";
import { friendsOf, isInside, me, peopleById, today, voicesOf, type AppEnv, type Reader } from "../viewer";
import { longerOf, verdictOf } from "../verdicts";
import { briefs, currentPick, nextMeeting } from "../views";
import type { Average, Feed, FeedItem, Home } from "../../shared/api";

const SHOWN = 40;
type Row = typeof readings.$inferSelect;
const said = (r: Row) => r.endedAt !== null && saidStatus(r) !== null;

export function feedRoutes(db: Db, listening: ListeningService) {
  const app = new Hono<AppEnv>();

  /** The people a scope is about, the reader included. */
  const scopeOf = (reader: Reader, all: boolean, admin: boolean) => {
    const near = [reader.id, ...voicesOf(db, reader.id)];
    return all && isInside(db, reader, admin) ? db.select({ id: readers.id }).from(readers).all().map((r) => r.id) : near;
  };
  const placesOf = (readerId: number) => new Map(db.select().from(readings).where(eq(readings.readerId, readerId)).all().map((r) => [r.bookId, r]));
  const average = (rows: Row[]): Average => ({ rating: rows.reduce((a, r) => a + r.rating!, 0) / rows.length, count: rows.length });

  app.get("/feed", (c) => {
    const reader = me(c);
    const all = c.req.query("scope") === "all";
    const people = scopeOf(reader, all, c.get("admin"));
    const near = new Set(scopeOf(reader, false, false));
    const mine = placesOf(reader.id);

    const ends = db.select().from(readings).where(and(inArray(readings.readerId, people), isNotNull(readings.endedAt), or(eq(readings.status, "finished"), eq(readings.status, "given_up"), gt(readings.nth, 1))))
      .orderBy(desc(readings.endedAt)).limit(SHOWN).all();
    // The times before, with neither the rating nor the line: those are what the reader thinks now, and said once.
    const before = db.select({ readerId: pastReadings.readerId, bookId: pastReadings.bookId, nth: pastReadings.nth, endedAt: pastReadings.endedAt, now: readings }).from(pastReadings)
      .innerJoin(readings, and(eq(readings.readerId, pastReadings.readerId), eq(readings.bookId, pastReadings.bookId)))
      .where(and(inArray(pastReadings.readerId, people), isNotNull(pastReadings.endedAt), eq(pastReadings.status, "finished"))).orderBy(desc(pastReadings.endedAt)).limit(SHOWN).all()
      .filter((p) => p.now.status === "finished" || p.now.endedAt !== p.endedAt);
    // Slips stay among friends, so "everyone" only has what was said in the end.
    const written = all ? [] : db.select().from(slips).where(inArray(slips.readerId, people)).orderBy(desc(slips.createdAt)).limit(SHOWN).all();
    const by = briefs(db, [...ends, ...before, ...written].map((x) => x.bookId));
    const names = peopleById(db, [...ends, ...before, ...written].map((x) => x.readerId));
    const liked = heartsFor(db, ends, reader.id);
    const NONE = { hearts: 0, hearted: false };
    const items: FeedItem[] = [
      ...ends.map((r): FeedItem => {
        const at = reached(mine.get(r.bookId));
        const open = maySeeLine(r, reader.id, at);
        return { id: `end-${r.readerId}-${r.bookId}-${r.nth}`, by: names.get(r.readerId)!, book: by.get(r.bookId)!, at: r.endedAt!, what: saidStatus(r)!, again: r.status === "finished" && r.nth > 1, pos: null, folded: false, text: open ? r.line : null, held: !open && r.line !== null, longer: longerOf(r, reader.id, at), mine: at.pos, rating: r.rating, ...liked(r, open) };
      }),
      ...before.map((p): FeedItem => ({
        id: `end-${p.readerId}-${p.bookId}-${p.nth}`, by: names.get(p.readerId)!, book: by.get(p.bookId)!, at: p.endedAt!, what: "finished", again: p.nth > 1, pos: null, folded: false,
        text: null, held: false, longer: null, mine: reached(mine.get(p.bookId)).pos, rating: null, ...NONE,
      })),
      ...written.map((s): FeedItem => {
        const at = reached(mine.get(s.bookId));
        const open = maySeeSlip(s, reader.id, at);
        return { id: `slip-${s.id}`, by: names.get(s.readerId)!, book: by.get(s.bookId)!, at: s.createdAt, what: "slip", again: false, pos: s.pos, folded: s.folded, text: open ? s.text : null, held: !open, longer: null, mine: at.pos, rating: null, ...NONE };
      }),
    ].sort((a, b) => b.at - a.at).slice(0, SHOWN);

    // The latest book that friends have rated and somebody outside them too.
    let truths: Feed["truths"] = null;
    if (isInside(db, reader, c.get("admin"))) {
      const rated = db.select().from(readings).where(isNotNull(readings.rating)).orderBy(desc(readings.updatedAt)).all();
      const id = rated.find((r) => near.has(r.readerId) && rated.some((o) => o.bookId === r.bookId && !near.has(o.readerId)))?.bookId;
      if (id !== undefined) {
        const of = rated.filter((r) => r.bookId === id);
        truths = { book: briefs(db, [id]).get(id)!, friends: average(of.filter((r) => near.has(r.readerId))), all: average(of) };
      }
    }
    return c.json({ people: [...peopleById(db, people).values()].filter((p) => !p.gone).length, items, truths } satisfies Feed);
  });

  app.get("/home", (c) => {
    const reader = me(c);
    const near = scopeOf(reader, false, false);
    const everyone = scopeOf(reader, true, c.get("admin"));
    const mine = placesOf(reader.id);
    const month = today().slice(0, 7);

    const heads = clubsOf(db, reader.id).map((club) => {
      const pick = currentPick(db, club.id);
      const next = nextToChoose(db, club);
      return {
        club: { id: club.id, name: club.name }, pick, joined: !!pick && mine.has(pick.book.id) && mine.get(pick.book.id)!.status !== "want",
        next: next && { name: next.person.name, month: next.month, me: next.person.id === reader.id }, meeting: nextMeeting(db, club.id),
      };
    });

    const open = db.select().from(readings).where(and(inArray(readings.readerId, near), eq(readings.status, "reading"))).orderBy(desc(readings.updatedAt)).all();
    const count = (rows: Row[]) => { const n = new Map<number, number>(); for (const r of rows) n.set(r.bookId, (n.get(r.bookId) ?? 0) + 1); return n; };
    const night = [...count(open)].sort((a, b) => b[1] - a[1]).slice(0, 7);

    const since = Date.now() - 120 * 86_400_000;
    const recent = db.select().from(readings).where(and(inArray(readings.readerId, everyone), ne(readings.status, "want"))).all();
    const popular = [...count(recent.filter((r) => r.updatedAt > since && r.status !== "given_up"))].filter(([, n]) => n > 1).sort((a, b) => b[1] - a[1]).slice(0, 4);

    const lines = db.select().from(readings).where(and(inArray(readings.readerId, near.filter((id) => id !== reader.id)), isNotNull(readings.line))).orderBy(desc(readings.endedAt)).limit(12).all()
      .filter((r) => said(r) && maySeeLine(r, reader.id, reached(mine.get(r.bookId)))).slice(0, 3);
    const names = peopleById(db, lines.map((r) => r.readerId));
    const own = open.filter((r) => r.readerId === reader.id);
    const by = briefs(db, [...night.map(([id]) => id), ...popular.map(([id]) => id), ...lines.map((r) => r.bookId), ...own.map((r) => r.bookId)]);
    const liked = heartsFor(db, lines, reader.id);
    const body: Home = {
      picks: heads.sort((a, b) => Number(b.pick?.month === month) - Number(a.pick?.month === month)),
      night: night.map(([id, n]) => ({ book: by.get(id)!, readers: n })),
      nightPeople: new Set(open.map((r) => r.readerId)).size,
      mine: own.map((r) => ({ book: by.get(r.bookId)!, pos: r.pos, onPage: onPage(r, db.select().from(books).where(eq(books.id, r.bookId)).get()!) })),
      popular: popular.map(([id, n]) => {
        const rated = recent.filter((r) => r.bookId === id && r.rating !== null);
        return { book: by.get(id)!, rating: rated.length ? average(rated).rating : null, readers: n };
      }),
      heard: listening.heardBooks(reader.id).slice(0, 3),
      four: fourToday(db, friendsOf(db, reader.id)),
      verdicts: lines.map((r) => ({ ...verdictOf(r, reader.id, reached(mine.get(r.bookId)), names.get(r.readerId)!, true, liked), book: by.get(r.bookId)! })),
    };
    return c.json(body);
  });

  return app;
}
