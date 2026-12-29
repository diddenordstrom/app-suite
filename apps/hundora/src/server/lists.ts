/** Lists as the routes use them: who sees one, who may add to it, and what is sent. */
import { and, asc, count, desc, eq, inArray, isNull, lte } from "drizzle-orm";
import type { Db } from "./db";
import { listBooks, lists, memberships, picks, readers, readings } from "./db/schema";
import { clubsOf, nextToChoose, type ClubRow } from "./clubs";
import { maySeeAdder, maySeeWhy, reached } from "./hold";
import { isInside, peopleById, today, voicesOf, type Reader } from "./viewer";
import { briefs } from "./views";
import type { ListBrief, ListItem, ListPage, Lists } from "../shared/api";

export type ListRow = typeof lists.$inferSelect;
type Item = typeof listBooks.$inferSelect;

/** Who is looking, with what decides what they see. */
export interface Viewer { reader: Reader; admin: boolean; inside: boolean; clubs: ClubRow[]; friends: Set<number> }
export const viewerOf = (db: Db, reader: Reader, admin: boolean): Viewer =>
  ({ reader, admin, inside: isInside(db, reader, admin), clubs: clubsOf(db, reader.id), friends: voicesOf(db, reader.id) });

const inClub = (v: Viewer, clubId: number | null) => clubId !== null && v.clubs.some((c) => c.id === clubId);

/** The admin gets nothing extra: a list for oneself is for oneself. */
export function maySeeList(l: ListRow, v: Viewer): boolean {
  if (l.nextFor !== null) return inClub(v, l.nextFor);
  if (l.ownerId === v.reader.id) return true;
  return l.see === "all" ? v.inside : l.see === "club" && inClub(v, l.clubId);
}
export const mayAdd = (l: ListRow, v: Viewer) => maySeeList(l, v) && (l.ownerId === v.reader.id || l.nextFor !== null || l.othersAdd);

/** A club's "Nästa bok?". Made the first time somebody looks, so clubs from before there were lists have one too. */
export function nextListOf(db: Db, clubId: number): ListRow {
  const old = db.select().from(lists).where(eq(lists.nextFor, clubId)).get();
  const now = Date.now();
  return old ?? db.insert(lists).values({ nextFor: clubId, title: "", see: "club", othersAdd: true, createdAt: now, updatedAt: now }).returning().get();
}

const itemsOf = (db: Db, listIds: number[]): Item[] =>
  listIds.length ? db.select().from(listBooks).where(inArray(listBooks.listId, listIds)).orderBy(asc(listBooks.place), asc(listBooks.id)).all() : [];
/** What the club has chosen, the latest first. */
const pickedBy = (db: Db, clubId: number) => db.select().from(picks).where(eq(picks.clubId, clubId)).orderBy(desc(picks.month)).all();
const readTogether = (db: Db, clubId: number) =>
  db.select().from(picks).where(and(eq(picks.clubId, clubId), lte(picks.month, today().slice(0, 7)))).orderBy(desc(picks.month)).all();
const wanted = (db: Db, readerId: number) =>
  db.select().from(readings).where(and(eq(readings.readerId, readerId), eq(readings.status, "want"))).orderBy(desc(readings.updatedAt)).all();

/** A suggestion the club has since chosen isn't one any longer. It comes back if they change their minds. */
const stillOpen = (db: Db, l: ListRow, items: Item[]) => {
  if (l.nextFor === null) return items;
  const taken = new Set(pickedBy(db, l.nextFor).map((p) => p.bookId));
  return items.filter((i) => !taken.has(i.bookId));
};

type Draft = Omit<ListBrief, "books" | "count" | "has"> & { ids: number[] };
const draft = (l: ListRow, v: Viewer, ids: number[], people: ReturnType<typeof peopleById>): Draft => {
  const club = v.clubs.find((c) => c.id === (l.nextFor ?? (l.see === "club" ? l.clubId : null)));
  return {
    id: String(l.id), kind: l.nextFor === null ? "own" : "next", title: l.nextFor === null ? l.title : null,
    by: l.ownerId === null ? null : people.get(l.ownerId) ?? null, mine: l.ownerId === v.reader.id,
    see: l.see, club: club ? { id: club.id, name: club.name } : null, ranked: l.ranked, othersAdd: l.othersAdd, mayAdd: mayAdd(l, v), ids,
  };
};
const AUTO = { title: null, by: null, ranked: false, othersAdd: false, mayAdd: false };
const wantDraft = (ids: number[]): Draft => ({ ...AUTO, id: "want", kind: "want", mine: true, see: "me", club: null, ids });
const togetherDraft = (club: ClubRow, ids: number[]): Draft => ({ ...AUTO, id: `together-${club.id}`, kind: "together", mine: false, see: "club", club: { id: club.id, name: club.name }, ids });

function finish(db: Db, drafts: Draft[], book: number | null): ListBrief[] {
  const by = briefs(db, drafts.flatMap((d) => d.ids.slice(0, 4)));
  return drafts.map(({ ids, ...d }) => ({ ...d, count: ids.length, books: ids.slice(0, 4).map((id) => by.get(id)!), has: book !== null && ids.includes(book) }));
}

const SHOWN = 60;

