import { describe, expect, it } from "vitest";
import { club, everything } from "./testing";
import type { BookPage, Club, Feed, Home } from "../shared/api";

async function setup(line = "KORT OCH OND", more: object = {}) {
  const c = await club(["Vera", "Sixten", "Tove"]);
  const [vera, sixten, tove] = c.people;
  const { id: book } = await vera.post<{ id: number }>("/books", { title: "Grannen", author: "Ida Berg" });
  await vera.post(`/books/${book}/finish`);
  await vera.patch(`/books/${book}/reading`, { rating: 8, line, ...more });
  const month = (await c.admin.get<Club>(`/clubs/${c.id}`)).turns[0].month;
  await c.admin.put(`/clubs/${c.id}/picks/${month}`, { bookId: book });
  const heart = (who: typeof vera, on = true, status = 200) => who.put(`/books/${book}/lines/2/heart`, { on }, status);
  return { ...c, vera, sixten, tove, book, month, heart, verdict: async (who = sixten) => (await who.get<BookPage>(`/books/${book}`)).verdicts[0], pick: async () => (await tove.get<Home>("/home")).picks[0].pick! };
}

describe("hearts", () => {
  it("are one for each person and line, and taken back with a tap", async () => {
    const { vera, sixten, tove, book, heart, verdict } = await setup();
    await heart(sixten); await heart(sixten); await heart(tove);
    expect(await verdict()).toMatchObject({ hearts: 2, hearted: true });
    expect(await verdict(vera)).toMatchObject({ hearts: 2, hearted: false });
    expect((await sixten.get<Feed>("/feed")).items[0]).toMatchObject({ hearts: 2, hearted: true });
    expect((await tove.get<Home>("/home")).verdicts[0]).toMatchObject({ hearts: 2, hearted: true });
    await heart(sixten, false);
    expect(await verdict()).toMatchObject({ hearts: 1, hearted: false });
    await heart(vera, true, 400);
    await sixten.put(`/books/${book}/lines/4/heart`, { on: true }, 404);
  });

  it("are for what the line said", async () => {
    const { vera, sixten, book, heart, verdict } = await setup();
    await heart(sixten);
    await vera.patch(`/books/${book}/reading`, { line: "KORT OCH OND", rating: 9 });
    await vera.post(`/books/${book}/again`);
    expect(await verdict()).toMatchObject({ hearts: 1 });
    await vera.post(`/books/${book}/finish`);
    await vera.patch(`/books/${book}/reading`, { line: "En annan rad" });
    expect(await verdict()).toMatchObject({ hearts: 0, hearted: false });
    await heart(sixten);
    await vera.del(`/books/${book}/reading`);
    await heart(sixten, true, 404);
  });

  it("say nothing about a line that is held back", async () => {
    const { admin, id, vera, sixten, tove, book, heart, verdict } = await setup("MÖRDAREN", { lineSpoils: true });
    await heart(sixten, true, 404);
    await sixten.post(`/books/${book}/finish`);
    await heart(sixten);
    await admin.post(`/books/${book}/finish`);
    await heart(admin);
    expect(await verdict(tove)).toMatchObject({ line: null, lineHeld: true, hearts: 0, hearted: false });
    // Two hearts, and still not on the placard.
    expect(await everything(tove, book, id)).not.toContain("MÖRDAREN");
    expect(await everything(vera, book, id)).toContain("MÖRDAREN");
  });

  it("make a placard of the line most like, from two, until somebody writes one", async () => {
    const { admin, id, vera, sixten, tove, book, month, heart, pick } = await setup();
    await heart(sixten);
    expect(await pick()).toMatchObject({ placard: null, lineBy: null });
    await heart(tove);
    expect(await pick()).toMatchObject({ own: null, placard: "KORT OCH OND", lineBy: { name: "Vera" } });
    // Said to give the end away after all, it comes down.
    await vera.patch(`/books/${book}/reading`, { lineSpoils: true });
    expect(await pick()).toMatchObject({ placard: null, lineBy: null });
    await vera.patch(`/books/${book}/reading`, { lineSpoils: false });
    await admin.patch(`/books/${book}`, { placard: "Adminens" });
    expect(await pick()).toMatchObject({ placard: "Adminens", lineBy: null });
    await admin.put(`/clubs/${id}/picks/${month}`, { bookId: book, placard: "Klubbens" });
    expect(await pick()).toMatchObject({ placard: "Klubbens", lineBy: null });
  });
});
