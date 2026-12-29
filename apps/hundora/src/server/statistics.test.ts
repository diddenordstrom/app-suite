import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { eq } from "drizzle-orm";
import { noCatalogue, pagesOf, type AboutBook } from "./catalogue";
import { books, pastReadings, progress, readings } from "./db/schema";
import { recordsOf } from "./marc";
import { club } from "./testing";
import type { BookPage, Statistics } from "../shared/api";

beforeEach(() => { vi.useFakeTimers({ toFake: ["Date"] }); vi.setSystemTime(new Date("2027-06-15T12:00:00Z")); });
afterEach(() => { vi.useRealTimers(); vi.restoreAllMocks(); });

async function setup(over: Parameters<typeof club>[1] = {}) {
  const c = await club(["Vera", "Sixten"], over);
  const [vera, sixten] = c.people;
  const readerId = (await vera.get<{ me: { id: number } }>("/me")).me.id;
  const read = async (title: string, from: string | null, to: string | null, more: Partial<typeof readings.$inferInsert> = {}, book: Partial<typeof books.$inferInsert> = {}) => {
    const { id } = await vera.post<{ id: number }>("/books", { title, author: "Ida Berg" });
    c.db.update(books).set({ title, ...book }).where(eq(books.id, id)).run();
    c.db.insert(readings).values({ readerId, bookId: id, status: "finished", startedOn: from, endedOn: to, updatedAt: 1, ...more }).run();
    return id;
  };
  return { ...c, vera, sixten, readerId, read, stats: () => vera.get<Statistics>("/statistics") };
}

