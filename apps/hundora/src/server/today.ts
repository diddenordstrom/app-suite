/**
 * Reading by the clock: a goal for the day, times with a book, and days in a row. All of it is only for the reader.
 *
 * A day counts as read when there is a minute on the clock, a minute listened, or the bookmark was moved. The goal only
 * gives the day another colour, and days off don't break the row.
 */
import { and, asc, desc, eq, inArray, isNotNull, isNull } from "drizzle-orm";
import type { Db } from "./db";
import { books, dayGoals, dayGoalSteps, listened, progress, readings, sittings } from "./db/schema";
import { badRequest, conflict, notFound } from "./http";
import { foldAt, fullPos, moveTo, note, pageOf, pagesIn, readingOf, save } from "./reading";
import { today } from "./viewer";
import { briefs } from "./views";
import type { Push } from "@homelab/server-kit";
import type { DayGoal, DayMark, Habit, Place, ReadDay, Ring, Today } from "../shared/api";

type Sitting = typeof sittings.$inferSelect;
const HOUR = 3600_000;
/** Nobody has sat for so long with a book without a pause. Or they have, and say so. */
const LONG = 3 * HOUR;
const UNDO = 15 * 60_000;
const DAY = 86_400_000;

const utc = (day: string) => Date.parse(`${day}T00:00:00Z`);
export const shift = (day: string, by: number) => new Date(utc(day) + by * DAY).toISOString().slice(0, 10);
/** 0 is Monday. */
export const weekdayOf = (day: string) => (new Date(utc(day)).getUTCDay() + 6) % 7;

export const goalOf = (db: Db, readerId: number): DayGoal | null => {
  const g = db.select().from(dayGoals).where(eq(dayGoals.readerId, readerId)).get();
  return g ? { minutes: g.minutes, days: g.days, listens: g.listens } : null;
};
export function setGoal(db: Db, readerId: number, goal: DayGoal) {
  const step = { readerId, day: today(), minutes: goal.minutes };
  db.transaction((tx) => {
    tx.insert(dayGoals).values({ readerId, ...goal }).onConflictDoUpdate({ target: dayGoals.readerId, set: goal }).run();
    tx.insert(dayGoalSteps).values(step).onConflictDoUpdate({ target: [dayGoalSteps.readerId, dayGoalSteps.day], set: step }).run();
  });
}
const openOf = (db: Db, readerId: number) => db.select().from(sittings).where(and(eq(sittings.readerId, readerId), isNull(sittings.endedAt))).get();
/** Up to now, also when the clock is running. */
const secondsOf = (s: Sitting, now = Date.now()) => s.seconds + (s.runningSince === null ? 0 : Math.max(0, Math.floor((now - s.runningSince) / 1000)));

interface Spell { bookId: number | null; day: string; seconds: number; heard?: true }
/** Everything with a length: the clock's, and what was listened to but for the part when the clock was running too. */
function spellsOf(db: Db, readerId: number, listens: boolean): Spell[] {
  const clock = db.select().from(sittings).where(eq(sittings.readerId, readerId)).all();
  const heard = listens ? db.select().from(listened).where(eq(listened.readerId, readerId)).all() : [];
  const now = Date.now();
  return [
    ...clock.map((s) => ({ bookId: s.bookId, day: s.day, seconds: secondsOf(s, now) })),
    ...heard.map((l) => {
      const both = clock.reduce((n, s) => n + Math.min(secondsOf(s, now), Math.max(0, (Math.min(l.updatedAt, s.endedAt ?? now) - Math.max(l.startedAt, s.startedAt)) / 1000)), 0);
      return { bookId: l.bookId, day: l.day, seconds: Math.max(0, Math.floor(l.seconds - both)), heard: true as const };
    }),
  ];
}
const byDay = (spells: Spell[]) => { const m = new Map<string, number>(); for (const s of spells) m.set(s.day, (m.get(s.day) ?? 0) + s.seconds); return m; };

function daysOf(db: Db, readerId: number, goal: DayGoal | null) {
  const spells = spellsOf(db, readerId, goal?.listens ?? true);
  const seconds = byDay(spells);
  const read = new Set([...seconds].filter(([, n]) => n >= 60).map(([day]) => day));
  for (const p of db.selectDistinct({ day: progress.day }).from(progress).where(eq(progress.readerId, readerId)).all()) read.add(p.day);
  const off = (day: string) => goal !== null && !goal.days.includes(weekdayOf(day));
  const steps = db.select().from(dayGoalSteps).where(eq(dayGoalSteps.readerId, readerId)).orderBy(dayGoalSteps.day).all();
  /** As it was that day. Before there was any, it is measured by the first. */
  const minutes = (day: string) => (steps.findLast((s) => s.day <= day) ?? steps[0])?.minutes ?? goal?.minutes ?? 0;
  const mark = (day: string): DayMark => (goal && (seconds.get(day) ?? 0) >= minutes(day) * 60 ? "met" : read.has(day) ? "read" : off(day) ? "off" : "none");
  return { spells, seconds, read, off, mark };
}

