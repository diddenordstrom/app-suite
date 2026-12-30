/** Books read long ago: about when, or nobody knows. */
import { describe, expect, it } from "vitest";
import { club } from "./testing";
import { today } from "./viewer";
import type { BookPage, Diary, Feed, Statistics } from "../shared/api";

const last = Number(today().slice(0, 4)) - 1;
async function setup() {
  const { people: [vera, sixten] } = await club(["Vera", "Sixten"]);
  const read = async (title: string, change: object, status = 200) => {
    const { id } = await vera.post<{ id: number }>("/books", { title, author: `${title} Berg` });
    await vera.post(`/books/${id}/finish`);
    await vera.patch(`/books/${id}/reading`, change, status);
    return id;
  };
  return { vera, sixten, read };
}

describe("when a book was finished", () => {
  it("can be a month or a year, which counts in the year and in no month that nobody said", async () => {
    const { vera, sixten, read } = await setup();
    const month = await read("Ett", { endedOn: `${last}-06-01`, endedAbout: "month" });
    const year = await read("Två", { endedOn: `${last}-01-01`, endedAbout: "year" });
    const now = await read("Tre", { endedOn: `${last + 1}-01-01`, endedAbout: "year" });
    expect((await vera.get<BookPage>(`/books/${month}`)).mine).toMatchObject({ endedOn: `${last}-06-01`, endedAbout: "month" });
    const { times, thisYear, total } = await vera.get<Diary>("/diary");
    expect([thisYear, total]).toEqual([1, 3]);
    expect(times.map((x) => [x.book.id, x.endedAbout])).toEqual([[now, "year"], [month, "month"], [year, "year"]]);
    const s = await vera.get<Statistics>("/statistics");
    expect(s.years.map((y) => y.count)).toEqual([2, 1]);
    expect(s.months.reduce((a, b) => a + b, 0)).toBe(0);
    // Filled in, and not news: it is as old as it was.
    const { items } = await sixten.get<Feed>("/feed?scope=club");
    expect(items.every((i) => i.at <= Date.parse(`${last + 1}-01-01T12:00:00Z`))).toBe(true);
  });
  it("can be left out, and set to a day again", async () => {
    const { vera, read } = await setup();
    const id = await read("Ett", { endedOn: null });
    const mine = async () => (await vera.get<BookPage>(`/books/${id}`)).mine;
    expect(await mine()).toMatchObject({ status: "finished", endedOn: null, endedAbout: null });
    await vera.patch(`/books/${id}/reading`, { endedOn: `${last}-03-01`, endedAbout: "month" });
    await vera.patch(`/books/${id}/reading`, { line: "Bra." });
    expect(await mine()).toMatchObject({ endedAbout: "month" });
    await vera.patch(`/books/${id}/reading`, { endedOn: `${last}-03-14` });
    expect(await mine()).toMatchObject({ endedOn: `${last}-03-14`, endedAbout: null });
  });
  it("follows the book when it is read again, and must be the first day of what is known", async () => {
    const { vera, read } = await setup();
    const id = await read("Ett", { endedOn: `${last}-01-01`, endedAbout: "year" });
    await vera.post(`/books/${id}/again`);
    expect((await vera.get<BookPage>(`/books/${id}`)).mine).toMatchObject({ endedOn: null, endedAbout: null, earlier: [{ endedOn: `${last}-01-01`, endedAbout: "year" }] });
    await vera.del(`/books/${id}/again`);
    expect((await vera.get<BookPage>(`/books/${id}`)).mine).toMatchObject({ endedAbout: "year" });
    for (const bad of [{ endedOn: `${last}-06-02`, endedAbout: "month" }, { endedOn: `${last}-06-01`, endedAbout: "year" }, { endedOn: `${last}-06-01`, endedAbout: "week" }, { endedOn: `${last + 2}-01-01`, endedAbout: "year" }]) await vera.patch(`/books/${id}/reading`, bad, 400);
  });
});
