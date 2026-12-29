import { describe, expect, it, vi } from "vitest";
import { noCatalogue, type Catalogue } from "./catalogue";
import { club } from "./testing";
import type { Found, SearchResult } from "../shared/api";

const book = (title: string, author: string, more: Partial<Found> = {}): Found => ({ title, author, year: 2020, language: "swe", source: "libris", work: null, coverId: null, isbns: [], ...more });
const maid = book("The Housemaid", "Freida McFadden", { language: "eng", coverId: 7 });
const hem = book("Hembiträdet", "Freida McFadden", { translated: true });
const titles = (r: SearchResult) => r.found.map((f) => [f.title, f.translated ?? false]);
const setup = async (over: Partial<Catalogue> = {}) => {
  const search = vi.fn(async (q: string) => ({ found: q === "the housemaid" ? [maid, hem, book("The housemaid", "Amma Darko", { language: "eng" })] : [], partial: q === "housemaid" }));
  const cover = vi.fn(async (id: number) => (id === 7 ? { type: "image/jpeg", data: Buffer.alloc(2000, 1) } : null));
  const c = await club(["Vera", "Sixten"], { catalogue: { ...noCatalogue, search, cover, ...over } });
  return { ...c, search, cover, here: (q: string) => c.people[1].get<SearchResult>(`/books/search?here=1&q=${encodeURIComponent(q)}`) };
};

describe("what the catalogues said before", () => {
  it("is found here the next time, by anybody and without asking them", async () => {
    const { people: [vera], search, here } = await setup();
    expect(titles(await here("the housemaid"))).toEqual([]);
    await vera.get("/books/search?q=the%20housemaid");
    expect(titles(await here("the housemaid"))).toEqual([["The Housemaid", false], ["Hembiträdet", true], ["The housemaid", false]]);
    expect(titles(await here("the house"))).toEqual([["The Housemaid", false], ["Hembiträdet", true], ["The housemaid", false]]);
    // By its own name it is only a book.
    expect(titles(await here("hembi"))).toEqual([["Hembiträdet", false]]);
    expect(titles(await here("?!"))).toEqual([]);
    expect(search).toHaveBeenCalledTimes(1);
  });
  it("is one of ours once somebody has added it", async () => {
    const { people: [vera], here } = await setup();
    await vera.get("/books/search?q=the%20housemaid");
    const { id } = await vera.post<{ id: number }>("/books", hem);
    const r = await here("hembiträdet");
    expect(r.books.map((b) => b.id)).toEqual([id]);
    expect(r.found).toEqual([]);
  });
  it("fills in when a catalogue doesn't answer", async () => {
    const { people: [vera] } = await setup();
    await vera.get("/books/search?q=the%20housemaid");
    const r = await vera.get<SearchResult>("/books/search?q=housemaid");
    expect([r.partial, r.found.map((f) => f.title)]).toEqual([true, ["The Housemaid", "Hembiträdet", "The housemaid"]]);
  });
  it("keeps a cover that has been shown, and not that there was none", async () => {
    const { people: [vera, sixten], cover } = await setup();
    for (const b of [vera, sixten]) expect((await b.req("GET", "/books/found-cover/7")).status).toBe(200);
    expect(cover).toHaveBeenCalledTimes(1);
    for (const b of [vera, sixten]) await b.get("/books/found-cover/8", 404);
    expect(cover).toHaveBeenCalledTimes(3);
  });
});
