import { describe, expect, it } from "vitest";
import { createApp } from "./app";
import { createDb } from "./db";
import { readers, slips } from "./db/schema";
import { anon, browser, club, config } from "./testing";
import type { BookPage, Club, Me } from "../shared/api";

describe("taking one's things along, or away", () => {
  it("exports what the reader has written, but not what is folded for themselves", async () => {
    const { people: [vera] } = await club(["Vera"]);
    const { id } = await vera.post<{ id: number }>("/books", { title: "Glas", author: "H S" });
    await vera.patch(`/books/${id}`, { chapters: 9 });
    await vera.post(`/books/${id}/progress`, { pos: 3 });
    await vera.post(`/books/${id}/slips`, { text: "öppen", pos: 2 });
    await vera.post(`/books/${id}/slips`, { text: "vikt", pos: 3, folded: true });
    const get = () => vera.get<{ name: string; clubs: string[]; books: { status: string; position: number; slips: { text: string | null }[] }[] }>("/me/export");
    expect(await get()).toMatchObject({ name: "Vera", clubs: ["Torsdagsklubben"], books: [{ status: "reading", position: 3, slips: [{ text: "öppen" }, { text: null }] }] });
    await vera.post(`/books/${id}/finish`);
    expect((await get()).books[0].slips.map((s) => s.text)).toEqual(["öppen", "vikt"]);
  });

  it("deletes the reader and what they wrote, and leaves the club and the books to the others", async () => {
    const { db, id, admin, people: [vera, sixten] } = await club(["Vera", "Sixten"]);
    const { id: book } = await vera.post<{ id: number }>("/books", { title: "Glas", author: "H S" });
    await vera.post(`/books/${book}/progress`, { pos: 3 });
    await vera.post(`/books/${book}/slips`, { text: "hej", pos: 3 });
    await vera.post(`/books/${book}/finish`);
    await vera.patch(`/books/${book}/reading`, { line: "Fin." });
    const { url } = await vera.get<{ url: string }>("/me/link");
    await vera.del("/me");
    expect((await vera.get<Me>("/me")).me).toBeNull();
    expect((await vera.req("GET", new URL(url).pathname.slice(4))).headers.get("location")).toBe("/?fel=lank");
    expect(db.select().from(slips).all()).toEqual([]);
    expect((await sixten.get<BookPage>(`/books/${book}`)).verdicts).toEqual([]);
    expect((await sixten.get<Club>(`/clubs/${id}`)).members.map((m) => m.name)).toEqual(["Dev", "Sixten"]);
    // The admin too: the club gets another host.
    await admin.del("/me");
    expect((await sixten.get<Club>(`/clubs/${id}`)).host).toBe(true);
    expect(db.select().from(readers).all().map((r) => r.name)).toContain("Sixten");
  });
});

describe("everything at once", () => {
  it("is in the export, and goes when the reader does, but for a review that was linked to", async () => {
    const { db, people: [vera, sixten] } = await club(["Vera", "Sixten"]);
    const { id: book } = await vera.post<{ id: number }>("/books", { title: "Glas", author: "H S" });
    await vera.post(`/books/${book}/finish`);
    await vera.patch(`/books/${book}/reading`, { rating: 6, line: "Fin." });
    await sixten.put(`/books/${book}/lines/2/heart`, { on: true });
    await vera.post(`/books/${book}/again`);
    await vera.post(`/books/${book}/reviews`, { url: "https://example.com/a", outlet: "Bladet", quote: "Obehaglig.", rating: 8 });
    await vera.put("/me/four", { books: [book] });
    expect(await vera.get("/me/export")).toMatchObject({
      books: [{ status: "reading", rating: 3, line: "Fin.", review: null, earlier: [{ status: "finished", rating: 3 }] }],
      four: [{ title: "Glas" }], reviews: [{ outlet: "Bladet", quote: "Obehaglig.", rating: 4 }],
    });
    await vera.del("/me");
    for (const table of ["readings", "past_readings", "progress", "hearts", "favourites"]) expect(db.$client.prepare(`select * from ${table}`).all(), table).toEqual([]);
    expect(await sixten.get<BookPage>(`/books/${book}`)).toMatchObject({ verdicts: [], reviews: [{ outlet: "Bladet", mayEdit: false }] });
    expect(db.$client.pragma("foreign_key_check")).toEqual([]);
  });
});

describe("passkeys", () => {
  it("are for a reader to make and anybody to try, and not for a demo", async () => {
    const { app, people: [vera] } = await club(["Vera"]);
    await anon(app).post("/passkeys/options", {}, 401);
    expect(await vera.post<{ rp: { id: string } }>("/passkeys/options")).toMatchObject({ rp: { id: "localhost", name: "Hundöra" } });
    await vera.post("/passkeys", { id: "x" }, 409);
    await anon(app).post("/passkeys/sign-in/options");
    await anon(app).post("/passkeys/sign-in", { id: "x" }, 401);
    const demo = createApp(createDb(":memory:"), { ...config, authMode: "demo" });
    await browser(demo).post("/passkeys/options", {}, 403);
    await browser(demo).post("/passkeys/sign-in/options", {}, 403);
  });
});
