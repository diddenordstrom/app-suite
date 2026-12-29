/** Loan cards: who sees one, looked for in everything a phone can ask for, and what happens to it when somebody goes. */
import { describe, expect, it, vi } from "vitest";
import { anon, club, everything, type Browser } from "./testing";
import type { BookPage, LoanCard, PaperBooks, SearchResult } from "../shared/api";

/** Vera (2) has a book on paper; Sixten (3) and Tove (4) are in her club, and Omar (5) only in the other one with her. */
async function setup({ on = true } = {}) {
  const c = await club(["Vera", "Sixten", "Tove"]);
  const [vera, sixten, tove] = c.people;
  const { id: other } = await vera.post<{ id: number }>("/clubs", { name: "Andra" });
  const omar = anon(c.app);
  await omar.post(`/in/${(await vera.get<{ inviteUrl: string }>(`/clubs/${other}`)).inviteUrl.split("/").at(-1)}`, { name: "Omar" });
  const { id: book } = await vera.post<{ id: number }>("/books", { title: "Grannen", author: "Ida Berg" });
  const { id } = await vera.post<{ id: number }>(`/books/${book}/copy`, { since: "2026-09-04" });
  if (on) await vera.put(`/clubs/${c.id}/loans`, { shown: true });
  const card = (b: Browser, status?: number) => b.get<LoanCard>(`/loans/${id}`, status);
  const hand = (b: Browser, to: number, status = 200) => b.post(`/loans/${id}/hand`, { to }, status);
  /** Whether anything at all says that the book is somewhere. */
  const sees = async (b: Browser) => {
    const all = await everything(b, book, c.id);
    const [page, found, r] = [await b.get<BookPage>(`/books/${book}`), await b.get<SearchResult>("/books/search?q=grannen"), await b.req("GET", `/loans/${id}`)];
    const told = [page.loans.length > 0, found.loans.length > 0, r.status === 200];
    expect(new Set(told).size, JSON.stringify(told)).toBe(1);
    // The day it was bought is only on the card.
    expect(all.includes("2026-09-04")).toBe(told[0]);
    return told[0];
  };
  const who = async () => { const out: string[] = []; for (const [name, b] of Object.entries({ admin: c.admin, vera, sixten, tove, omar })) if (await sees(b)) out.push(name); return out.join(" "); };
  return { ...c, club: c.id, vera, sixten, tove, omar, other, book, id, card, hand, who };
}
const names = (c: LoanCard) => c.lines.map((l) => l.person?.name ?? null);

describe("who sees a loan card", () => {
  it("is nobody until its owner turns a club on, and then that club alone", async () => {
    const { vera, sixten, club: k, who, card } = await setup({ on: false });
    expect(await who()).toBe("vera");
    await sixten.put(`/clubs/${k}/loans`, { shown: true });
    expect(await who()).toBe("vera");
    await vera.put(`/clubs/${k}/loans`, { shown: true });
    expect(await who()).toBe("admin vera sixten tove");
    expect(await card(sixten)).toMatchObject({ clubs: ["Torsdagsklubben"], own: false, here: false, owner: { name: "Vera" }, mayQueue: true, mayTake: true, circle: [], undo: null });
    expect((await card(sixten)).lines).toEqual([{ person: { id: 2, name: "Vera" }, since: "2026-09-04", bought: true, rating: null }]);
    await vera.put(`/clubs/${k}/loans`, { shown: false });
    expect(await who()).toBe("vera");
  });

  it("isn't for a club one isn't in", async () => {
    const { omar, club: k, sixten, id, card, hand } = await setup();
    await omar.put(`/clubs/${k}/loans`, { shown: true }, 404);
    await card(omar, 404);
    await hand(omar, 5, 404);
    await omar.put(`/loans/${id}/queue`, { on: true }, 404);
    await omar.put(`/loans/${id}/given`, { given: true }, 404);
    await omar.del(`/loans/${id}`, 404);
    await sixten.del(`/loans/${id}`, 403);
    await sixten.put(`/loans/${id}/given`, { given: true }, 403);
  });

  it("isn't in anybody's export but as a title", async () => {
    const { vera, sixten, hand } = await setup();
    await hand(vera, 3);
    expect(await vera.get("/me/export")).toMatchObject({ paperBooks: [{ title: "Grannen", own: true, here: false, bought: true }], paperBooksShownTo: ["Torsdagsklubben"] });
    expect(await sixten.get("/me/export")).toMatchObject({ paperBooks: [{ title: "Grannen", own: false, here: true, bought: false }], paperBooksShownTo: [] });
    expect(JSON.stringify(await vera.get("/me/export"))).not.toMatch(/2026-09-04|Sixten/);
    expect(JSON.stringify(await sixten.get("/me/export"))).not.toMatch(/2026-09-04|Vera/);
  });
});

