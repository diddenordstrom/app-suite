/**
 * The promise of the app: what a reader hasn't come to is never sent to their phone. These tests look for the text in
 * everything the server answers, not only where it is expected.
 */
import { afterEach, describe, expect, it, vi } from "vitest";
import { maySeeLine, maySeeSlip, reached } from "./hold";
import { club, type Browser } from "./testing";
import { today } from "./viewer";
import type { BookPage, Ending, ListPage, Lists, Opened, Slip } from "../shared/api";

afterEach(() => { vi.useRealTimers(); });

describe("the rule", () => {
  const slip = (pos: number, folded = false, readerId = 2) => ({ pos, folded, readerId });
  it("goes by finished chapters", () => {
    expect(maySeeSlip(slip(6), 1, { pos: 6, finished: false })).toBe(true);
    expect(maySeeSlip(slip(7), 1, { pos: 6, finished: false })).toBe(false);
    expect(maySeeSlip(slip(7), 2, { pos: 6, finished: false })).toBe(true);
    expect(maySeeSlip(slip(40), 1, { pos: 38, finished: true })).toBe(true);
  });
  it("keeps a folded slip from everybody until they have finished, its writer too", () => {
    expect(maySeeSlip(slip(1, true), 2, { pos: 30, finished: false })).toBe(false);
    expect(maySeeSlip(slip(1, true), 1, { pos: 30, finished: false })).toBe(false);
    expect(maySeeSlip(slip(1, true), 2, { pos: 38, finished: true })).toBe(true);
  });
  it("counts wanting to read as not having started", () => {
    expect(reached({ status: "want", pos: 12 })).toEqual({ pos: 0, finished: false });
    expect(reached(undefined)).toEqual({ pos: 0, finished: false });
    expect(reached({ status: "given_up", pos: 12 })).toEqual({ pos: 12, finished: false });
  });
  it("folds a line that gives the end away, except for its writer", () => {
    expect(maySeeLine({ readerId: 2, lineSpoils: true }, 1, { finished: false })).toBe(false);
    expect(maySeeLine({ readerId: 2, lineSpoils: true }, 2, { finished: false })).toBe(true);
    expect(maySeeLine({ readerId: 2, lineSpoils: true }, 1, { finished: true })).toBe(true);
    expect(maySeeLine({ readerId: 2, lineSpoils: false }, 1, { finished: false })).toBe(true);
  });
});

/** Everything a phone can ask for about a book and what is said of it. */
async function everything(b: Browser, book: number, clubId: number) {
  const paths = [`/books/${book}`, `/books/${book}/ending`, `/clubs/${clubId}`, "/home", "/feed?scope=club", "/feed?scope=all", "/shelf", "/me", "/me/export", "/books/search?q=grannen"];
  const { mine, clubs, all } = await b.get<Lists>("/lists");
  paths.push(...[...mine, ...clubs, ...all].map((l) => `/lists/${l.id}`), `/lists?book=${book}`, "/goals", `/goals/${today().slice(0, 4)}`);
  const { series } = await b.get<BookPage>(`/books/${book}`);
  if (series) paths.push(`/series/${series.id}`);
  return (await Promise.all(paths.map(async (p) => {
    const r = await b.req("GET", p);
    // The ending answers only for someone who has finished, and a club only for its members; the rest always.
    if (!/ending|clubs/.test(p)) expect(r.status, p).toBe(200);
    return r.text();
  }))).join("\n");
}

async function setup(chapters: number | null = 38) {
  const c = await club(["Vera", "Sixten"]);
  const [vera, sixten] = c.people;
  const { id: book } = await vera.post<{ id: number }>("/books", { title: "Grannen", author: "Ida Berg" });
  if (chapters) await vera.patch(`/books/${book}`, { chapters });
  await vera.post("/series", { name: "Huset", parts: [{ bookId: book, num: 1 }] });
  return { ...c, vera, sixten, book, page: (b: Browser) => b.get<BookPage>(`/books/${book}`), all: (b: Browser) => everything(b, book, c.id) };
}

