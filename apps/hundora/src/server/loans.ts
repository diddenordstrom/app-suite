/**
 * Paper books and their loan cards. Who sees a card is worked out each time and never stored, so that a club that is
 * turned off, or somebody who leaves, takes effect at once:
 *
 * - its owner, and whoever has it, for as long as they do;
 * - a club that the owner has turned on, while both the owner and whoever has the book are in it.
 *
 * Nobody else, the admin included. Everything that sends a card goes through `cardsFor`.
 */
import { and, asc, desc, eq, inArray, isNull } from "drizzle-orm";
import { clubsOf } from "./clubs";
import type { Db } from "./db";
import { copies, copyClubs, copyHolders, copyQueue, memberships, readings } from "./db/schema";
import { hasFinished } from "./hold";
import { conflict, forbidden, notFound } from "./http";
import { peopleById, today } from "./viewer";
import { briefs } from "./views";
import type { LoanCard, PaperBooks, Person } from "../shared/api";

type Copy = typeof copies.$inferSelect;
type Holder = typeof copyHolders.$inferSelect;

/** Everything about some cards at once, with the questions one asks about them. */
function look(db: Db, rows: Copy[]) {
  const ids = rows.map((c) => c.id);
  const lines = db.select().from(copyHolders).where(inArray(copyHolders.copyId, ids)).orderBy(asc(copyHolders.id)).all();
  const waiting = db.select().from(copyQueue).where(inArray(copyQueue.copyId, ids)).orderBy(asc(copyQueue.at), asc(copyQueue.readerId)).all();
  const on = db.select().from(copyClubs).where(inArray(copyClubs.readerId, [...new Set(rows.map((c) => c.ownerId))])).all();
  const members = new Map<number, Set<number>>();
  for (const m of on.length ? db.select().from(memberships).where(inArray(memberships.clubId, on.map((o) => o.clubId))).all() : []) members.set(m.clubId, (members.get(m.clubId) ?? new Set()).add(m.readerId));
  const linesOf = (c: Copy) => lines.filter((l) => l.copyId === c.id);
  const holder = (c: Copy) => linesOf(c).at(-1)?.readerId ?? null;
  /** The clubs that see the card. */
  const clubs = (c: Copy) => {
    const at = holder(c);
    return at === null ? [] : on.filter((o) => o.readerId === c.ownerId && members.get(o.clubId)?.has(c.ownerId) && members.get(o.clubId)?.has(at)).map((o) => o.clubId);
  };
  const sees = (c: Copy, readerId: number) => c.ownerId === readerId || holder(c) === readerId || clubs(c).some((id) => members.get(id)!.has(readerId));
  return { linesOf, holder, clubs, members, sees, queue: (c: Copy) => waiting.filter((w) => w.copyId === c.id && w.readerId !== holder(c) && sees(c, w.readerId)) };
}

/** The cards as one reader gets them. Those they may not see are left out. */
export function cardsFor(db: Db, rows: Copy[], viewerId: number): LoanCard[] {
  if (!rows.length) return [];
  const at = look(db, rows);
  const seen = rows.filter((c) => at.sees(c, viewerId));
  if (!seen.length) return [];
  const names = new Map(clubsOf(db, viewerId).map((k) => [k.id, k.name]));
  const by = briefs(db, seen.map((c) => c.bookId));
  const people = peopleById(db, [...seen.flatMap((c) => [c.ownerId, ...at.linesOf(c).map((l) => l.readerId)]), ...[...at.members.values()].flatMap((m) => [...m])].filter((id) => id !== null));
  const reads = db.select().from(readings).where(inArray(readings.bookId, seen.map((c) => c.bookId))).all();
  return seen.map((c): LoanCard => {
    const lines = at.linesOf(c);
    const holder = at.holder(c);
    const clubs = at.clubs(c).filter((id) => names.has(id));
    // Names are for the club that the card is for, and for the two it is between: not for whoever has left.
    const known = new Set([viewerId, ...clubs.flatMap((id) => [...at.members.get(id)!])]);
    if (viewerId === c.ownerId || viewerId === holder) for (const id of [c.ownerId, holder]) if (id !== null) known.add(id);
    const person = (id: number | null) => (id !== null && known.has(id) ? people.get(id) ?? null : null);
    const queue = at.queue(c);
    const reading = (id: number | null) => reads.find((r) => r.bookId === c.bookId && r.readerId === id);
    const mine = reading(viewerId);
    const given = c.givenOn !== null;
    const [before, last] = [lines.at(-2), lines.at(-1)];
    return {
      id: c.id, book: by.get(c.bookId)!, clubs: clubs.map((id) => names.get(id)!),
      lines: lines.map((l) => ({ person: person(l.readerId), since: l.since, bought: l.bought, rating: person(l.readerId) ? reading(l.readerId)?.rating ?? null : null })),
      queue: queue.map((w) => people.get(w.readerId)).filter((p) => p !== undefined),
      own: c.ownerId === viewerId, here: holder === viewerId, owner: c.ownerId === viewerId ? null : person(c.ownerId),
      mayQueue: !given && holder !== viewerId && !queue.some((w) => w.readerId === viewerId),
      mayTake: !given && holder !== viewerId,
      circle: !given && holder === viewerId ? circleOf(at, c, viewerId).flatMap((id) => people.get(id) ?? []) : [],
      undo: !given && before?.readerId != null && (before.readerId === viewerId || last!.readerId === viewerId) ? last!.id : null,
      givenOn: c.givenOn, read: new Set(lines.flatMap((l) => l.readerId ?? []).filter((id) => { const r = reading(id); return r && hasFinished(r); })).size,
      year: given && clubs.length ? yearIn(db, clubs[0], names.get(clubs[0])!) : null,
      mine: mine ? { status: mine.status, pos: mine.pos } : null,
    };
  });
}