/** Days in a row up to today, and the longest there has been. Today breaks nothing before it is over. */
export function rowsOf(read: Set<string>, off: (day: string) => boolean, now: string): { streak: number; longest: Habit["longest"] } {
  let run = 0;
  let longest = { days: 0, until: now };
  const first = [...read].sort()[0];
  if (first) for (let day = first; day <= now; day = shift(day, 1)) {
    if (read.has(day)) { run++; if (run >= longest.days) longest = { days: run, until: day }; }
    else if (day !== now && !off(day)) run = 0;
  }
  return { streak: run, longest };
}

/** Times that say how fast somebody reads. A jump to where one already was isn't reading. */
const FASTEST = 200;
const pagedOf = (db: Db, readerId: number) => db.select().from(sittings).where(and(eq(sittings.readerId, readerId), isNotNull(sittings.pageAfter), isNotNull(sittings.pageBefore))).all()
  .map((s) => ({ ...s, pageBefore: s.pageStart ?? s.pageBefore }))
  .filter((s) => s.pageAfter! > s.pageBefore! && s.seconds >= 300 && ((s.pageAfter! - s.pageBefore!) / s.seconds) * 3600 <= FASTEST);
function paceOf(times: Sitting[], least: number): number | null {
  const time = times.reduce((n, s) => n + s.seconds, 0);
  return time >= least ? times.reduce((n, s) => n + s.pageAfter! - s.pageBefore!, 0) / (time / 3600) : null;
}
/** By this book from twenty minutes on, else by all of them together from an hour. */
function aheadIn(db: Db, readerId: number, bookId: number, left: number): Place["ahead"] {
  if (left <= 0) return null;
  const paged = pagedOf(db, readerId);
  const perHour = paceOf(paged.filter((s) => s.bookId === bookId), 20 * 60) ?? paceOf(paged, 3600);
  return perHour === null ? null : { pages: left, perHour: Math.round(perHour * 10) / 10 };
}

function placeIn(db: Db, readerId: number, bookId: number | null): Place | null {
  const book = bookId === null ? undefined : db.select().from(books).where(eq(books.id, bookId)).get();
  if (!book) return null;
  const r = readingOf(db, readerId, book.id);
  const page = r ? pageOf(r, book) : book.pages && 0;
  const pages = pagesIn(r, book);
  return { book: briefs(db, [book.id]).get(book.id)!, pos: r?.pos ?? 0, page, pages, byPage: r?.byPage ?? false, ahead: r?.status === "reading" && page !== null && pages !== null ? aheadIn(db, readerId, book.id, pages - page) : null };
}

const ringOf = (s: Sitting): Ring | null => (s.ring === "timer" ? { what: "timer", at: s.ringAt!, minutes: s.ringMinutes! } : s.ring && { what: s.ring });

export function todayOf(db: Db, readerId: number): Today {
  const now = Date.now();
  const goal = goalOf(db, readerId);
  const day = today();
  const { seconds, read, off, mark } = daysOf(db, readerId, goal);
  const open = openOf(db, readerId);
  const last = open ? undefined : db.select().from(sittings).where(and(eq(sittings.readerId, readerId), isNotNull(sittings.endedAt))).orderBy(desc(sittings.endedAt)).get();
  return {
    now, goal, streak: rowsOf(read, off, day).streak,
    seconds: (seconds.get(day) ?? 0) - (open?.day === day ? secondsOf(open, now) : 0),
    open: open ? { id: open.id, place: placeIn(db, readerId, open.bookId), seconds: open.seconds, since: open.runningSince, startedAt: open.startedAt, long: open.runningSince !== null && now - open.runningSince > LONG, ring: ringOf(open) } : null,
    week: Array.from({ length: 7 }, (_, i) => shift(day, i - 6)).map((d) => ({ day: d, mark: mark(d) })),
    reading: db.select({ id: readings.bookId }).from(readings).where(and(eq(readings.readerId, readerId), eq(readings.status, "reading"))).orderBy(desc(readings.updatedAt)).all().map((r) => placeIn(db, readerId, r.id)!),
    last: last && last.endedAt! > now - UNDO && (!last.byHand || last.day === day) ? { id: last.id, place: placeIn(db, readerId, last.bookId) } : null,
  };
}

