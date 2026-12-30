/** Reading by the clock, days in a row, and the dog-ear. */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { eq } from "drizzle-orm";
import { books, listened, sittings } from "./db/schema";
import { club } from "./testing";
import { ringBells, rowsOf, weekOf } from "./today";
import type { BookPage, ReadDay, Statistics, Today } from "../shared/api";

let clock = 0;
const at = (iso: string) => { clock = Date.parse(iso); vi.useFakeTimers({ toFake: ["Date"] }); vi.setSystemTime(clock); };
const pass = (minutes: number) => { clock += minutes * 60_000; vi.setSystemTime(clock); };
// A Wednesday, seven in the evening in Sweden.
beforeEach(() => at("2027-01-13T18:00:00Z"));
afterEach(() => { vi.useRealTimers(); });

async function setup(pages: number | null = 600) {
  const c = await club(["Vera", "Sixten"]);
  const [vera, sixten] = c.people;
  const { id: book } = await vera.post<{ id: number }>("/books", { title: "Dune", author: "Frank Herbert" });
  c.db.update(books).set({ pages }).where(eq(books.id, book)).run();
  await vera.put(`/books/${book}/reading`, { status: "reading" });
  const readerId = (await vera.get<{ me: { id: number } }>("/me")).me.id;
  const EVERY = [0, 1, 2, 3, 4, 5, 6];
  return { ...c, vera, sixten, book, readerId, goal: (minutes = 30, days = EVERY, listens = true) => vera.put("/today/goal", { minutes, days, listens }), day: () => vera.get<Today>("/today"), mine: async () => (await vera.get<BookPage>(`/books/${book}`)).mine! };
}

describe("the clock", () => {
  it("runs on the server, stands still in a pause and adds up over the day", async () => {
    const { vera, book, goal, day } = await setup();
    await goal();
    expect(await day()).toMatchObject({ goal: { minutes: 30 }, seconds: 0, open: null, reading: [{ book: { title: "Dune" }, pages: 600 }] });
    await vera.post("/sitting", { bookId: book });
    pass(12);
    expect((await day()).open).toMatchObject({ seconds: 0, since: clock - 12 * 60_000, long: false });
    await vera.post("/sitting/pause");
    pass(60);
    expect((await day()).open).toMatchObject({ seconds: 720, since: null });
    await vera.post("/sitting", { bookId: book });
    pass(8);
    expect(await vera.post("/sitting/end")).toEqual({ over: false, bookId: book });
    expect(await day()).toMatchObject({ open: null, seconds: 1200, week: [{}, {}, {}, {}, {}, {}, { mark: "read" }] });
    await vera.post("/sitting", { bookId: book });
    pass(10);
    await vera.post("/sitting/end");
    expect((await day()).week.at(-1)).toEqual({ day: "2027-01-13", mark: "met" });
    await vera.post("/sitting/end", {}, 409);
  });
  it("belongs to the day it began, and takes one's word when it was forgotten", async () => {
    const { vera, book, day } = await setup();
    at("2027-01-13T22:30:00Z");
    await vera.post("/sitting", { bookId: book });
    pass(8 * 60);
    expect(await day()).toMatchObject({ open: { long: true }, seconds: 0 });
    for (const minutes of [0, 1441, "30"]) await vera.post("/sitting/end", { minutes }, 400);
    await vera.post("/sitting/end", { minutes: 40 });
    const { week, seconds } = await day();
    expect(seconds).toBe(0);
    expect(week.slice(-2)).toEqual([{ day: "2027-01-13", mark: "read" }, { day: "2027-01-14", mark: "none" }]);
  });
  it("can be thrown away, and another book ends the first", async () => {
    const { db, vera, book, day } = await setup();
    await vera.post("/sitting", { bookId: book });
    await vera.del("/sitting");
    expect((await day()).open).toBeNull();
    const { id: other } = await vera.post<{ id: number }>("/books", { title: "Stöld", author: "Ann" });
    await vera.post("/sitting", { bookId: book });
    pass(5);
    await vera.post("/sitting", { bookId: other });
    expect(db.select().from(sittings).all()).toMatchObject([{ bookId: book, seconds: 300 }, { bookId: other, endedAt: null }]);
    expect((await day()).open!.place!.book.title).toBe("Stöld");
    await vera.post("/sitting", { bookId: 999 }, 404);
  });
  it("is nobody else's", async () => {
    const { vera, sixten, book, goal } = await setup();
    await goal();
    await vera.post("/sitting", { bookId: book });
    pass(31);
    await vera.post("/sitting/end");
    expect(await sixten.get("/today")).toMatchObject({ goal: null, seconds: 0, open: null, streak: 0, last: null });
    const said = async () => JSON.stringify(await Promise.all([`/books/${book}`, "/home", "/feed", "/shelf"].map((p) => sixten.get(p))));
    const before = await said();
    await vera.put("/today/goal", { minutes: 77, days: [1] });
    expect(await said()).toBe(before);
    await sixten.post("/sitting/1/undo", {}, 404);
  });
});