describe("what the server sends", () => {
  it("holds a slip back until the reader has finished its chapter", async () => {
    const { vera, sixten, book, page, all } = await setup();
    await vera.post(`/books/${book}/progress`, { pos: 7 });
    await vera.post(`/books/${book}/slips`, { text: "HISSEN", pos: 7 });

    // Not started, and then right before it.
    expect(await all(sixten)).not.toContain("HISSEN");
    await sixten.post(`/books/${book}/progress`, { pos: 6 });
    expect(await all(sixten)).not.toContain("HISSEN");
    expect((await page(sixten)).slips).toMatchObject([{ by: { name: "Vera" }, pos: 7, text: null, folded: false, mine: false }]);

    await sixten.post(`/books/${book}/progress`, { pos: 7 });
    expect((await page(sixten)).slips[0].text).toBe("HISSEN");
    // Going back shuts it again.
    await sixten.post(`/books/${book}/progress`, { pos: 3 });
    expect(await all(sixten)).not.toContain("HISSEN");
    // So does putting the book back among those one wants to read, or giving it up before it.
    await sixten.put(`/books/${book}/reading`, { status: "given_up" });
    expect(await all(sixten)).not.toContain("HISSEN");
  });

  it("holds a folded slip back from its writer, until the book is finished", async () => {
    const { vera, sixten, book, page, all } = await setup();
    await vera.post(`/books/${book}/progress`, { pos: 4 });
    const s = await vera.post<Slip>(`/books/${book}/slips`, { text: "BRODERN", pos: 4, folded: true });
    expect(s).toMatchObject({ text: null, folded: true, mine: true });
    await vera.post(`/books/${book}/progress`, { pos: 38 });
    await sixten.post(`/books/${book}/progress`, { pos: 20 });
    expect(await all(vera)).not.toContain("BRODERN");
    expect(await all(sixten)).not.toContain("BRODERN");

    await vera.post(`/books/${book}/finish`);
    expect((await page(vera)).slips[0].text).toBe("BRODERN");
    expect((await vera.get<Ending>(`/books/${book}/ending`)).hidden).toEqual([{ pos: 4, text: "BRODERN" }]);
    expect(await all(sixten)).not.toContain("BRODERN");
    // Opened again, it is shut again.
    await vera.put(`/books/${book}/reading`, { status: "reading" });
    expect(await all(vera)).not.toContain("BRODERN");
  });

  it("lets a slip be unfolded only while it is being laid", async () => {
    const { vera, book, page } = await setup();
    await vera.post(`/books/${book}/progress`, { pos: 4 });
    const { id } = await vera.post<Slip>(`/books/${book}/slips`, { text: "BRODERN", pos: 4 });
    await vera.patch(`/slips/${id}`, { folded: true });
    await vera.patch(`/slips/${id}`, { folded: false });
    expect((await page(vera)).slips[0].text).toBe("BRODERN");
    await vera.patch(`/slips/${id}`, { folded: true });
    vi.useFakeTimers({ toFake: ["Date"], now: Date.now() + 3600_000 });
    await vera.patch(`/slips/${id}`, { folded: false }, 403);
    await vera.del(`/slips/${id}`);
    expect((await page(vera)).slips).toEqual([]);
  });

  it("holds back a line that gives the end away, and says that it is there", async () => {
    const { vera, sixten, book, page, all } = await setup();
    await vera.post(`/books/${book}/finish`);
    await vera.patch(`/books/${book}/reading`, { rating: 9, line: "MÖRDAREN", lineSpoils: true });
    expect(await all(sixten)).not.toContain("MÖRDAREN");
    expect((await page(sixten)).verdicts).toMatchObject([{ by: { name: "Vera" }, rating: 9, line: null, lineHeld: true }]);
    await sixten.post(`/books/${book}/finish`);
    expect((await page(sixten)).verdicts.find((v) => v.by.name === "Vera")?.line).toBe("MÖRDAREN");
  });

  it("tells what finishing opened, and not what was open before", async () => {
    const { vera, sixten, book } = await setup();
    await vera.post(`/books/${book}/progress`, { pos: 38 });
    for (const pos of [2, 30, 38]) await vera.post(`/books/${book}/slips`, { text: `kap ${pos}`, pos });
    await sixten.post(`/books/${book}/progress`, { pos: 10 });
    expect(await sixten.post<Opened>(`/books/${book}/finish`)).toEqual({ people: ["Vera"], count: 2 });
    // The same when it is asked for later.
    expect((await sixten.get<Ending>(`/books/${book}/ending`)).opened).toEqual({ people: ["Vera"], count: 2 });
  });

  it("holds back a reason on a list that gives the end away, wherever the list is seen", async () => {
    const { vera, sixten, book, all, id } = await setup();
    const next = (await vera.get<Lists>("/lists")).clubs[0].id;
    const { id: open } = await vera.post<{ id: number }>("/lists", { title: "Slut", see: "all" });
    const { id: shown } = await vera.post<{ id: number }>("/lists", { title: "Slut", see: "club", clubId: id });
    for (const list of [next, open, shown]) await vera.post(`/lists/${list}/books`, { bookId: book, why: "MÖRDAREN", whySpoils: true });
    expect(await all(vera)).toContain("MÖRDAREN");
    expect(await all(sixten)).not.toContain("MÖRDAREN");
    expect((await sixten.get<ListPage>(`/lists/${open}`)).items[0]).toMatchObject({ by: { name: "Vera" }, why: null, whyHeld: true });
    // Nearly there, or put down, isn't finished.
    await sixten.post(`/books/${book}/progress`, { pos: 38 });
    expect(await all(sixten)).not.toContain("MÖRDAREN");
    await sixten.put(`/books/${book}/reading`, { status: "given_up" });
    expect(await all(sixten)).not.toContain("MÖRDAREN");
    await sixten.post(`/books/${book}/finish`);
    expect((await sixten.get<ListPage>(`/lists/${next}`)).items[0]).toMatchObject({ why: "MÖRDAREN", whyHeld: false });
  });

  it("keeps slips among friends, while everybody hears the lines", async () => {
    const { admin, vera, sixten, book, page, all, id } = await setup();
    await vera.post(`/books/${book}/progress`, { pos: 1 });
    await vera.post(`/books/${book}/slips`, { text: "MELLAN OSS", pos: 1 });
    await vera.post(`/books/${book}/finish`);
    await vera.patch(`/books/${book}/reading`, { line: "TILL ALLA" });
    await sixten.post(`/books/${book}/finish`);
    // Sixten starts another club and leaves this one: still inside, no longer a friend.
    await sixten.post("/clubs", { name: "Annan" });
    await sixten.post(`/clubs/${id}/leave`);
    expect(await all(sixten)).not.toContain("MELLAN OSS");
    expect((await page(sixten)).slips).toEqual([]);
    expect((await page(sixten)).verdicts.find((v) => v.by.name === "Vera")).toMatchObject({ line: "TILL ALLA", friend: false });
    // Someone in no club sees neither.
    await admin.del(`/clubs/${id}/members/2`);
    await vera.post("/clubs", { name: "Ny" }, 403);
    expect((await page(vera)).verdicts.map((v) => v.by.name)).toEqual(["Vera"]);
  });

  it("doesn't take a slip from further on than one has read, or changes to somebody else's", async () => {
    const { vera, sixten, book } = await setup();
    await vera.post(`/books/${book}/slips`, { text: "hej", pos: 1 }, 400);
    await vera.post(`/books/${book}/progress`, { pos: 5 });
    await vera.post(`/books/${book}/slips`, { text: "hej", pos: 7 }, 400);
    await vera.post(`/books/${book}/slips`, { text: "x".repeat(91), pos: 5 }, 400);
    const { id } = await vera.post<Slip>(`/books/${book}/slips`, { text: "mitt i", pos: 6 });
    await sixten.patch(`/slips/${id}`, { folded: true }, 404);
    await sixten.del(`/slips/${id}`, 404);
    await vera.post(`/books/${book}/progress`, { pos: 39 }, 400);
  });
});