describe("handing over", () => {
  it("can be said by the one who gives or the one who gets, and taken back by both", async () => {
    const { vera, sixten, tove, id, card, hand } = await setup();
    // Not somebody else's to give away.
    await hand(tove, 3, 403);
    await hand(vera, 5, 403);
    await hand(vera, 3);
    // The other one says the same a moment later.
    await hand(sixten, 3);
    expect(names(await card(tove))).toEqual(["Vera", "Sixten"]);
    expect(await card(tove)).toMatchObject({ undo: null });
    await hand(vera, 4, 403);
    await hand(tove, 4);
    expect(names(await card(vera))).toEqual(["Vera", "Sixten", "Tove"]);
    const { undo } = await card(tove);
    expect((await card(sixten)).undo).toBe(undo);
    expect((await card(vera)).undo).toBeNull();
    await vera.del(`/loans/${id}/hand/${undo}`, 409);
    await sixten.del(`/loans/${id}/hand/${undo}`);
    // A second tap doesn't go one further.
    await sixten.del(`/loans/${id}/hand/${undo}`, 409);
    expect(names(await card(vera))).toEqual(["Vera", "Sixten"]);
  });

  it("goes by a queue, and gives the place back when it was a mistake", async () => {
    const { vera, sixten, tove, id, card, hand } = await setup();
    await vera.put(`/loans/${id}/queue`, { on: true }, 409);
    for (const b of [tove, sixten, tove]) await b.put(`/loans/${id}/queue`, { on: true });
    const line = async () => (await card(vera)).queue.map((p) => p.name);
    expect(await line()).toEqual(["Tove", "Sixten"]);
    await hand(vera, 4);
    expect(await line()).toEqual(["Sixten"]);
    await tove.del(`/loans/${id}/hand/${(await card(tove)).undo}`);
    expect(await line()).toEqual(["Tove", "Sixten"]);
    await tove.put(`/loans/${id}/queue`, { on: false });
    expect(await line()).toEqual(["Sixten"]);
  });

  it("keeps the order of those who came in the same millisecond", async () => {
    const { vera, sixten, tove, id, card } = await setup();
    const now = vi.spyOn(Date, "now").mockReturnValue(Date.now());
    try {
      for (const b of [tove, sixten]) await b.put(`/loans/${id}/queue`, { on: true });
      expect((await card(vera)).queue.map((p) => p.name)).toEqual(["Tove", "Sixten"]);
    } finally { now.mockRestore(); }
  });

  it("ends when it is given away, which can be undone too", async () => {
    const { vera, sixten, tove, book, id, card, hand } = await setup();
    await hand(vera, 3);
    await sixten.post(`/books/${book}/finish`);
    await sixten.put(`/loans/${id}/given`, { given: true });
    expect(await card(tove)).toMatchObject({ mayQueue: false, mayTake: false, undo: null, read: 1, year: { club: "Torsdagsklubben", copies: 1, reads: 1 } });
    expect((await card(tove)).givenOn).toBeTruthy();
    expect((await tove.get<BookPage>(`/books/${book}`)).loans).toEqual([]);
    expect((await tove.get<SearchResult>("/books/search?q=grannen")).loans).toEqual([]);
    expect(await vera.get<PaperBooks>("/loans")).toMatchObject({ here: [], away: [] });
    await hand(tove, 4, 409);
    await tove.put(`/loans/${id}/queue`, { on: true }, 409);
    await sixten.put(`/loans/${id}/given`, { given: false });
    expect((await sixten.get<PaperBooks>("/loans")).here).toMatchObject([{ givenOn: null, own: false, owner: { name: "Vera" } }]);
  });

  it("makes no doubles of a book, and takes no day to come", async () => {
    const { vera, book, id } = await setup();
    expect(await vera.post(`/books/${book}/copy`)).toEqual({ id });
    await vera.post(`/books/${book}/copy`, { since: "2099-01-01" }, 400);
    await vera.del(`/loans/${id}`);
    expect(await vera.get<PaperBooks>("/loans")).toMatchObject({ here: [], away: [] });
  });
});