describe("days in a row", () => {
  const read = (...days: number[]) => new Set(days.map((d) => `2027-01-${String(d).padStart(2, "0")}`));
  it("counts every day with some reading, and today only when it is over", () => {
    expect(rowsOf(read(10, 11, 12), () => false, "2027-01-13")).toEqual({ streak: 3, longest: { days: 3, until: "2027-01-12" } });
    expect(rowsOf(read(10, 11, 12, 13), () => false, "2027-01-13").streak).toBe(4);
    expect(rowsOf(read(1, 2, 3, 4, 8, 11), () => false, "2027-01-13")).toEqual({ streak: 0, longest: { days: 4, until: "2027-01-04" } });
    expect(rowsOf(new Set(), () => false, "2027-01-13").streak).toBe(0);
  });
  it("lets a day off be, and counts it when something was read", () => {
    const off = (day: string) => day === "2027-01-10" || day === "2027-01-11";
    expect(rowsOf(read(8, 9, 12), off, "2027-01-13").streak).toBe(3);
    expect(rowsOf(read(8, 9, 10, 12), off, "2027-01-13").streak).toBe(4);
  });
  it("goes on when little was read, or only the bookmark was moved", async () => {
    const { vera, book, goal, day } = await setup();
    await goal(30, [0, 1, 2, 3, 4]);
    await vera.post("/sitting", { bookId: book }); pass(35); await vera.post("/sitting/end");
    pass(24 * 60);
    await vera.post("/sitting", { bookId: book }); pass(2); await vera.post("/sitting/end");
    pass(24 * 60);
    await vera.post(`/books/${book}/progress`, { pos: 9 });
    expect(await day()).toMatchObject({ streak: 3 });
    expect((await day()).week.slice(-3).map((d) => d.mark)).toEqual(["met", "read", "read"]);
    // Saturday and Sunday are off, and Monday isn't over.
    pass(3 * 24 * 60);
    expect((await day()).streak).toBe(3);
    expect((await day()).week.slice(-3).map((d) => d.mark)).toEqual(["off", "off", "none"]);
    pass(24 * 60);
    expect((await day()).streak).toBe(0);
  });
  it("keeps the colour a day had when the goal is changed", async () => {
    const { vera, book, goal, day } = await setup();
    await goal(30);
    await vera.post("/sitting", { bookId: book }); pass(35); await vera.post("/sitting/end");
    pass(24 * 60);
    await goal(60);
    await vera.post("/sitting", { bookId: book }); pass(35); await vera.post("/sitting/end");
    expect((await day()).week.slice(-2).map((d) => d.mark)).toEqual(["met", "read"]);
  });
  it("takes a sensible goal", async () => {
    const { vera, goal, day } = await setup();
    await goal(45, [6, 0, 0]);
    expect((await day()).goal).toEqual({ minutes: 45, days: [0, 6], listens: true });
    for (const bad of [{ minutes: 0, days: [1] }, { minutes: 601, days: [1] }, { minutes: 30, days: [] }, { minutes: 30, days: [7] }]) await vera.put("/today/goal", bad, 400);
    await vera.del("/today/goal");
    expect((await day()).goal).toBeNull();
  });
});