export function listsFor(db: Db, v: Viewer, book: number | null): Lists {
  const next = v.clubs.map((c) => nextListOf(db, c.id));
  const own = db.select().from(lists).where(eq(lists.ownerId, v.reader.id)).orderBy(desc(lists.updatedAt)).all();
  const shown = v.clubs.length ? db.select().from(lists).where(and(eq(lists.see, "club"), inArray(lists.clubId, v.clubs.map((c) => c.id)))).orderBy(desc(lists.updatedAt)).all() : [];
  const open = v.inside ? db.select().from(lists).where(eq(lists.see, "all")).orderBy(desc(lists.updatedAt)).limit(SHOWN).all() : [];
  const rows = [...next, ...own, ...shown, ...open].filter((l) => maySeeList(l, v));
  const items = itemsOf(db, [...new Set(rows.map((l) => l.id))]);
  const people = peopleById(db, rows.flatMap((l) => l.ownerId ?? []));
  const brief = (l: ListRow) => draft(l, v, stillOpen(db, l, items.filter((i) => i.listId === l.id)).map((i) => i.bookId), people);
  const others = db.select({ clubId: memberships.clubId, readerId: memberships.readerId }).from(memberships).all().filter((m) => m.readerId !== v.reader.id);
  return {
    mine: finish(db, [wantDraft(wanted(db, v.reader.id).map((r) => r.bookId)), ...own.map(brief)], book),
    clubs: finish(db, v.clubs.flatMap((c) => {
      const read = [...new Set(readTogether(db, c.id).map((p) => p.bookId))];
      return [brief(next.find((l) => l.nextFor === c.id)!), ...(read.length ? [togetherDraft(c, read)] : []), ...shown.filter((l) => l.clubId === c.id).map(brief)];
    }), book),
    all: finish(db, open.map(brief), book),
    audience: {
      clubs: v.clubs.map((c) => ({ id: c.id, name: c.name, others: others.filter((m) => m.clubId === c.id).length })),
      all: v.inside ? db.select({ n: count() }).from(readers).where(isNull(readers.removedAt)).get()!.n - 1 : null,
    },
  };
}

const plainItem = (id: number, more: Partial<ListItem> = {}) => ({ id, by: null, mine: false, why: null, whyHeld: false, whySpoils: false, mayRemove: false, month: null, ...more });

export function wantPage(db: Db, v: Viewer): ListPage {
  const rows = wanted(db, v.reader.id);
  const by = briefs(db, rows.map((r) => r.bookId));
  return { ...finish(db, [wantDraft(rows.map((r) => r.bookId))], null)[0], items: rows.map((r) => ({ ...plainItem(r.bookId), book: by.get(r.bookId)! })), next: null, taken: [] };
}

export function togetherPage(db: Db, v: Viewer, clubId: number): ListPage | null {
  const club = v.clubs.find((c) => c.id === clubId);
  if (!club) return null;
  const rows = readTogether(db, clubId).filter((p, i, all) => all.findIndex((q) => q.bookId === p.bookId) === i);
  const by = briefs(db, rows.map((p) => p.bookId));
  const people = peopleById(db, rows.flatMap((p) => p.readerId ?? []));
  return {
    ...finish(db, [togetherDraft(club, rows.map((p) => p.bookId))], null)[0], next: null, taken: [],
    items: rows.map((p) => ({ ...plainItem(p.id, { by: p.readerId === null ? null : people.get(p.readerId) ?? null, month: p.month }), book: by.get(p.bookId)! })),
  };
}

export function listPage(db: Db, l: ListRow, v: Viewer): ListPage {
  const items = stillOpen(db, l, itemsOf(db, [l.id]));
  const people = peopleById(db, [...items.map((i) => i.readerId), ...(l.ownerId === null ? [] : [l.ownerId])]);
  const by = briefs(db, items.map((i) => i.bookId));
  const mine = new Map(db.select().from(readings).where(eq(readings.readerId, v.reader.id)).all().map((r) => [r.bookId, r]));
  const club = v.clubs.find((c) => c.id === l.nextFor);
  const next = club ? nextToChoose(db, club) : null;
  const host = club ? v.admin || !!db.select().from(memberships).where(and(eq(memberships.clubId, club.id), eq(memberships.readerId, v.reader.id))).get()?.host : false;
  return {
    ...finish(db, [draft(l, v, items.map((i) => i.bookId), people)], null)[0],
    items: items.map((i) => {
      const own = i.readerId === v.reader.id;
      const open = maySeeWhy(i, v.reader.id, v.friends, reached(mine.get(i.bookId)));
      const known = maySeeAdder(i, v.reader.id, v.friends);
      return {
        id: i.id, book: by.get(i.bookId)!, by: known ? people.get(i.readerId)! : null, mine: own, why: open ? i.why : null, whyHeld: known && !open && i.why !== null,
        whySpoils: i.whySpoils, // A suggestion from somebody who has left the club has nobody else to take it away.
        mayRemove: own || l.ownerId === v.reader.id || (host && (!known || !!people.get(i.readerId)?.gone)), month: null,
      };
    }),
    next: next && { name: next.person.name, month: next.month, me: next.person.id === v.reader.id, mayPick: host || next.person.id === v.reader.id },
    taken: club ? [...new Set(pickedBy(db, club.id).map((p) => p.bookId))] : [],
  };
}