/** Starts the clock, or lets it go on. One at a time: another book's is ended first. */
export function startSitting(db: Db, readerId: number, bookId: number) {
  const now = Date.now();
  db.transaction((tx) => {
    const open = openOf(db, readerId);
    if (open?.bookId === bookId) { if (open.runningSince === null) tx.update(sittings).set({ runningSince: now }).where(eq(sittings.id, open.id)).run(); return; }
    if (open) tx.update(sittings).set({ seconds: secondsOf(open, now), runningSince: null, endedAt: now }).where(eq(sittings.id, open.id)).run();
    const book = db.select().from(books).where(eq(books.id, bookId)).get();
    if (!book) throw notFound();
    // Reading is what one does with a book that is timed.
    const r = readingOf(db, readerId, bookId);
    if (r?.status !== "reading") {
      if (r && r.status !== "want") throw conflict("not being read");
      moveTo(db, readerId, book, r?.pos ?? 0);
    }
    const from = readingOf(db, readerId, bookId);
    tx.insert(sittings).values({ readerId, bookId, day: today(), startedAt: now, runningSince: now, pageStart: from ? pageOf(from, book) : null }).run();
  });
}
const mustOpen = (db: Db, readerId: number) => { const s = openOf(db, readerId); if (!s) throw conflict("no clock is running"); return s; };
export function pauseSitting(db: Db, readerId: number) {
  const s = mustOpen(db, readerId);
  db.update(sittings).set({ seconds: secondsOf(s), runningSince: null }).where(eq(sittings.id, s.id)).run();
}
export const dropSitting = (db: Db, readerId: number) => { db.delete(sittings).where(eq(sittings.id, mustOpen(db, readerId).id)).run(); };

const secondsOn = (db: Db, readerId: number, day: string, goal: DayGoal) => byDay(spellsOf(db, readerId, goal.listens)).get(day) ?? 0;
/** One thing to be told of at a time, for this time only. Nothing chosen, nothing told. */
export function ringWhen(db: Db, readerId: number, what: "goal" | { minutes: number } | null) {
  const s = mustOpen(db, readerId);
  if (what === "goal") {
    const goal = goalOf(db, readerId);
    if (!goal || secondsOn(db, readerId, s.day, goal) >= goal.minutes * 60) throw conflict("nothing to wait for");
  }
  const timer = what !== null && what !== "goal" ? { ringAt: secondsOf(s) + what.minutes * 60, ringMinutes: what.minutes } : { ringAt: null, ringMinutes: null };
  db.update(sittings).set({ ring: what === null ? null : what === "goal" ? "goal" : "timer", ...timer, rung: false }).where(eq(sittings.id, s.id)).run();
}
/** Later than this it is of no use, as when the server was away. */
const TOO_LATE = 10 * 60;
/** An app in a pocket gets no time to ring, so the server tells the phone. Each is told once, also when no phone can be reached. */
export async function ringBells(db: Db, push: Pick<Push, "sendTo">) {
  const now = Date.now();
  for (const s of db.select().from(sittings).where(and(isNull(sittings.endedAt), isNotNull(sittings.runningSince), isNotNull(sittings.ring), eq(sittings.rung, false))).all()) {
    const goal = goalOf(db, s.readerId);
    if (s.ring === "goal" && !goal) continue;
    const over = s.ring === "goal" ? secondsOn(db, s.readerId, s.day, goal!) - goal!.minutes * 60 : secondsOf(s, now) - s.ringAt!;
    if (over < 0) continue;
    db.update(sittings).set({ rung: true }).where(eq(sittings.id, s.id)).run();
    if (over >= TOO_LATE) continue;
    const [n, met] = s.ring === "goal" ? [goal!.minutes, true] : [s.ringMinutes!, false];
    await push.sendTo(s.readerId, (lang) => ({
      ...(lang === "en"
        ? { title: n === 1 ? "Your minute is up" : `Your ${n} minutes are up`, body: `${met ? "The reading goal is reached." : "That is how long you wanted to read."} Fold a dog-ear, or read on.` }
        : { title: n === 1 ? "Din minut har gått" : `Dina ${n} minuter har gått`, body: `${met ? "Läsmålet är nått." : "Så länge ville du läsa."} Vik ett hundöra, eller läs vidare.` }),
      url: "/las", tag: `las-${s.id}`, urgentFor: TOO_LATE,
    })).catch((e: unknown) => console.warn(`bell: ${(e as Error).message}`));
  }
}

