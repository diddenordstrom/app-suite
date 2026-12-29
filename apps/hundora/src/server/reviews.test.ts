import { afterEach, describe, expect, it, vi } from "vitest";
import { eq } from "drizzle-orm";
import { createCatalogue, noCatalogue, type Fetch } from "./catalogue";
import { books, reviews } from "./db/schema";
import { club, type Browser } from "./testing";
import type { BookPage } from "../shared/api";

afterEach(() => { vi.restoreAllMocks(); });

const review = { outlet: "Lindbyposten", critic: "Greta Holm", rating: 8, quote: "Tog trapporna.", url: "https://example.com/a" };
async function setup(names = ["Vera", "Sixten"], more: Parameters<typeof club>[1] = {}) {
  const c = await club(names, more);
  const { id: book } = await c.people[0].post<{ id: number }>("/books", { title: "Grannen", author: "Ida Berg" });
  return { ...c, book, page: (b: Browser) => b.get<BookPage>(`/books/${book}`) };
}

describe("reviews elsewhere", () => {
  it("are put there by anybody in a club, and only ratings count in the mean", async () => {
    const { people: [vera, sixten], book, page } = await setup();
    expect(await page(vera)).toMatchObject({ critics: null, world: null, reviews: [], mayReview: true });
    await vera.post(`/books/${book}/reviews`, review);
    await sixten.post(`/books/${book}/reviews`, { ...review, rating: 5, url: "https://example.com/b" });
    await sixten.post(`/books/${book}/reviews`, { outlet: "Bloggen", url: "https://example.com/c#top" });
    const now = await page(vera);
    expect(now.critics).toEqual({ rating: 6.5, count: 2 });
    expect(now.reviews.map((r) => [r.outlet, r.mayEdit, r.url])).toEqual([["Lindbyposten", true, "https://example.com/a"], ["Lindbyposten", false, "https://example.com/b"], ["Bloggen", false, "https://example.com/c"]]);
    // They say nothing about what the readers here think.
    expect(now).toMatchObject({ friends: null, all: null });
    await sixten.post(`/books/${book}/reviews`, review, 409);
  });

  it("take only web addresses and short quotes", async () => {
    const { people: [vera], book, page } = await setup();
    for (const bad of [{ url: "javascript:alert(1)" }, { url: "data:text/html,x" }, { url: "example.com" }, { url: "https://a:b@example.com/" }, { url: "" }, { rating: 0 }, { rating: 11 }, { rating: 4.5 }, { quote: "x".repeat(161) }, { outlet: " " }])
      await vera.post(`/books/${book}/reviews`, { ...review, ...bad }, 400);
    expect((await page(vera)).reviews).toEqual([]);
    await vera.post("/books/999/reviews", review, 404);
  });

  it("are changed by whoever added them and the admin, and hidden from someone who is in no club", async () => {
    const { db, admin, id: cid, people: [vera, sixten], book, page } = await setup();
    const { id } = await vera.post<{ id: number }>(`/books/${book}/reviews`, review);
    await sixten.put(`/reviews/${id}`, review, 403);
    await sixten.del(`/reviews/${id}`, 403);
    await vera.put(`/reviews/${id}`, { ...review, rating: null, quote: "" });
    expect((await page(sixten)).reviews).toMatchObject([{ rating: null, quote: null, quoteHeld: false }]);
    await admin.del(`/clubs/${cid}/members/3`);
    expect(await page(sixten)).toMatchObject({ critics: null, reviews: [], mayReview: false });
    await sixten.post(`/books/${book}/reviews`, { ...review, url: "https://example.com/z" }, 403);
    // What somebody linked to stays when they go.
    await vera.del("/me");
    expect(db.select().from(reviews).all()).toMatchObject([{ id, addedBy: null }]);
    await admin.del(`/reviews/${id}`);
    expect(db.select().from(reviews).all()).toEqual([]);
  });

  it("hold back a quote that gives the end away, also from an admin who corrects the rest", async () => {
    const { db, admin, people: [vera, sixten], book, page } = await setup();
    const { id } = await vera.post<{ id: number }>(`/books/${book}/reviews`, { ...review, quote: "VAKTMÄSTAREN", spoils: true });
    for (const b of [sixten, admin]) {
      for (const path of [`/books/${book}`, "/home", "/feed", "/me/export", "/shelf"]) expect(await (await b.req("GET", path)).text()).not.toContain("VAKTMÄSTAREN");
      expect((await page(b)).reviews).toMatchObject([{ quote: null, quoteHeld: true, rating: 8 }]);
    }
    expect((await page(vera)).reviews[0].quote).toBe("VAKTMÄSTAREN");
    await admin.put(`/reviews/${id}`, { ...review, outlet: "Rättad", quote: "", spoils: false });
    expect(db.select().from(reviews).get()).toMatchObject({ outlet: "Rättad", quote: "VAKTMÄSTAREN", spoils: true });
    await sixten.post(`/books/${book}/finish`);
    expect((await page(sixten)).reviews[0].quote).toBe("VAKTMÄSTAREN");
    expect(JSON.stringify(await vera.get("/me/export"))).toContain("VAKTMÄSTAREN");
  });
});

describe("Open Library's readers", () => {
  const answering = (average: number, count: number) => vi.fn(async () => new Response(JSON.stringify({ summary: { average, count } })));

  it("are asked with nothing but the work, and counted in half bookmarks", async () => {
    const get = answering(4.5, 215);
    expect(await createCatalogue(get as unknown as Fetch).ratingOf("OL1W")).toEqual({ rating: 9, count: 215 });
    expect(get).toHaveBeenCalledWith("https://openlibrary.org/works/OL1W/ratings.json", expect.anything());
    expect(await createCatalogue(get as unknown as Fetch).ratingOf("../x")).toBeNull();
    expect(await createCatalogue((async () => new Response(JSON.stringify({ summary: { average: null, count: 0 } }))) as unknown as Fetch).ratingOf("OL1W")).toBeNull();
  });

  it("are shown when they are enough, and asked once a week", async () => {
    vi.spyOn(console, "warn").mockImplementation(() => {});
    const ratingOf = vi.fn(async (): Promise<{ rating: number; count: number } | null> => ({ rating: 9, count: 9 }));
    const { db, people: [vera, sixten], book, page } = await setup(undefined, { catalogue: { ...noCatalogue, ratingOf } });
    await page(vera);
    expect(ratingOf).not.toHaveBeenCalled();
    const week = () => db.update(books).set({ work: "OL1W", worldAt: Date.now() - 8 * 86_400_000 }).where(eq(books.id, book)).run();
    week();
    await Promise.all([page(vera), page(sixten)]);
    expect((await page(vera)).world).toBeNull();
    expect(ratingOf).toHaveBeenCalledTimes(1);
    ratingOf.mockResolvedValue({ rating: 8.4, count: 10 });
    week();
    await page(vera);
    expect((await page(vera)).world).toEqual({ rating: 8.4, count: 10 });
    // No answer: what is known stays, and it is asked again tomorrow.
    ratingOf.mockRejectedValue(new Error("503"));
    week();
    await page(vera);
    expect((await page(vera)).world).toEqual({ rating: 8.4, count: 10 });
    expect(ratingOf).toHaveBeenCalledTimes(3);
  });
});