describe("the dog-ear", () => {
  it("is where one stopped, and moves the bookmark by the page", async () => {
    const { vera, book, mine, day } = await setup();
    await vera.post("/sitting", { bookId: book });
    pass(60);
    expect(await vera.post("/sitting/end", { page: 214 })).toEqual({ over: false, bookId: book });
    expect(await mine()).toMatchObject({ page: 214, byPage: true, pos: 35 });
    // By percent afterwards, the page is about there.
    await vera.post(`/books/${book}/progress`, { pos: 50 });
    expect(await mine()).toMatchObject({ page: 300, byPage: false });
    expect((await day()).last).toMatchObject({ place: { book: { title: "Dune" } } });
  });
  it("can be taken back, with the clock paused as it was", async () => {
    const { vera, book, mine, day } = await setup();
    await vera.post(`/books/${book}/page`, { page: 100 });
    await vera.post("/sitting", { bookId: book });
    pass(20);
    await vera.post("/sitting/end", { page: 500 });
    const { last } = await day();
    await vera.post(`/sitting/${last!.id}/undo`);
    expect(await mine()).toMatchObject({ page: 100, pos: 16 });
    expect((await day()).open).toMatchObject({ seconds: 1200, since: null });
    await vera.post("/sitting/end", { page: 140 });
    pass(16);
    await vera.post(`/sitting/${last!.id}/undo`, {}, 409);
    expect((await day()).last).toBeNull();
  });
  it("opens no chapter too early, and none that was finished is shut by a page that agrees", async () => {
    const { vera, book, mine } = await setup();
    await vera.patch(`/books/${book}`, { chapters: 40 });
    // A third of the way is chapter 13 at the most, and surely 11.
    await vera.post(`/books/${book}/page`, { page: 200 });
    expect((await mine()).pos).toBe(11);
    await vera.post(`/books/${book}/progress`, { pos: 13 });
    await vera.post(`/books/${book}/page`, { page: 201 });
    expect((await mine()).pos).toBe(13);
    await vera.post(`/books/${book}/page`, { page: 60 });
    expect((await mine()).pos).toBe(2);
    expect(await vera.post(`/books/${book}/page`, { page: 599 })).toMatchObject({ over: false });
    expect((await mine()).pos).toBeLessThan(40);
    expect(await vera.post(`/books/${book}/page`, { page: 600 })).toEqual({ pos: 40, over: true });
  });
  it("needs to know how many there are, and takes the reader's word for their own copy", async () => {
    const { vera, book, mine } = await setup(null);
    await vera.post(`/books/${book}/page`, { page: 50 }, 400);
    await vera.post(`/books/${book}/page`, { page: 50, pages: 200 });
    expect(await mine()).toMatchObject({ page: 50, pages: 200, pos: 25 });
    await vera.post(`/books/${book}/page`, { page: 201 }, 400);
  });
});

describe("the statistics", () => {
  it("has the days, the weeks, the books and the pace", async () => {
    const { vera, book, goal } = await setup();
    expect((await vera.get<Statistics>("/statistics")).habit).toBeNull();
    await goal();
    await vera.post(`/books/${book}/page`, { page: 100 });
    await vera.post("/sitting", { bookId: book });
    pass(60);
    await vera.post("/sitting/end", { page: 150 });
    const { habit } = await vera.get<Statistics>("/statistics");
    expect(habit).toMatchObject({ streak: 1, longest: { days: 1 }, pace: 50, books: [{ book: { title: "Dune" }, minutes: 60 }] });
    expect(habit!.month).toHaveLength(13);
    expect(habit!.month.at(-1)).toEqual({ day: "2027-01-13", mark: "met", minutes: 60 });
    expect(habit!.weeks.map((w) => w.week)).toEqual([48, 49, 50, 51, 52, 53, 1, 2]);
    expect(habit!.weeks.at(-1)!.minutes).toBe(60);
  });
  it("counts what was listened to, but not twice when the clock was running", async () => {
    const { db, vera, book, readerId, goal, day } = await setup();
    await goal();
    await vera.post("/sitting", { bookId: book });
    pass(20);
    await vera.post("/sitting/end");
    // Half an hour that began ten minutes before the clock stopped.
    db.insert(listened).values({ readerId, sessionId: "a", bookId: book, day: "2027-01-13", startedAt: clock - 10 * 60_000, updatedAt: clock + 20 * 60_000, seconds: 1800 }).run();
    expect((await day()).seconds).toBe((20 + 20) * 60);
    await goal(30, [0, 1, 2, 3, 4, 5, 6], false);
    expect((await day()).seconds).toBe(20 * 60);
  });
  it("numbers weeks as a Swedish calendar", () => {
    expect(["2026-12-28", "2027-01-03", "2027-01-04", "2025-12-29", "2024-12-30"].map(weekOf)).toEqual([53, 53, 1, 1, 1]);
  });
});