/** Ends it, with how long it was when the clock was wrong, and the dog-ear or the chapter where the reader stopped. */
export function endSitting(db: Db, readerId: number, minutes: number | null, at: { page: number; pages?: number } | { pos: number } | null): { over: boolean; bookId: number | null; back: boolean } {
  return db.transaction((tx) => {
    const s = mustOpen(db, readerId);
    const book = s.bookId === null ? undefined : db.select().from(books).where(eq(books.id, s.bookId)).get();
    const before = book && readingOf(db, readerId, book.id);
    let after = before;
    if (at && book && before?.status === "reading") {
      if ("pos" in at && at.pos > fullPos(book)) throw badRequest("past the end");
      after = "pos" in at ? moveTo(db, readerId, book, at.pos, { page: null, byPage: false }) : foldAt(db, readerId, book, at.page, at.pages);
    }
    const moved = after !== before && before && after && book;
    tx.update(sittings).set({
      seconds: minutes === null ? secondsOf(s) : minutes * 60, runningSince: null, endedAt: Date.now(),
      posBefore: moved ? before.pos : null, pageBefore: moved ? pageOf(before, book) : null, pageAfter: moved && at && "page" in at ? at.page : null,
    }).where(eq(sittings.id, s.id)).run();
    return { over: !!moved && after!.pos >= fullPos(book), bookId: s.bookId, back: !!moved && after!.pos < before.pos };
  });
}

/** Takes back what was just ended: the clock is paused again, and the bookmark is where it was. */
export function undoSitting(db: Db, readerId: number, id: number) {
  db.transaction((tx) => {
    const s = db.select().from(sittings).where(and(eq(sittings.id, id), eq(sittings.readerId, readerId))).get();
    if (!s) throw notFound();
    if (s.endedAt === null || s.endedAt < Date.now() - UNDO || openOf(db, readerId)) throw conflict("too late");
    const book = s.bookId === null ? undefined : db.select().from(books).where(eq(books.id, s.bookId)).get();
    const r = book && readingOf(db, readerId, book.id);
    if (book && s.posBefore !== null && r?.status === "reading") {
      note(db, readerId, book.id, r.nth, s.posBefore);
      save(db, readerId, book, { pos: s.posBefore, page: r.byPage ? s.pageBefore : null });
    }
    // There is no clock to go back to.
    if (s.byHand) { tx.delete(sittings).where(eq(sittings.id, id)).run(); return; }
    tx.update(sittings).set({ endedAt: null, posBefore: null, pageBefore: null, pageAfter: null }).where(eq(sittings.id, id)).run();
  });
}

