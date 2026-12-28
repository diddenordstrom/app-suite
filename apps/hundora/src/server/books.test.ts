import { describe, expect, it } from "vitest";
import { noCatalogue, type Catalogue } from "./catalogue";
import { anon, club } from "./testing";
import type { BookPage, Found, SearchResult } from "../shared/api";

const glas: Found = { title: "Doktor Glas", author: "Hjalmar Söderberg", year: 1905, language: "swe", source: "libris", work: "OL1W", coverId: 7, isbns: ["9789177238317"] };
const catalogue: Catalogue = {
  ...noCatalogue,
  search: async () => ({ found: [glas, { ...glas, title: "Gertrud", coverId: null }], partial: false }),
  cover: async (id) => (id === 8 ? { type: "image/png", data: Buffer.alloc(3000, 2) } : null),
  coversOf: async () => [7, 8],
  coverFor: async (b) => (b.coverId ? { type: "image/jpeg", data: Buffer.alloc(2000, 1) } : null),
};

describe("books", () => {
  it("adds a book once, with its cover, and shows it as already here", async () => {
    const { app, people: [vera], admin } = await club(["Vera"], { catalogue });
    await anon(app).get("/books/search?q=glas", 401);
    expect((await vera.get<SearchResult>("/books/search?q=glas")).found).toHaveLength(2);
    const { id } = await vera.post<{ id: number }>("/books", glas);
    expect((await admin.post<{ id: number }>("/books", { title: "Doktor Glas : roman", author: "Söderberg" })).id).toBe(id);
    const after = await vera.get<SearchResult>("/books/search?q=glas");
    expect(after.books).toMatchObject([{ id, title: "Doktor Glas", cover: expect.any(Number) as number, chapters: null }]);
    expect(after.found.map((f) => f.title)).toEqual(["Gertrud"]);
    const r = await vera.req("GET", `/books/${id}/cover`);
    expect([r.status, r.headers.get("content-type")]).toEqual([200, "image/jpeg"]);
    await anon(app).get(`/books/${id}/cover`, 401);
    // Another edition's, or a drawn one.
    expect(await vera.get(`/books/${id}/covers`)).toEqual([7, 8]);
    await vera.put(`/books/${id}/cover`, { coverId: 9 }, 404);
    await vera.put(`/books/${id}/cover`, { coverId: 8 });
    expect((await vera.req("GET", `/books/${id}/cover`)).headers.get("content-type")).toBe("image/png");
    await vera.put(`/books/${id}/cover`, { coverId: null });
    expect((await vera.get<BookPage>(`/books/${id}`)).book.cover).toBeNull();
  });

  it("takes a book by hand, and lets the one who added it put the title right", async () => {
    const { people: [vera, sixten] } = await club(["Vera", "Sixten"]);
    await vera.post("/books", { title: "Egentryck" }, 400);
    const { id } = await vera.post<{ id: number }>("/books", { title: "Egentrykc", author: "Ida Berg" });
    await sixten.patch(`/books/${id}`, { title: "Mitt" }, 403);
    await vera.patch(`/books/${id}`, { title: "Egentryck" });
    expect((await sixten.get<BookPage>(`/books/${id}`)).book).toMatchObject({ title: "Egentryck", author: "Ida Berg", cover: null });
    // Anybody may fill in and correct the chapters.
    await sixten.patch(`/books/${id}`, { chapters: 12 });
    await vera.patch(`/books/${id}`, { chapters: 0 }, 400);
    expect((await vera.get<BookPage>(`/books/${id}`)).book.chapters).toBe(12);
  });
});