describe("without the clock", () => {
  it("writes down what was read, today and before, and mends the row", async () => {
    const { vera, book, goal, day } = await setup();
    await goal(30);
    await vera.post("/times", { day: "2027-01-11", minutes: 20, bookId: book });
    await vera.post("/times", { day: "2027-01-13", minutes: 150, bookId: book });
    expect(await day()).toMatchObject({ streak: 1, seconds: 9000 });
    const { id } = await vera.post<{ id: number }>("/times", { day: "2027-01-12", minutes: 10 });
    expect((await day()).streak).toBe(3);
    await vera.patch(`/times/${id}`, { minutes: 45, bookId: book });
    expect((await day()).week.slice(-3).map((d) => d.mark)).toEqual(["read", "met", "met"]);
    expect(await vera.get<ReadDay>("/times/2027-01-12")).toEqual({ day: "2027-01-12", times: [{ id, bookId: book, title: "Dune", minutes: 45 }], heard: [], books: [{ id: book, title: "Dune", page: 0, pages: 600, reading: true }] });
    await vera.del(`/times/${id}`);
    expect((await day()).streak).toBe(1);
  });
  it("leaves the bookmark, and is taken back whole", async () => {
    const { vera, book, day, mine } = await setup();
    await vera.post("/books/" + book + "/page", { page: 100 });
    await vera.post("/times", { day: "2027-01-13", minutes: 30, bookId: book });
    expect((await mine()).page).toBe(100);
    await vera.post(`/sitting/${(await day()).last!.id}/undo`);
    expect(await day()).toMatchObject({ open: null, seconds: 0, last: null });
    // Yesterday's isn't something for the front page.
    await vera.post("/times", { day: "2027-01-12", minutes: 30, bookId: book });
    expect((await day()).last).toBeNull();
  });
  it("puts a time right that the clock took, but not one that is open", async () => {
    const { vera, book, day } = await setup();
    await vera.post("/sitting", { bookId: book });
    pass(5);
    expect((await vera.get<ReadDay>("/times/2027-01-13")).times).toEqual([]);
    await vera.patch("/times/1", { minutes: 20, bookId: book }, 404);
    await vera.del("/times/1", 404);
    await vera.post("/sitting/end");
    await vera.patch("/times/1", { minutes: 125, bookId: null });
    expect((await day()).seconds).toBe(7500);
  });
  it("takes only one's own books and times, and days that can be", async () => {
    const { vera, sixten, book } = await setup();
    for (const body of [{ day: "2027-01-14", minutes: 5 }, { day: "2027-02-30", minutes: 5 }, { day: "1999-12-31", minutes: 5 }, { day: "x", minutes: 5 }, { day: "2027-01-13", minutes: 0 }, { day: "2027-01-13", minutes: 1441 }]) await vera.post("/times", body, 400);
    await vera.get("/times/2026-02-29", 400);
    await sixten.post("/times", { day: "2027-01-13", minutes: 5, bookId: book }, 404);
    const { id } = await vera.post<{ id: number }>("/times", { day: "2027-01-13", minutes: 1000, bookId: book });
    await vera.post("/times", { day: "2027-01-13", minutes: 441, bookId: book }, 400);
    await vera.patch(`/times/${id}`, { minutes: 1440, bookId: book });
    await sixten.patch(`/times/${id}`, { minutes: 5 }, 404);
    await sixten.del(`/times/${id}`, 404);
    expect((await sixten.get<ReadDay>("/times/2027-01-13")).times).toEqual([]);
  });
});

describe("the pace", () => {
  it("is one's own in the book, from twenty minutes on, and says what is left", async () => {
    const { vera, book, goal, day } = await setup();
    await goal(30);
    await vera.post("/sitting", { bookId: book }); pass(10); await vera.post("/sitting/end", { page: 20 });
    expect((await day()).reading[0].ahead).toBeNull();
    await vera.post("/sitting", { bookId: book }); pass(20); await vera.post("/sitting/end", { page: 60 });
    expect((await day()).reading[0].ahead).toEqual({ pages: 540, perHour: 120 });
  });
  it("counts what was read without the clock, when the page is said, and takes the bookmark back with it", async () => {
    const { vera, book, day, mine } = await setup();
    await vera.post("/times", { day: "2027-01-12", minutes: 60, bookId: book, page: 60 }, 400);
    await vera.post("/times", { day: "2027-01-13", minutes: 60, page: 60 }, 400);
    expect(await vera.post("/times", { day: "2027-01-13", minutes: 60, bookId: book, page: 60 })).toMatchObject({ over: false });
    expect((await day()).reading[0]).toMatchObject({ page: 60, ahead: { pages: 540, perHour: 60 } });
    await vera.post(`/sitting/${(await day()).last!.id}/undo`);
    expect((await mine()).page).not.toBe(60);
    expect(await day()).toMatchObject({ seconds: 0, open: null });
    expect(await vera.post("/times", { day: "2027-01-13", minutes: 60, bookId: book, page: 600 })).toMatchObject({ over: true });
  });
  it("isn't fooled by a jump to where one already was", async () => {
    const { vera, book, day } = await setup();
    await vera.post("/times", { day: "2027-01-13", minutes: 30, bookId: book, page: 300 });
    expect((await day()).reading[0].ahead).toBeNull();
  });
});