describe("a book without chapters", () => {
  it("counts in percent, and opens nothing early when the chapters are filled in", async () => {
    const { vera, sixten, book, page, all } = await setup(null);
    await vera.post(`/books/${book}/progress`, { pos: 52 });
    await vera.post(`/books/${book}/slips`, { text: "HALVVÄGS", pos: 52 });
    await sixten.post(`/books/${book}/progress`, { pos: 51 });
    expect(await all(sixten)).not.toContain("HALVVÄGS");

    await sixten.patch(`/books/${book}`, { chapters: 10 });
    // 52 % of ten chapters is in the sixth; 51 % has finished five.
    expect((await page(sixten)).mine?.pos).toBe(5);
    expect((await page(sixten)).slips).toMatchObject([{ pos: 6, text: null }]);
    await sixten.post(`/books/${book}/progress`, { pos: 6 });
    expect((await page(sixten)).slips[0].text).toBe("HALVVÄGS");
  });

  it("keeps whoever has finished at the end when the number is corrected", async () => {
    const { vera, sixten, book, page } = await setup(40);
    await vera.post(`/books/${book}/finish`);
    await sixten.post(`/books/${book}/progress`, { pos: 39 });
    await vera.patch(`/books/${book}`, { chapters: 38 });
    expect((await page(vera)).mine).toMatchObject({ status: "finished", pos: 38 });
    expect((await page(sixten)).mine).toMatchObject({ status: "reading", pos: 38 });
  });
});
