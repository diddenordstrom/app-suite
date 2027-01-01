/** Reading a book again: every time is kept, there is one rating and one line, and the earlier ratings are nobody else's. */
import { afterEach, describe, expect, it, vi } from "vitest";
import { club, everything, type Browser } from "./testing";
import type { BookPage, Club, Ending, Feed, GoalPage, Opened, SeriesPage, ShelfBook } from "../shared/api";

afterEach(() => { vi.useRealTimers(); });
const at = (day: string) => { vi.useFakeTimers({ toFake: ["Date"] }); vi.setSystemTime(new Date(`${day}T12:00:00Z`)); };

async function setup() {
  at("2026-03-01");
  const c = await club(["Vera", "Sixten"]);
  const [vera, sixten] = c.people;
  const { id: book } = await vera.post<{ id: number }>("/books", { title: "Grannen", author: "Ida Berg" });
  await vera.patch(`/books/${book}`, { chapters: 10 });
  await vera.post(`/books/${book}/progress`, { pos: 4 });
  at("2026-03-05");
  await vera.post(`/books/${book}/finish`);
  await vera.patch(`/books/${book}/reading`, { rating: 7, line: "Första raden." });
  return { ...c, vera, sixten, book, page: (b: Browser) => b.get<BookPage>(`/books/${book}`), all: (b: Browser) => everything(b, book, c.id) };
}

