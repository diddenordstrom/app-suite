/** A reader's own statistics. Everything is counted from what they have logged; nothing is guessed or compared with others. */
import { and, eq, isNull } from "drizzle-orm";
import { findAbout } from "./about";
import { noCatalogue, type Catalogue } from "./catalogue";
import type { Db } from "./db";
import { books, pastReadings, progress, readings } from "./db/schema";
import { countBooks, timesOf } from "./diary";
import { habitOf } from "./today";
import { today } from "./viewer";
import { briefs } from "./views";
import type { BookBrief, Period, SetStamp, Statistics } from "../shared/api";

const dayNo = (iso: string) => Math.round(Date.parse(`${iso}T00:00:00Z`) / 86_400_000);
const isoOf = (n: number) => new Date(n * 86_400_000).toISOString().slice(0, 10);
const middle = (sorted: number[]) => Math.round((sorted[(sorted.length - 1) >> 1] + sorted[sorted.length >> 1]) / 2);

export function statisticsOf(db: Db, readerId: number): Statistics {
  const times = timesOf(db, readerId);
  const now = db.select().from(readings).where(eq(readings.readerId, readerId)).all();
  const past = db.select().from(pastReadings).where(eq(pastReadings.readerId, readerId)).all();
  const mine = new Map(now.map((r) => [r.bookId, r]));
  const by = briefs(db, now.map((r) => r.bookId));
  const pages = new Map(db.select({ id: books.id, pages: books.pages, own: readings.pages }).from(readings).innerJoin(books, eq(books.id, readings.bookId)).where(eq(readings.readerId, readerId)).all().map((b) => [b.id, b.own ?? b.pages]));
  const moved = [...new Set(db.select({ day: progress.day }).from(progress).where(eq(progress.readerId, readerId)).all().map((p) => p.day))];
  // Every stretch a book was open, read to the end or not. One that is being read is open today.
  const open = [...now, ...past].flatMap((r) => {
    const to = r.status === "reading" ? today() : r.status === "want" ? null : r.endedOn;
    return r.startedOn && to && r.startedOn <= to ? [{ bookId: r.bookId, from: r.startedOn, to }] : [];
  }).sort((a, b) => a.from.localeCompare(b.from));

  const period = (year: number | null): Period => {
    const [first, last] = [`${year}-01-01`, `${year}-12-31`];
    const within = (day: string | null) => year === null || (day !== null && day >= first && day <= last);
    const read = times.filter((x) => within(x.endedOn));
    const ids = [...new Set(read.map((x) => x.bookId))];

    const each = read.flatMap((x) => (x.startedOn && x.endedOn && !x.endedAbout && x.startedOn <= x.endedOn ? [{ book: by.get(x.bookId)!, nth: x.nth, days: dayNo(x.endedOn) - dayNo(x.startedOn) + 1 }] : [])).sort((a, b) => a.days - b.days);

    const spans = open.filter((s) => year === null || (s.from <= last && s.to >= first)).map((s) => (year === null ? s : { ...s, from: s.from < first ? first : s.from, to: s.to > last ? last : s.to }));
    const perDay = new Map<number, number>();
    for (const s of spans) for (let d = dayNo(s.from); d <= dayNo(s.to); d++) perDay.set(d, (perDay.get(d) ?? 0) + 1);
    const most = Math.max(0, ...perDay.values());
    const share = Array.from({ length: most }, () => 0);
    for (const n of perDay.values()) share[n - 1]++;

    const thick = read.flatMap((x) => { const n = pages.get(x.bookId); return n ? [{ book: by.get(x.bookId)!, pages: n }] : []; });
    const inOrder = [...thick].sort((a, b) => a.pages - b.pages);
    const rated = ids.flatMap((id) => mine.get(id)?.rating ?? []);
    const days = moved.filter(within);

    const stamps = new Map<string, { stamp: SetStamp; count: number }>();
    for (const s of ids.flatMap((id) => mine.get(id)?.stamps ?? [])) {
      const key = "key" in s ? s.key : `"${s.text.toLowerCase()}`;
      stamps.set(key, { stamp: s, count: (stamps.get(key)?.count ?? 0) + 1 });
    }
    const dated = ids.map((id) => by.get(id)!).filter((b): b is BookBrief & { year: number } => b.year !== null).sort((a, b) => a.year - b.year);
    const decade = (y: number) => Math.floor(y / 10) * 10;
    const authors = new Map<string, number>();
    for (const id of ids) { const a = by.get(id)!.author; authors.set(a, (authors.get(a) ?? 0) + 1); }
    const again = new Map<number, number>();
    for (const x of read) again.set(x.bookId, (again.get(x.bookId) ?? 0) + 1);
    const byCount = <T extends { count: number }>(list: T[]) => list.sort((a, b) => b.count - a.count);

    return {
      finished: ids.length, putDown: now.filter((r) => r.status === "given_up" && within(r.endedOn)).length,
      days: each.length ? { middle: middle(each.map((e) => e.days)), each } : null,
      atOnce: perDay.size ? {
        mean: [...perDay.values()].reduce((a, b) => a + b, 0) / perDay.size, most, on: isoOf(Math.min(...[...perDay].filter(([, n]) => n === most).map(([d]) => d))), share, spans,
      } : null,
      pages: thick.length ? { total: thick.reduce((n, b) => n + b.pages, 0), known: thick.length, times: read.length, each: thick.map((b) => b.pages).reverse(), thin: inOrder[0], thick: inOrder.at(-1)! } : null,
      ratings: rated.length ? { mean: rated.reduce((a, b) => a + b, 0) / rated.length, counts: Array.from({ length: 10 }, (_, i) => rated.filter((r) => r === i + 1).length) } : null,
      weekdays: days.length ? Array.from({ length: 7 }, (_, i) => days.filter((d) => (new Date(`${d}T00:00:00Z`).getUTCDay() + 6) % 7 === i).length) : null,
      stamps: byCount([...stamps.values()]).slice(0, 6),
      decades: dated.length ? {
        from: decade(dated[0].year), counts: Array.from({ length: (decade(dated.at(-1)!.year) - decade(dated[0].year)) / 10 + 1 }, (_, i) => dated.filter((b) => decade(b.year) === decade(dated[0].year) + i * 10).length),
        oldest: dated[0], newest: dated.at(-1)!,
      } : null,
      authors: byCount([...authors].map(([author, count]) => ({ author, count }))).filter((a) => a.count > 1).slice(0, 5),
      again: [...again].filter(([, n]) => n > 1).sort((a, b) => b[1] - a[1]).slice(0, 6).map(([id, n]) => ({ book: by.get(id)!, times: n })),
    };
  };

  const counted = countBooks(times);
  // One that was read some time in the year is in the year, and in none of its months.
  const booksIn = (from: string) => new Set(times.filter((x) => x.endedOn?.startsWith(from) && (from.length < 7 || x.endedAbout !== "year")).map((x) => x.bookId)).size;
  const firstYear = Math.max(counted.year - 7, Math.min(counted.year, ...times.flatMap((x) => (x.endedOn ? [Number(x.endedOn.slice(0, 4))] : []))));
  return {
    ...counted, habit: habitOf(db, readerId), months: Array.from({ length: 12 }, (_, i) => booksIn(`${counted.year}-${String(i + 1).padStart(2, "0")}`)),
    years: Array.from({ length: counted.year - firstYear + 1 }, (_, i) => ({ year: firstYear + i, count: booksIn(`${firstYear + i}-`) })),
    now: period(counted.year), always: period(null),
  };
}

const filling = new WeakMap<Db, Set<number>>();
/** The pages of read books that nobody has opened lately, one book at a time while the reader reads on. */
export async function fillPages(db: Db, catalogue: Catalogue, readerId: number, pause = 1500) {
  const busy = filling.get(db) ?? new Set<number>();
  filling.set(db, busy);
  if (catalogue === noCatalogue || busy.has(readerId)) return;
  busy.add(readerId);
  try {
    const missing = db.select({ book: books }).from(readings).innerJoin(books, eq(books.id, readings.bookId)).where(and(eq(readings.readerId, readerId), eq(readings.status, "finished"), isNull(readings.pages), isNull(books.pages), isNull(books.aboutAt))).all();
    for (const { book } of missing) {
      await findAbout(db, catalogue, book);
      await new Promise((r) => { setTimeout(r, pause).unref(); });
    }
  } catch (e) { console.warn(`pages: ${(e as Error).message}`); } finally { busy.delete(readerId); }
}