/** Those a book can go to from whoever has it: the clubs that see it, and its owner. */
const circleOf = (at: ReturnType<typeof look>, c: Copy, from: number) =>
  [...new Set([c.ownerId, ...at.clubs(c).flatMap((id) => [...at.members.get(id)!])])].filter((id) => id !== from);

/** What a club's paper books have done this year: how many there were, and how many times their readers finished one. */
function yearIn(db: Db, clubId: number, club: string) {
  const year = today().slice(0, 4);
  const rows = db.select().from(copies).where(inArray(copies.ownerId, db.select({ id: copyClubs.readerId }).from(copyClubs).where(eq(copyClubs.clubId, clubId)))).all();
  const at = look(db, rows);
  const there = rows.filter((c) => at.clubs(c).includes(clubId) && (!c.givenOn || c.givenOn.startsWith(year)));
  const pairs = new Set(there.flatMap((c) => at.linesOf(c).filter((l) => l.readerId !== null && at.members.get(clubId)!.has(l.readerId)).map((l) => `${c.bookId}-${l.readerId}`)));
  const reads = there.length ? db.select().from(readings).where(inArray(readings.bookId, there.map((c) => c.bookId))).all().filter((r) => r.endedOn?.startsWith(year) && hasFinished(r) && pairs.has(`${r.bookId}-${r.readerId}`)).length : 0;
  return { club, copies: there.length, reads };
}

/** The cards somebody may see that are still going round, for some books or for all. */
export function loansOf(db: Db, viewerId: number, bookIds?: number[]): LoanCard[] {
  if (bookIds && !bookIds.length) return [];
  return cardsFor(db, db.select().from(copies).where(and(isNull(copies.givenOn), bookIds ? inArray(copies.bookId, bookIds) : undefined)).orderBy(asc(copies.id)).all(), viewerId);
}

/** Who has a book on paper, of those whose card this club sees. */
export function copiesIn(db: Db, clubId: number, bookId: number): Person[] {
  const rows = db.select().from(copies).where(and(isNull(copies.givenOn), eq(copies.bookId, bookId))).orderBy(asc(copies.id)).all();
  if (!rows.length) return [];
  const at = look(db, rows);
  const holders = rows.filter((c) => at.clubs(c).includes(clubId)).flatMap((c) => at.holder(c) ?? []);
  const people = peopleById(db, holders);
  return holders.flatMap((id) => people.get(id) ?? []);
}

export function cardOf(db: Db, id: number, viewerId: number): { copy: Copy; card: LoanCard } {
  const copy = db.select().from(copies).where(eq(copies.id, id)).get();
  const card = copy && cardsFor(db, [copy], viewerId)[0];
  if (!card) throw notFound();
  return { copy, card };
}