describe("when somebody goes", () => {
  it("the owner leaves or turns the club off: only the two it is between see it", async () => {
    for (const how of ["leave", "removed", "off"] as const) {
      const { admin, vera, sixten, tove, club: k, id, card, hand, who } = await setup();
      await tove.put(`/loans/${id}/queue`, { on: true });
      await hand(vera, 3);
      if (how === "leave") await vera.post(`/clubs/${k}/leave`);
      else if (how === "removed") await admin.del(`/clubs/${k}/members/2`);
      else await vera.put(`/clubs/${k}/loans`, { shown: false });
      expect(await who(), how).toBe("vera sixten");
      expect(names(await card(sixten))).toEqual(["Vera", "Sixten"]);
      expect(names(await card(vera))).toEqual(["Vera", "Sixten"]);
      expect(await card(sixten)).toMatchObject({ clubs: [], queue: [], circle: [{ name: "Vera" }] });
      await hand(sixten, 4, 403);
      await hand(sixten, 2);
      expect(await who(), how).toBe("vera");
    }
  });

  it("whoever has it leaves: the club doesn't see it until it is back", async () => {
    const { vera, sixten, tove, club: k, card, hand, who } = await setup();
    await hand(vera, 3);
    await hand(sixten, 4);
    await tove.post(`/clubs/${k}/leave`);
    expect(await who()).toBe("vera tove");
    // Tove is no longer among Sixten's friends, so Sixten is somebody on the card.
    expect(names(await card(tove))).toEqual(["Vera", null, "Tove"]);
    await hand(vera, 2);
    expect(await who()).toBe("admin vera sixten");
    expect(names(await card(sixten))).toEqual(["Vera", "Sixten", null, "Vera"]);
  });

  it("somebody in the queue leaves: they lose their place, also if they come back", async () => {
    const { vera, sixten, tove, club: k, id, card, code } = await setup();
    for (const b of [sixten, tove]) await b.put(`/loans/${id}/queue`, { on: true });
    await sixten.post(`/clubs/${k}/leave`);
    expect((await card(vera)).queue.map((p) => p.name)).toEqual(["Tove"]);
    await sixten.post(`/in/${await code()}`);
    expect((await card(vera)).queue.map((p) => p.name)).toEqual(["Tove"]);
  });

  it("the owner is deleted or removed: the book belongs to whoever has it, hidden until they turn a club on", async () => {
    for (const how of ["deleted", "removed"] as const) {
      const { db, admin, vera, sixten, club: k, card, hand } = await setup();
      await hand(vera, 3);
      if (how === "deleted") await vera.del("/me"); else await admin.post("/people/2/remove");
      const see = async (b: Browser) => (await b.req("GET", "/loans/1")).status;
      expect([await see(admin), await see(sixten)], how).toEqual([404, 200]);
      expect(await card(sixten)).toMatchObject({ own: true, here: true, owner: null, lines: [{ person: null, bought: true }, { person: { name: "Sixten" } }] });
      await sixten.put(`/clubs/${k}/loans`, { shown: true });
      expect(names(await card(admin))).toEqual([null, "Sixten"]);
      expect(db.$client.pragma("foreign_key_check")).toEqual([]);
    }
  });

  it("the owner is deleted with the book at home: the card goes too", async () => {
    const { db, vera } = await setup();
    await vera.del("/me");
    for (const table of ["copies", "copy_holders", "copy_queue", "copy_clubs"]) expect(db.$client.prepare(`select * from ${table}`).all(), table).toEqual([]);
  });

  it("whoever has it is deleted: its owner says where it is", async () => {
    const { vera, sixten, tove, card, hand } = await setup();
    await hand(vera, 3);
    await sixten.del("/me");
    await card(tove, 404);
    expect(await card(vera)).toMatchObject({ own: true, here: false, mayTake: true, clubs: [], lines: [{ person: { name: "Vera" } }, { person: null }] });
    expect((await vera.get<PaperBooks>("/loans")).away).toHaveLength(1);
    await hand(vera, 2);
    expect(await card(tove)).toMatchObject({ clubs: ["Torsdagsklubben"] });
  });
});