describe("the statistics", () => {
  it("has nothing to say about nothing", async () => {
    const { stats } = await setup();
    const s = await stats();
    expect(s).toMatchObject({ year: 2027, thisYear: 0, total: 0, years: [{ year: 2027, count: 0 }] });
    expect(s.now).toEqual({ finished: 0, putDown: 0, days: null, atOnce: null, pages: null, ratings: null, weekdays: null, stamps: [], decades: null, authors: [], again: [] });
  });

  it("counts days, the first and the last included, and keeps the years apart", async () => {
    const { read, stats } = await setup();
    await read("Kort", "2027-02-01", "2027-02-01");
    await read("Lång", "2027-03-01", "2027-03-30");
    await read("Mitt", "2027-05-01", "2027-05-10");
    await read("Förra året", "2026-12-01", "2026-12-31");
    await read("Över nyår", "2026-12-30", "2027-01-02");
    await read("Utan början", null, "2027-04-01");
    await read("Utan dag", null, null);
    const s = await stats();
    expect(s.now.days!.each.map((e) => [e.book.title, e.days])).toEqual([["Kort", 1], ["Över nyår", 4], ["Mitt", 10], ["Lång", 30]]);
    expect(s.now.days!.middle).toBe(7);
    expect(s.now.finished).toBe(5);
    expect(s.always.finished).toBe(7);
    expect(s.months).toEqual([1, 1, 1, 1, 1, 0, 0, 0, 0, 0, 0, 0]);
    expect(s.years).toEqual([{ year: 2026, count: 1 }, { year: 2027, count: 5 }]);
    // The one across the new year is open on two days of this one.
    expect(s.now.atOnce!.spans[0]).toMatchObject({ from: "2027-01-01", to: "2027-01-02" });
  });

  it("knows how many were open at once, those that are open now and were put down too", async () => {
    const { read, stats } = await setup();
    await read("A", "2027-06-01", "2027-06-04");
    await read("B", "2027-06-03", "2027-06-06", { status: "given_up" });
    await read("C", "2027-06-14", null, { status: "reading" });
    await read("D", null, null, { status: "want" });
    const { now } = await stats();
    // 1-2 June one, 3-4 two, 5-6 one, 14-15 one.
    expect(now.atOnce).toMatchObject({ most: 2, on: "2027-06-03", share: [6, 2], mean: 10 / 8 });
    expect([now.finished, now.putDown]).toEqual([1, 1]);
  });

  it("counts every time for the pages and each book once for the rest", async () => {
    const { db, readerId, read, stats, vera, sixten } = await setup();
    const id = await read("Tunn", "2027-02-01", "2027-02-02", { nth: 2, rating: 9, stamps: [{ key: "cried" }, { text: "Åh", spoils: true }] }, { pages: 100, year: 1905 });
    db.insert(pastReadings).values({ readerId, bookId: id, nth: 1, status: "finished", endedOn: "2020-01-01", rating: 2 }).run();
    await read("Tjock", "2027-03-01", "2027-03-02", { rating: 6, stamps: [{ key: "cried" }] }, { pages: 500, year: 2021 });
    await read("Okänd", null, "2027-03-05");
    const s = await stats();
    expect(s.now.pages).toMatchObject({ total: 600, known: 2, times: 3, thin: { pages: 100 }, thick: { pages: 500, book: { title: "Tjock" } } });
    expect(s.always.pages).toMatchObject({ total: 700, known: 3, times: 4 });
    expect(s.now.ratings).toEqual({ mean: 7.5, counts: [0, 0, 0, 0, 0, 1, 0, 0, 1, 0] });
    expect(s.now.stamps).toEqual([{ stamp: { key: "cried" }, count: 2 }, { stamp: { text: "Åh", spoils: true }, count: 1 }]);
    expect(s.now.decades).toMatchObject({ from: 1900, counts: [1, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 1], oldest: { title: "Tunn" }, newest: { title: "Tjock" } });
    expect(s.now.authors).toEqual([{ author: "Ida Berg", count: 3 }]);
    expect(s.now.again).toEqual([]);
    expect(s.always.again).toMatchObject([{ book: { title: "Tunn" }, times: 2 }]);
    // One's own copy has another number, and nobody else is told.
    await vera.put(`/books/${id}/pages`, { pages: 140 });
    expect((await stats()).now.pages).toMatchObject({ total: 640, thin: { pages: 140 } });
    expect((await vera.get<BookPage>(`/books/${id}`)).mine!.pages).toBe(140);
    expect((await sixten.get(`/books/${id}/about`))).toMatchObject({ pages: 100 });
    for (const pages of [0, 10_000, "9", 1.5]) await vera.put(`/books/${id}/pages`, { pages }, 400);
    await vera.put(`/books/${id}/pages`, { pages: null });
    expect((await stats()).now.pages).toMatchObject({ total: 600 });
    await sixten.put(`/books/${id}/pages`, { pages: 3 }, 409);
    expect((await sixten.get<Statistics>("/statistics")).total).toBe(0);
  });

  it("counts a day once for its weekday, however many books were moved", async () => {
    const { db, readerId, read, stats } = await setup();
    const ids = [await read("A", null, null), await read("B", null, null)];
    // A Sunday with two, and a Monday.
    for (const [bookId, day] of [[ids[0], "2027-06-13"], [ids[1], "2027-06-13"], [ids[0], "2027-06-14"]] as const) db.insert(progress).values({ readerId, bookId, day, pos: 1 }).run();
    expect((await stats()).now.weekdays).toEqual([1, 0, 0, 0, 0, 0, 1]);
  });

  it("looks up the pages of what has been read, one by one", async () => {
    const aboutOf = vi.fn(async (): Promise<AboutBook> => ({ blurb: "", from: null, original: null, pages: 321 }));
    const { db, read, stats } = await setup({ catalogue: { ...noCatalogue, aboutOf } });
    await read("A", null, "2027-01-01");
    db.update(books).set({ aboutAt: null, pages: null }).run();
    aboutOf.mockClear();
    expect((await stats()).now.pages).toBeNull();
    await vi.waitFor(async () => expect((await stats()).now.pages).toMatchObject({ total: 321, known: 1 }));
    expect(aboutOf).toHaveBeenCalledTimes(1);
  });
});

it("takes the middle of the editions' pages, without the large print", () => {
  const record = (pages: string, note = "") => `<record><datafield ind1=" " ind2=" " tag="300"><subfield code="a">${pages}</subfield></datafield><datafield ind1=" " ind2=" " tag="250"><subfield code="a">${note}</subfield></datafield></record>`;
  const of = (...r: string[]) => pagesOf(recordsOf(r.join("")));
  expect(of(record("303 s."), record("440, [1] sidor"), record("[318] s"), record("934 s.", "Storstil"), record("1 CD"), record("8 s."))).toBe(318);
  expect(of(record("300 s."), record("401 p."))).toBe(351);
  expect(of(record("2 volymer"))).toBeNull();
});