const DAY_LONG = 24 * 60;
const ended = (db: Db, readerId: number, day: string) => db.select().from(sittings).where(and(eq(sittings.readerId, readerId), eq(sittings.day, day), isNotNull(sittings.endedAt))).orderBy(asc(sittings.startedAt), asc(sittings.id)).all();
export function dayOf(db: Db, readerId: number, day: string): ReadDay {
  const times = ended(db, readerId, day);
  const heard = spellsOf(db, readerId, goalOf(db, readerId)?.listens ?? true).filter((s) => s.heard && s.day === day && s.seconds >= 60);
  const mine = db.select({ book: books, r: readings }).from(readings).innerJoin(books, eq(books.id, readings.bookId))
    .where(and(eq(readings.readerId, readerId), inArray(readings.status, ["reading", "finished", "given_up"]))).orderBy(desc(readings.updatedAt)).all();
  const titles = new Map(db.select({ id: books.id, title: books.title }).from(books).where(inArray(books.id, [...times, ...heard].flatMap((s) => s.bookId ?? []))).all().map((b) => [b.id, b.title]));
  const title = (id: number | null) => (id === null ? null : titles.get(id) ?? null);
  return {
    day,
    times: times.map((s) => ({ id: s.id, bookId: s.bookId, title: title(s.bookId), minutes: Math.round(s.seconds / 60) })),
    heard: heard.map((s) => ({ title: title(s.bookId), minutes: Math.round(s.seconds / 60) })),
    books: [...mine.filter((b) => b.r.status === "reading"), ...mine.filter((b) => b.r.status !== "reading")].map(({ book, r }) => ({ id: book.id, title: book.title, page: pageOf(r, book), pages: pagesIn(r, book), reading: r.status === "reading" })),
  };
}
/** The book is one of the reader's own, and a day has 24 hours. */
function checkTime(db: Db, readerId: number, day: string, { minutes, bookId }: { minutes: number; bookId: number | null }, but?: number) {
  if (bookId !== null && !readingOf(db, readerId, bookId)) throw notFound();
  const others = ended(db, readerId, day).filter((s) => s.id !== but).reduce((n, s) => n + s.seconds, 0) / 60;
  if (others + minutes > DAY_LONG) throw badRequest("a day has 24 hours");
}
/** For what was read without the clock. The bookmark stays where it is, unless they say which page they are on now. */
export function addTime(db: Db, readerId: number, day: string, time: { minutes: number; bookId: number | null }, at: { page: number; pages?: number } | null = null): { id: number; over: boolean; back: boolean } {
  checkTime(db, readerId, day, time);
  if (at && (day !== today() || time.bookId === null)) throw badRequest("the page is where one is now");
  const now = Date.now();
  return db.transaction((tx) => {
    const book = at && db.select().from(books).where(eq(books.id, time.bookId!)).get();
    const before = book && readingOf(db, readerId, book.id);
    if (book && before?.status !== "reading") throw conflict("not being read");
    const after = book && foldAt(db, readerId, book, at!.page, at!.pages);
    const { id } = tx.insert(sittings).values({
      readerId, bookId: time.bookId, day, startedAt: now, endedAt: now, seconds: time.minutes * 60, byHand: true,
      ...(book && before ? { posBefore: before.pos, pageBefore: pageOf(before, book), pageAfter: at!.page } : {}),
    }).returning().get();
    return { id, over: !!after && after.pos >= fullPos(book!), back: !!after && after.pos < before!.pos };
  });
}
const timeOf = (db: Db, readerId: number, id: number) => {
  const s = db.select().from(sittings).where(and(eq(sittings.id, id), eq(sittings.readerId, readerId), isNotNull(sittings.endedAt))).get();
  if (!s) throw notFound();
  return s;
};
export function changeTime(db: Db, readerId: number, id: number, time: { minutes: number; bookId: number | null }) {
  const s = timeOf(db, readerId, id);
  checkTime(db, readerId, s.day, time, id);
  // The pages were in the other book.
  const pages = time.bookId === s.bookId ? {} : { posBefore: null, pageBefore: null, pageAfter: null, pageStart: null };
  db.update(sittings).set({ bookId: time.bookId, seconds: time.minutes * 60, ...pages }).where(eq(sittings.id, id)).run();
}
export const removeTime = (db: Db, readerId: number, id: number) => { db.delete(sittings).where(eq(sittings.id, timeOf(db, readerId, id).id)).run(); };

/** The week's number, as in a Swedish calendar. */
export function weekOf(day: string): number {
  const thursday = shift(day, 3 - weekdayOf(day));
  return Math.floor((utc(thursday) - utc(`${thursday.slice(0, 4)}-01-01`)) / (7 * DAY)) + 1;
}

export function habitOf(db: Db, readerId: number): Habit | null {
  const goal = goalOf(db, readerId);
  const { spells, seconds, read, off, mark } = daysOf(db, readerId, goal);
  if (!read.size) return null;
  const now = today();
  const minutes = (n: number) => Math.round(n / 60);
  const monday = shift(now, -weekdayOf(now));
  const perBook = new Map<number, number>();
  for (const s of spells) if (s.bookId !== null) perBook.set(s.bookId, (perBook.get(s.bookId) ?? 0) + s.seconds);
  const most = [...perBook].filter(([, n]) => n >= 60).sort((a, b) => b[1] - a[1]).slice(0, 5);
  const by = briefs(db, most.map(([id]) => id));
  const pace = paceOf(pagedOf(db, readerId), 3600);
  return {
    goal, ...rowsOf(read, off, now),
    month: Array.from({ length: Number(now.slice(8)) }, (_, i) => `${now.slice(0, 8)}${String(i + 1).padStart(2, "0")}`).map((day) => ({ day, mark: mark(day), minutes: minutes(seconds.get(day) ?? 0) })),
    weeks: Array.from({ length: 8 }, (_, i) => shift(monday, (i - 7) * 7)).map((from) => ({ week: weekOf(from), minutes: minutes(Array.from({ length: 7 }, (_, d) => seconds.get(shift(from, d)) ?? 0).reduce((a, b) => a + b, 0)) })),
    books: most.map(([id, n]) => ({ book: by.get(id)!, minutes: minutes(n) })),
    // From an hour and on: less says little.
    pace: pace === null ? null : Math.round(pace),
  };
}