export function paperBooks(db: Db, readerId: number): PaperBooks {
  const cards = loansOf(db, readerId).reverse();
  const on = new Set(db.select().from(copyClubs).where(eq(copyClubs.readerId, readerId)).all().map((o) => o.clubId));
  const mine = clubsOf(db, readerId);
  const members = mine.length ? db.select().from(memberships).where(inArray(memberships.clubId, mine.map((k) => k.id))).orderBy(asc(memberships.joinedAt)).all() : [];
  const people = peopleById(db, members.map((m) => m.readerId));
  return {
    here: cards.filter((c) => c.here), away: cards.filter((c) => c.own && !c.here),
    clubs: mine.map((k) => ({ id: k.id, name: k.name, shown: on.has(k.id), people: members.filter((m) => m.clubId === k.id && m.readerId !== readerId).map((m): Person => people.get(m.readerId)!) })),
  };
}

/** A book one has. The same one twice is the card that is there. */
export function addCopy(db: Db, readerId: number, bookId: number, bought: boolean, since: string | null): number {
  const old = db.select().from(copies).where(and(eq(copies.ownerId, readerId), eq(copies.bookId, bookId), isNull(copies.givenOn))).get();
  if (old) return old.id;
  return db.transaction((tx) => {
    const { id } = tx.insert(copies).values({ bookId, ownerId: readerId, createdAt: Date.now() }).returning().get();
    tx.insert(copyHolders).values({ copyId: id, readerId, since, bought }).run();
    return id;
  });
}

/** From one to the other. Whoever has it can give it to anybody it may go to, and anybody who sees it can say that they have it. */
export function handOver(db: Db, id: number, viewerId: number, to: number) {
  const { copy, card } = cardOf(db, id, viewerId);
  if (copy.givenOn) throw conflict("given away");
  // The other one said it first.
  if (card.lines.at(-1)?.person?.id === to) return;
  if (to === viewerId ? !card.mayTake : !card.circle.some((p) => p.id === to)) throw forbidden("not theirs to give, or not to them");
  const place = and(eq(copyQueue.copyId, id), eq(copyQueue.readerId, to));
  db.transaction((tx) => {
    const queued = tx.select().from(copyQueue).where(place).get();
    tx.delete(copyQueue).where(place).run();
    tx.insert(copyHolders).values({ copyId: id, readerId: to, since: today(), queuedAt: queued?.at ?? null }).run();
  });
}

/** It was a mistake. Named by its line, so that a second tap doesn't undo the time before as well. */
export function undoHandOver(db: Db, id: number, viewerId: number, line: number) {
  const { card } = cardOf(db, id, viewerId);
  if (card.undo !== line) throw conflict("not the last one");
  const row: Holder = db.select().from(copyHolders).where(eq(copyHolders.id, line)).get()!;
  db.transaction((tx) => {
    tx.delete(copyHolders).where(eq(copyHolders.id, line)).run();
    if (row.queuedAt !== null && row.readerId !== null) tx.insert(copyQueue).values({ copyId: id, readerId: row.readerId, at: row.queuedAt }).onConflictDoNothing().run();
  });
}

/** Somebody has left a club: they aren't next in line for what they can't see any longer. Their own books are hidden from it. */
export function leaveLoans(db: Db, readerId: number, clubId: number) {
  db.delete(copyClubs).where(and(eq(copyClubs.readerId, readerId), eq(copyClubs.clubId, clubId))).run();
  const waits = db.select({ copy: copies }).from(copyQueue).innerJoin(copies, eq(copies.id, copyQueue.copyId)).where(eq(copyQueue.readerId, readerId)).all().map((w) => w.copy);
  if (!waits.length) return;
  const at = look(db, waits);
  for (const c of waits) if (!at.sees(c, readerId)) db.delete(copyQueue).where(and(eq(copyQueue.copyId, c.id), eq(copyQueue.readerId, readerId))).run();
}

/**
 * Before somebody is deleted. A book of theirs that somebody else has is that person's now, and seen by the clubs they
 * have turned on; the rest go with their owner. What was with them goes back to being only its owner's to see.
 */
export function leaveBooks(db: Db, readerId: number) {
  for (const c of db.select().from(copies).where(and(eq(copies.ownerId, readerId), isNull(copies.givenOn))).all()) {
    const at = db.select().from(copyHolders).where(eq(copyHolders.copyId, c.id)).orderBy(desc(copyHolders.id)).get()?.readerId ?? null;
    if (at !== null && at !== readerId) db.update(copies).set({ ownerId: at }).where(eq(copies.id, c.id)).run();
  }
}