describe("reading a book again", () => {
  it("keeps each time with its dates, and updates the one rating and the one line", async () => {
    const { vera, sixten, book, page } = await setup();
    at("2027-01-02");
    await vera.post(`/books/${book}/again`);
    expect((await page(vera)).mine).toMatchObject({ status: "reading", pos: 0, startedOn: "2027-01-02", endedOn: null, rating: 7, line: "Första raden.", again: true, earlier: [{ endedOn: "2026-03-05", rating: 7 }] });
    // To the others it is still what she thinks.
    expect((await page(sixten)).verdicts).toMatchObject([{ status: "finished", rating: 7, line: "Första raden." }]);
    expect((await page(sixten)).all).toEqual({ rating: 7, count: 1 });
    await vera.post(`/books/${book}/progress`, { pos: 6 });
    at("2027-01-04");
    await vera.post(`/books/${book}/finish`);
    await vera.patch(`/books/${book}/reading`, { rating: 10, line: "Andra raden." });
    expect((await page(vera)).mine).toMatchObject({ status: "finished", rating: 10, line: "Andra raden.", endedOn: "2027-01-04", earlier: [{ endedOn: "2026-03-05", rating: 7 }] });
    // No average of one's own.
    expect((await page(sixten)).all).toEqual({ rating: 10, count: 1 });
    // The bars are this time's.
    expect(await vera.get<Ending>(`/books/${book}/ending`)).toMatchObject({ from: "2027-01-02", to: "2027-01-04", counts: [6, 0, 4], hidden: [] });
    expect(await vera.get<ShelfBook[]>("/shelf")).toHaveLength(1);
  });

  it("sends the earlier ratings to nobody but their reader", async () => {
    const { admin, vera, sixten, book, all } = await setup();
    await vera.put("/goals/2026", { target: 3 });
    const { id } = (await vera.get<{ clubs: { id: number }[] }>("/me")).clubs[0];
    await vera.put(`/goals/2026/clubs/${id}`, { shown: true });
    // The same book with and without the first rating: to everybody else there must be no difference.
    const answers = async (rating: number) => {
      at("2026-12-30");
      await vera.patch(`/books/${book}/reading`, { rating });
      await vera.post(`/books/${book}/again`);
      await vera.post(`/books/${book}/finish`);
      await vera.patch(`/books/${book}/reading`, { rating: 10 });
      const theirs = [];
      for (const b of [admin, sixten]) theirs.push(await all(b), await b.req("GET", "/goals/2026/of/2").then((r) => r.text()));
      const own = await all(vera);
      await vera.del(`/books/${book}/again`);
      return { theirs, own };
    };
    const [low, high] = [await answers(3), await answers(9)];
    expect(low.theirs).toEqual(high.theirs);
    expect(low.theirs[1]).toContain("Grannen");
    expect(low.own).not.toEqual(high.own);
    expect(low.theirs.join()).not.toContain("earlier\":[{");
  });

  it("keeps open what the end opened, also from slips written since", async () => {
    const { vera, sixten, book, page } = await setup();
    await sixten.post(`/books/${book}/progress`, { pos: 9 });
    await sixten.post(`/books/${book}/slips`, { text: "SENT", pos: 9 });
    await vera.post(`/books/${book}/again`);
    expect((await page(vera)).slips[0].text).toBe("SENT");
    await vera.post(`/books/${book}/progress`, { pos: 1 });
    expect((await page(vera)).slips[0].text).toBe("SENT");
    expect(await vera.post<Opened>(`/books/${book}/finish`)).toMatchObject({ count: 0 });
    // Hers are held back from him all the same.
    await vera.post(`/books/${book}/again`);
    await vera.post(`/books/${book}/slips`, { text: "SLUTET", pos: 10 });
    expect((await page(sixten)).slips.find((s) => s.pos === 10)?.text).toBeNull();
  });

  it("counts every time towards the goal, in the year it was", async () => {
    const { vera, book, id } = await setup();
    await vera.put(`/clubs/${id}/goal/2026`, { target: 5 });
    at("2026-06-01");
    await vera.post(`/books/${book}/again`);
    await vera.post(`/books/${book}/finish`);
    at("2027-01-10");
    await vera.post(`/books/${book}/again`);
    await vera.post(`/books/${book}/finish`);
    const ended = async (y: number) => (await vera.get<GoalPage>(`/goals/${y}`)).books.map((b) => b.endedOn);
    expect(await ended(2026)).toEqual(["2026-03-05", "2026-06-01"]);
    expect(await ended(2027)).toEqual(["2027-01-10"]);
    at("2026-12-30");
    expect((await vera.get<Club>(`/clubs/${id}`)).goal).toMatchObject({ count: 2 });
  });

  it("goes back to the last time when this one is put down or was a mistake", async () => {
    const { vera, sixten, book, page } = await setup();
    at("2026-05-01");
    await vera.post(`/books/${book}/again`);
    await vera.post(`/books/${book}/progress`, { pos: 3 });
    await vera.put(`/books/${book}/reading`, { status: "given_up", line: "Nej." });
    const first = { status: "finished", pos: 10, rating: 7, line: "Första raden.", endedOn: "2026-03-05", earlier: [] };
    expect((await page(vera)).mine).toMatchObject(first);
    expect((await page(sixten)).verdicts).toMatchObject([{ status: "finished", line: "Första raden." }]);
    await vera.post(`/books/${book}/again`);
    await vera.del(`/books/${book}/again`);
    expect((await page(vera)).mine).toMatchObject(first);
    await vera.del(`/books/${book}/again`, 409);
    // The one that was put down isn't forgotten.
    const { books } = await vera.get<{ books: { earlier: object[] }[] }>("/me/export");
    expect(books[0].earlier).toMatchObject([{ status: "given_up", started: "2026-05-01", ended: "2026-05-01", rating: null }]);
    // Saying that it wasn't finished shuts it, as before; wanting to read it would lose when it was.
    await vera.put(`/books/${book}/reading`, { status: "want" }, 409);
    await vera.put(`/books/${book}/reading`, { status: "reading" });
    expect((await page(vera)).mine).toMatchObject({ status: "reading", again: false });
    await vera.post(`/books/${book}/again`, {}, 409);
  });

  it("says in the talk that it was read again, and the line once", async () => {
    const { vera, sixten, book } = await setup();
    const said = async () => (await sixten.get<Feed>("/feed?scope=club")).items.map((i) => [i.again, i.text, i.rating]);
    at("2026-05-01");
    await vera.post(`/books/${book}/again`);
    expect(await said()).toEqual([[false, "Första raden.", 7]]);
    await vera.post(`/books/${book}/finish`);
    expect(await said()).toEqual([[true, "Första raden.", 7], [false, null, null]]);
    expect(new Set((await sixten.get<Feed>("/feed?scope=club")).items.map((i) => i.id)).size).toBe(2);
  });

  it("still counts as read in its series, and goes away with everything when it is taken off the shelf", async () => {
    const { vera, book, db } = await setup();
    const { id } = await vera.post<{ id: number }>("/series", { name: "Huset", parts: [{ bookId: book, num: 1 }] });
    await vera.post(`/books/${book}/again`);
    expect(await vera.get<SeriesPage>(`/series/${id}`)).toMatchObject({ read: 1, complete: true });
    await vera.del(`/books/${book}/reading`);
    expect(db.$client.prepare("select (select count(*) from past_readings) + (select count(*) from progress) n").get()).toEqual({ n: 0 });
  });
});
