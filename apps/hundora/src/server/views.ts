/** Rows turned into what the client gets. */
import { and, desc, eq, gte, inArray, lte } from "drizzle-orm";
import type { Config } from "./config";
import type { Db } from "./db";
import { attendance, books, covers, meetings, picks, pickWays, readings } from "./db/schema";
import { clubGoal, shelvesShown, thisYear } from "./goals";
import { bestLine } from "./hearts";
import { picksFrom, queueOf, type ClubRow } from "./clubs";
import { addMonths } from "./turns";
import { peopleById, today, toPerson, type Reader } from "./viewer";
import type { BookBrief, Club, Meeting, Pick } from "../shared/api";

export type BookRow = typeof books.$inferSelect;

export function briefs(db: Db, ids: Iterable<number>): Map<number, BookBrief> {
  const list = [...new Set(ids)];
  if (!list.length) return new Map();
  const pictures = new Map(db.select({ id: covers.bookId, setAt: covers.setAt }).from(covers).where(inArray(covers.bookId, list)).all().map((c) => [c.id, c.setAt]));
  return new Map(db.select().from(books).where(inArray(books.id, list)).all().map((b) => [b.id, {
    id: b.id, title: b.title, author: b.author, year: b.year, chapters: b.chapters, cover: pictures.get(b.id) ?? null,
  }]));
}

/** The book for this month; until it is chosen the last one stays, and a new club shows its first one early. */
export function currentPick(db: Db, clubId: number): Pick | null {
  const month = today().slice(0, 7);
  const p = db.select().from(picks).where(and(eq(picks.clubId, clubId), lte(picks.month, month))).orderBy(desc(picks.month)).get()
    ?? [...picksFrom(db, clubId, month).values()].sort((a, b) => a.month.localeCompare(b.month))[0];
  if (!p) return null;
  const shared = db.select({ placard: books.placard }).from(books).where(eq(books.id, p.bookId)).get()?.placard ?? null;
  const liked = p.placard ?? shared ? null : bestLine(db, p.bookId);
  return {
    month: p.month, by: p.readerId === null ? null : peopleById(db, [p.readerId]).get(p.readerId) ?? null,
    book: briefs(db, [p.bookId]).get(p.bookId)!, own: p.placard, placard: p.placard ?? shared ?? liked?.line ?? null,
    lineBy: liked && (peopleById(db, [liked.writerId]).get(liked.writerId) ?? null), why: p.why,
  };
}

export function nextMeeting(db: Db, clubId: number): Meeting | null {
  const m = db.select().from(meetings).where(and(eq(meetings.clubId, clubId), gte(meetings.date, today()))).orderBy(meetings.date).get();
  if (!m) return null;
  const ids = db.select().from(attendance).where(eq(attendance.meetingId, m.id)).all().map((a) => a.readerId);
  return { id: m.id, date: m.date, place: m.place, readTo: m.readTo, coming: [...peopleById(db, ids).values()] };
}

export function clubView(db: Db, config: Config, club: ClubRow, viewer: Reader, admin: boolean): Club {
  const { turnMonth, members } = queueOf(db, club);
  const chosen = picksFrom(db, club.id, turnMonth);
  const turnBooks = briefs(db, [...chosen.values()].map((p) => p.bookId));
  const pick = currentPick(db, club.id);
  const where = pick
    ? new Map(db.select().from(readings).where(and(eq(readings.bookId, pick.book.id), inArray(readings.readerId, members.map((m) => m.id)))).all().map((r) => [r.readerId, r]))
    : new Map<number, typeof readings.$inferSelect>();
  const full = pick?.book.chapters ?? 100;
  return {
    id: club.id, name: club.name, inviteUrl: `${config.publicUrl}/in/${club.inviteCode}`,
    host: admin || members.some((m) => m.id === viewer.id && m.host),
    members: members.map(toPerson),
    pick,
    progress: pick ? members.map((m) => {
      const r = where.get(m.id);
      const done = r?.status === "finished";
      return { person: toPerson(m), pos: done ? full : r && r.status !== "want" ? r.pos : 0, done };
    }).sort((a, b) => b.pos - a.pos) : [],
    meeting: nextMeeting(db, club.id),
    turns: members.map((m, i) => {
      const month = addMonths(turnMonth, i);
      const p = chosen.get(month);
      return { person: toPerson(m), month, book: p ? turnBooks.get(p.bookId) ?? null : null };
    }),
    got: pick ? db.select({ id: pickWays.readerId }).from(pickWays).innerJoin(picks, eq(picks.id, pickWays.pickId)).where(and(eq(picks.clubId, club.id), eq(picks.month, pick.month))).all().length : 0,
    goal: clubGoal(db, club.id, thisYear()), shelves: shelvesShown(db, club.id, thisYear()),
  };
}
