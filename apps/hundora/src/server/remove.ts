/**
 * Taking a person out of the whole installation. What they wrote for others stays, without a name: it is moved to a
 * reader that is nobody, with a number of its own, so that not even an old page with their number says whose it was.
 * Then they are deleted, and everything that wasn't moved goes with them: that is the rule for tables to come, too.
 * The reviews they linked to stay where they are, added by nobody, as when somebody deletes themselves.
 */
import { and, eq, inArray, isNotNull, isNull, ne, or } from "drizzle-orm";
import { clubsOf, newInviteCode, removeMember } from "./clubs";
import type { Db } from "./db";
import { leaveBooks } from "./loans";
import { clubs, goneFrom, listBooks, lists, picks, readers, readings, reviews, slips, users } from "./db/schema";
import { saidStatus } from "./hold";
import { randomToken } from "./http";
import { saysSomething } from "./verdicts";
import type { Reader } from "./viewer";

export function removePerson(db: Db, r: Reader, everything: boolean) {
  const theirs = clubsOf(db, r.id).map((k) => k.id);
  db.transaction(() => {
    if (everything) {
      db.update(picks).set({ placard: null, why: null }).where(eq(picks.readerId, r.id)).run();
      db.delete(reviews).where(eq(reviews.addedBy, r.id)).run();
    } else keepWords(db, r.id, theirs);
    for (const id of theirs) {
      removeMember(db, id, r.id);
      // Or they could walk straight back in.
      db.update(clubs).set({ inviteCode: newInviteCode() }).where(eq(clubs.id, id)).run();
    }
    // A list for a club that went away with them has nobody left to see it.
    db.delete(lists).where(and(eq(lists.see, "club"), isNull(lists.clubId), isNull(lists.nextFor), inArray(lists.ownerId, db.select({ id: readers.id }).from(readers).where(isNotNull(readers.removedAt))))).run();
    leaveBooks(db, r.id);
    db.delete(readers).where(eq(readers.id, r.id)).run();
    if (r.userId !== null) db.delete(users).where(eq(users.id, r.userId)).run();
  });
}

/** To the reader who is nobody: slips, ratings and lines, and what was said on lists that others see. */
function keepWords(db: Db, id: number, theirs: number[]) {
  const now = Date.now();
  const nobody = db.insert(readers).values({ name: "", token: randomToken(), createdAt: now, removedAt: now }).returning().get().id;
  for (const clubId of theirs) db.insert(goneFrom).values({ clubId, readerId: nobody }).run();
  db.update(lists).set({ ownerId: nobody }).where(and(eq(lists.ownerId, id), or(eq(lists.see, "all"), and(eq(lists.see, "club"), isNotNull(lists.clubId))))).run();
  const seen = db.select({ id: lists.id }).from(lists).where(or(isNull(lists.ownerId), ne(lists.ownerId, id)));
  db.update(listBooks).set({ readerId: nobody }).where(and(eq(listBooks.readerId, id), inArray(listBooks.listId, seen))).run();
  db.update(slips).set({ readerId: nobody }).where(eq(slips.readerId, id)).run();
  for (const r of db.select().from(readings).where(eq(readings.readerId, id)).all()) {
    const status = saidStatus(r);
    if (!status || !saysSomething(r)) continue;
    // What only they saw doesn't come along: the days, the review, that they read it again.
    db.update(readings).set({ readerId: nobody, status, nth: 1, posBefore: null, startedOn: null, endedOn: null, endedAbout: null, guess: null, note: null, pages: null }).where(and(eq(readings.readerId, id), eq(readings.bookId, r.bookId))).run();
  }
}