describe("a slip while the clock runs", () => {
  it("moves the bookmark on the way without making the pace shorter", async () => {
    const { vera, book, day } = await setup();
    await vera.post("/sitting", { bookId: book }); pass(20);
    await vera.post(`/books/${book}/page`, { page: 30 });
    await vera.post(`/books/${book}/slips`, { text: "Hm.", pos: (await vera.get<BookPage>(`/books/${book}`)).mine!.pos });
    expect((await day()).open).toMatchObject({ long: false });
    pass(10);
    await vera.post("/sitting/end", { page: 60 });
    expect((await day()).reading[0].ahead).toEqual({ pages: 540, perHour: 120 });
  });
});

describe("being told", () => {
  interface Told { to: number; title: string; body: string; url?: string }
  const phone = () => { const told: Told[] = []; return { told, push: { sendTo: async (to: number, m: unknown) => { const { title, body, url } = (m as (l: string) => Told)("sv"); told.push({ to, title, body, url }); return { sent: 1, removed: 0, failed: 0 }; } } as never }; };
  it("says once when the day's goal is reached, and only if one asked", async () => {
    const { vera, book, goal, db, readerId, day } = await setup();
    const { told, push } = phone();
    await goal(30);
    await vera.post("/sitting/ring", { what: "goal" }, 409);
    await vera.post("/times", { day: "2027-01-13", minutes: 10, bookId: book });
    await vera.post("/sitting", { bookId: book }); pass(25);
    await ringBells(db, push);
    await vera.post("/sitting/end");
    expect(told).toEqual([]);
    await goal(60);
    await vera.post("/sitting", { bookId: book });
    await vera.post("/sitting/ring", { what: "goal" });
    expect((await day()).open!.ring).toEqual({ what: "goal" });
    pass(24); await ringBells(db, push);
    expect(told).toEqual([]);
    pass(1); await ringBells(db, push); await ringBells(db, push);
    expect(told).toEqual([{ to: readerId, title: "Dina 60 minuter har gått", body: "Läsmålet är nått. Vik ett hundöra, eller läs vidare.", url: "/las" }]);
    await vera.post("/sitting/ring", { what: "goal" }, 409);
  });
  it("has a timer that stands still in a pause and can be taken back", async () => {
    const { vera, book, db, day } = await setup();
    const { told, push } = phone();
    await vera.post("/sitting", { bookId: book }); pass(5);
    await vera.post("/sitting/ring", { what: "timer", minutes: 20 });
    expect((await day()).open!.ring).toEqual({ what: "timer", at: 1500, minutes: 20 });
    pass(15); await vera.post("/sitting/pause"); pass(60);
    await ringBells(db, push);
    expect(told).toEqual([]);
    await vera.post("/sitting", { bookId: book }); pass(5); await ringBells(db, push);
    expect(told).toMatchObject([{ title: "Dina 20 minuter har gått", body: "Så länge ville du läsa. Vik ett hundöra, eller läs vidare." }]);
    await vera.post("/sitting/ring", { what: "timer", minutes: 5 });
    await vera.post("/sitting/ring", { what: null });
    pass(10); await ringBells(db, push);
    expect(told).toHaveLength(1);
    for (const bad of [{ what: "timer" }, { what: "timer", minutes: 0 }, { what: "timer", minutes: 601 }, { what: "x" }]) await vera.post("/sitting/ring", bad, 400);
  });
  it("keeps quiet about what was long ago, as after the server was away", async () => {
    const { vera, book, db } = await setup();
    const { told, push } = phone();
    await vera.post("/sitting", { bookId: book });
    await vera.post("/sitting/ring", { what: "timer", minutes: 10 });
    pass(45); await ringBells(db, push);
    expect(told).toEqual([]);
  });
  it("knows a reader's phones, and nobody else's", async () => {
    const { vera, sixten, app } = await setup();
    const { anon } = await import("./testing");
    const at = { endpoint: "https://push.example.com/1", keys: { p256dh: "p".repeat(20), auth: "a".repeat(10) }, lang: "sv" };
    expect(await vera.get("/push")).toMatchObject({ enabled: true, devices: 0 });
    await vera.post("/push/subscriptions", at);
    expect(await vera.get("/push")).toMatchObject({ devices: 1 });
    expect(await sixten.get("/push")).toMatchObject({ devices: 0 });
    await anon(app).get("/push", 401);
    await vera.del("/me");
    expect(await sixten.get("/push")).toMatchObject({ devices: 0 });
  });
});
