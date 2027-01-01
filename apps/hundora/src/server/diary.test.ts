import { describe, expect, it } from "vitest";
import { club, everything } from "./testing";
import { thisYear } from "./goals";
import type { Diary, Liked, Numbers } from "../shared/api";

const YEAR = thisYear();
async function setup() {
  const c = await club(["Vera", "Sixten", "Tove"]);
  const [vera, sixten, tove] = c.people;
  const add = async (title: string) => (await vera.post<{ id: number }>("/books", { title, author: "Ida Berg" })).id;
  return { ...c, vera, sixten, tove, add };
}

describe("the numbers and the diary", () => {
  it("counts a book once and every time in the diary", async () => {
    const { vera, sixten, add } = await setup();
    expect(await vera.get("/numbers")).toEqual({ year: YEAR, thisYear: 0, total: 0, times: 0, want: 0, lists: 0, hearts: 0 });
    const [once, twice, down, want] = [await add("Ett"), await add("Två"), await add("Tre"), await add("Fyra")];
    await vera.post(`/books/${once}/finish`);
    await vera.patch(`/books/${once}/reading`, { endedOn: `${YEAR - 1}-05-02` });
    await vera.post(`/books/${twice}/finish`);
    await vera.patch(`/books/${twice}/reading`, { endedOn: `${YEAR}-01-01`, rating: 6 });
    await vera.post(`/books/${twice}/again`);
    // While it is read again it is still a book that has been read.
    expect(await vera.get<Numbers>("/numbers")).toMatchObject({ thisYear: 1, total: 2, times: 2 });
    await vera.post(`/books/${twice}/finish`);
    await vera.patch(`/books/${twice}/reading`, { rating: 9 });
    await vera.put(`/books/${down}/reading`, { status: "given_up" });
    await vera.put(`/books/${want}/reading`, { status: "want" });
    await vera.post("/lists", { title: "Hemma", see: "me" });
    expect(await vera.get("/numbers")).toEqual({ year: YEAR, thisYear: 1, total: 2, times: 3, want: 1, lists: 1, hearts: 0 });
    const diary = await vera.get<Diary>("/diary");
    expect(diary).toMatchObject({ thisYear: 1, total: 2 });
    expect(diary.times.map((x) => [x.book.title, x.nth, x.rating])).toEqual([["Två", 2, 9], ["Två", 1, 6], ["Ett", 1, null]]);
    // Nobody else's.
    expect((await sixten.get<Diary>("/diary")).times).toEqual([]);
  });

  it("puts a time nobody knows the day of last, and counts the book", async () => {
    const { vera, add } = await setup();
    const id = await add("Ett");
    await vera.post("/import/goodreads", { csv: `Title,Author,My Rating,Date Read,Exclusive Shelf,Read Count\nKallocain,Karin Boye,4,,read,2\n` });
    await vera.post(`/books/${id}/finish`);
    const diary = await vera.get<Diary>("/diary");
    expect(diary.times.map((x) => [x.book.title, x.endedOn === null])).toEqual([["Ett", false], ["Kallocain", true], ["Kallocain", true]]);
    expect(diary).toMatchObject({ thisYear: 1, total: 2 });
  });
});

describe("the hearts one got", () => {
  it("says how many a line has, to its writer only", async () => {
    const { vera, sixten, tove, add, id: clubId } = await setup();
    const book = await add("Ett");
    await vera.post(`/books/${book}/finish`);
    await vera.patch(`/books/${book}/reading`, { line: "HISSEN", lineSpoils: true });
    const vid = (await vera.get<{ me: { id: number } }>("/me")).me.id;
    await tove.post(`/books/${book}/finish`);
    await tove.put(`/books/${book}/lines/${vid}/heart`, { on: true });
    expect(await vera.get<Liked[]>("/hearts")).toMatchObject([{ line: "HISSEN", hearts: 1, book: { title: "Ett" } }]);
    expect((await vera.get<Numbers>("/numbers")).hearts).toBe(1);
    expect(await tove.get("/hearts")).toEqual([]);
    expect(await everything(sixten, book, clubId)).not.toContain("HISSEN");
    // The hearts were for what it said.
    await vera.patch(`/books/${book}/reading`, { line: "En annan" });
    expect(await vera.get("/hearts")).toEqual([]);
  });
});
