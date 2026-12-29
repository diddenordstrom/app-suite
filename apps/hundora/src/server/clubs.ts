/** Clubs as the routes use them: members, the queue to choose, and what happens when somebody goes. */
import { and, asc, eq, gt, gte, inArray } from "drizzle-orm";
import type { Db } from "./db";
import { attendance, clubs, goalClubs, lists, meetings, memberships, picks, pickWays, readers } from "./db/schema";
import { randomToken } from "./http";
import { leaveLoans } from "./loans";
import { addMonths, settle } from "./turns";
import { today, type Reader } from "./viewer";

export type ClubRow = typeof clubs.$inferSelect;
export type Member = Reader & { host: boolean; turn: number; joinedAt: number };

export const newInviteCode = () => randomToken(12);

/** The members in the order they choose, after moving the queue on to this month. */
export function queueOf(db: Db, club: ClubRow): { turnMonth: string; members: Member[] } {
  const rows = db.select().from(memberships).innerJoin(readers, eq(readers.id, memberships.readerId))
    .where(eq(memberships.clubId, club.id)).orderBy(asc(memberships.turn)).all();
  const members = new Map(rows.map((r) => [r.readers.id, { ...r.readers, host: r.memberships.host, turn: r.memberships.turn, joinedAt: r.memberships.joinedAt }]));
  const now = settle([...members.keys()], club.turnMonth, today().slice(0, 7));
  if (now.turnMonth !== club.turnMonth) {
    db.transaction((tx) => {
      now.queue.forEach((id, i) => tx.update(memberships).set({ turn: i }).where(and(eq(memberships.clubId, club.id), eq(memberships.readerId, id))).run());
      tx.update(clubs).set({ turnMonth: now.turnMonth }).where(eq(clubs.id, club.id)).run();
    });
  }
  return { turnMonth: now.turnMonth, members: now.queue.map((id) => members.get(id)!) };
}

export function addMember(db: Db, club: ClubRow, readerId: number, host = false) {
  const last = queueOf(db, club).members.at(-1);
  db.insert(memberships).values({ clubId: club.id, readerId, host, turn: last ? last.turn + 1 : 0, joinedAt: Date.now() }).onConflictDoNothing().run();
}

/**
 * Take somebody out. The months after theirs move up, with the books already chosen for them. A club nobody is left in
 * goes away; a club without a host gets the one who has been there longest.
 */
export function removeMember(db: Db, clubId: number, readerId: number) {
  const club = db.select().from(clubs).where(eq(clubs.id, clubId)).get();
  if (!club) return;
  const { turnMonth, members } = queueOf(db, club);
  const place = members.findIndex((m) => m.id === readerId);
  if (place < 0) return;
  db.transaction((tx) => {
    tx.delete(memberships).where(and(eq(memberships.clubId, clubId), eq(memberships.readerId, readerId))).run();
    tx.delete(attendance).where(and(eq(attendance.readerId, readerId), inArray(attendance.meetingId, tx.select({ id: meetings.id }).from(meetings).where(eq(meetings.clubId, clubId))))).run();
    // What they showed the club is theirs alone again.
    tx.update(lists).set({ see: "me", clubId: null }).where(and(eq(lists.ownerId, readerId), eq(lists.clubId, clubId))).run();
    tx.delete(goalClubs).where(and(eq(goalClubs.readerId, readerId), eq(goalClubs.clubId, clubId))).run();
    leaveLoans(db, readerId, clubId);
    tx.delete(pickWays).where(and(eq(pickWays.readerId, readerId), inArray(pickWays.pickId, tx.select({ id: picks.id }).from(picks).where(eq(picks.clubId, clubId))))).run();
    const left = members.filter((m) => m.id !== readerId);
    if (!left.length) { tx.delete(clubs).where(eq(clubs.id, clubId)).run(); return; }
    if (!left.some((m) => m.host)) {
      const oldest = [...left].sort((a, b) => a.joinedAt - b.joinedAt || a.id - b.id)[0];
      tx.update(memberships).set({ host: true }).where(and(eq(memberships.clubId, clubId), eq(memberships.readerId, oldest.id))).run();
    }
    const month = addMonths(turnMonth, place);
    const own = tx.select().from(picks).where(and(eq(picks.clubId, clubId), eq(picks.month, month))).get();
    // The book being read right now stays, and so does everybody else's month.
    if (own && month <= today().slice(0, 7)) {
      tx.update(clubs).set({ turnMonth: addMonths(turnMonth, 1) }).where(eq(clubs.id, clubId)).run();
      return;
    }
    if (own) tx.delete(picks).where(eq(picks.id, own.id)).run();
    for (const p of tx.select().from(picks).where(and(eq(picks.clubId, clubId), gt(picks.month, month))).orderBy(asc(picks.month)).all()) {
      tx.update(picks).set({ month: addMonths(p.month, -1) }).where(eq(picks.id, p.id)).run();
    }
  });
}

/** Every pick from `month` on, by month. */
export const picksFrom = (db: Db, clubId: number, month: string) =>
  new Map(db.select().from(picks).where(and(eq(picks.clubId, clubId), gte(picks.month, month))).all().map((p) => [p.month, p]));

export const clubsOf = (db: Db, readerId: number) => {
  const ids = db.select({ id: memberships.clubId }).from(memberships).where(eq(memberships.readerId, readerId)).orderBy(asc(memberships.joinedAt)).all().map((m) => m.id);
  if (!ids.length) return [];
  const rows = db.select().from(clubs).where(inArray(clubs.id, ids)).all();
  return ids.flatMap((id) => rows.filter((c) => c.id === id));
};

/** Who is next to choose: the first month without a book. */
export function nextToChoose(db: Db, club: ClubRow): { person: Member; month: string } | null {
  const { turnMonth, members } = queueOf(db, club);
  const chosen = picksFrom(db, club.id, turnMonth);
  const i = members.findIndex((_, n) => !chosen.has(addMonths(turnMonth, n)));
  return i < 0 ? null : { person: members[i], month: addMonths(turnMonth, i) };
}
