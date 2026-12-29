import { afterEach, describe, expect, it, vi } from "vitest";
import { eq } from "drizzle-orm";
import { inSwedish, noCatalogue, swedishTitles, type Catalogue, type FoundSeries } from "./catalogue";
import { books, series } from "./db/schema";
import { blurbOpen } from "./hold";
import { anon, club, type Browser } from "./testing";
import type { BookPage, Ending, SearchResult, SeriesPage } from "../shared/api";

afterEach(() => { vi.restoreAllMocks(); });

const add = async (b: Browser, title: string, more: object = {}) => (await b.post<{ id: number }>("/books", { title, author: "Ida Berg", ...more })).id;
/** Three parts and one in between, each with a back that gives something away. */
async function setup(names = ["Vera", "Sixten"]) {
  const c = await club(names);
  const [vera] = c.people;
  const ids = [await add(vera, "Ett"), await add(vera, "Två"), await add(vera, "Tre"), await add(vera, "Emellan")];
  ids.forEach((id, i) => c.db.update(books).set({ blurb: `BAKSIDA-${i + 1}` }).where(eq(books.id, id)).run());
  const parts = [{ bookId: ids[0], num: 1 }, { bookId: ids[1], num: 2 }, { bookId: ids[2], num: 3 }, { bookId: ids[3], num: 1.5 }];
  const { id: sid } = await vera.post<{ id: number }>("/series", { name: "Huset", parts });
  return { ...c, ids, parts, sid, page: (b: Browser) => b.get<SeriesPage>(`/series/${sid}`) };
}

describe("how far one has come", () => {
  it("counts whole parts, and doesn't ask for the ones in between", async () => {
    const { people: [vera], ids, page } = await setup();
    expect(await page(vera)).toMatchObject({ name: "Huset", total: 3, read: 0, complete: false });
    expect((await page(vera)).parts.map((p) => p.num)).toEqual([1, 1.5, 2, 3]);
    for (const id of ids.slice(0, 3)) await vera.post(`/books/${id}/finish`);
    expect(await page(vera)).toMatchObject({ read: 3, complete: true });
    expect((await vera.get<BookPage>(`/books/${ids[1]}`)).series).toMatchObject({ name: "Huset", num: 2, total: 3 });
  });

  it("offers the next part when one is finished, once, and not one that is begun or put down", async () => {
    const { people: [vera], ids } = await setup();
    await vera.post(`/books/${ids[0]}/finish`);
    const next = async () => (await vera.get<Ending>(`/books/${ids[0]}/ending`)).next;
    expect(await next()).toMatchObject({ num: 2, total: 3, book: { title: "Två" }, wanted: false });
    await vera.put(`/books/${ids[1]}/reading`, { status: "want" });
    expect(await next()).toMatchObject({ wanted: true });
    await vera.put(`/books/${ids[1]}/reading`, { status: "given_up" });
    expect(await next()).toBeNull();
    await vera.post(`/books/${ids[2]}/finish`);
    expect((await vera.get<Ending>(`/books/${ids[2]}/ending`)).next).toBeNull();
  });
});

describe("who sees where one is", () => {
  it("is one's clubs and never everyone, and nobody any longer after leaving", async () => {
    const { app, admin, id: cid, people: [vera, sixten, noor], ids, page, sid } = await setup(["Vera", "Sixten", "Noor"]);
    await noor.post("/clubs", { name: "Annan" });
    await noor.post(`/clubs/${cid}/leave`);
    await vera.post(`/books/${ids[0]}/finish`);
    await vera.post(`/books/${ids[1]}/progress`, { pos: 40 });
    const here = async (b: Browser) => (await page(b)).parts.filter((p) => p.here.length).map((p) => [p.num, p.here.map((x) => x.name)]);
    expect(await here(sixten)).toEqual([[2, ["Vera"]]]);
    // Not how far in it, only that they are there; and nothing at all to somebody else.
    expect(JSON.stringify(await page(sixten))).not.toContain("40");
    expect(await here(noor)).toEqual([]);
    expect(JSON.stringify(await page(noor))).not.toContain("Vera");
    await anon(app).get(`/series/${sid}`, 401);
    // Put down is nobody's business: then it is the last one that was finished.
    await vera.put(`/books/${ids[1]}/reading`, { status: "given_up" });
    expect(await here(sixten)).toEqual([[1, ["Vera"]]]);
    await admin.del(`/clubs/${cid}/members/2`);
    expect(await here(sixten)).toEqual([]);
    await sixten.post(`/books/${ids[0]}/finish`);
    expect(await here(vera)).toEqual([]);
  });
});

describe("the backs of the books", () => {
  it("opens when the whole parts before are finished", () => {
    const parts = [{ num: 0.5, finished: false }, { num: 1, finished: true }, { num: 1.5, finished: false }, { num: 2, finished: false }, { num: 3, finished: false }];
    expect([1, 1.5, 2, 3].map((n) => blurbOpen(n, parts))).toEqual([true, true, true, false]);
  });

  it("are folded on the server for later parts, and unfolded one at a time when asked for", async () => {
    const { people: [vera, sixten], ids, page, sid } = await setup();
    const sent = async (b: Browser) => JSON.stringify(await Promise.all([page(b), ...ids.map((id) => b.get(`/books/${id}`)), b.get("/books/search?q=berg"), b.get("/shelf"), b.get("/me/export")])).match(/BAKSIDA-\d/g);
    expect(await sent(vera)).toEqual(["BAKSIDA-1"]);
    expect((await page(vera)).parts.map((p) => p.blurbFolded)).toEqual([false, true, true, true]);
    await vera.post(`/books/${ids[0]}/progress`, { pos: 100 });
    // At the end, but not closed. Put down isn't finished either.
    expect(await sent(vera)).toEqual(["BAKSIDA-1"]);
    await vera.put(`/books/${ids[0]}/reading`, { status: "given_up" });
    expect(await sent(vera)).toEqual(["BAKSIDA-1"]);
    await vera.post(`/books/${ids[0]}/finish`);
    expect(await sent(vera)).toEqual(["BAKSIDA-1", "BAKSIDA-4", "BAKSIDA-2"]);
    expect(await sixten.get(`/series/${sid}/blurb/${ids[2]}`)).toEqual({ blurb: "BAKSIDA-3" });
    // Asking for one opens no others.
    expect(await sent(sixten)).toEqual(["BAKSIDA-1"]);
    await sixten.get(`/series/${sid + 1}/blurb/${ids[2]}`, 404);
  });

  it("can't be written by anybody, so they are no way around what the slips hold back", async () => {
    const { admin, people: [vera], ids, parts, sid, page } = await setup();
    for (const b of [admin, vera]) {
      await b.patch(`/books/${ids[0]}`, { blurb: "MÖRDAREN" });
      await b.put(`/series/${sid}`, { name: "Huset", parts: parts.map((p) => ({ ...p, blurb: "MÖRDAREN", title: "MÖRDAREN" })) });
    }
    await add(vera, "Ny", { blurb: "MÖRDAREN" });
    expect(JSON.stringify(await page(vera))).not.toContain("MÖRDAREN");
  });
});

describe("putting a series right", () => {
  it("is for anybody in a club, and takes no nonsense", async () => {
    const { db, admin, id: cid, people: [, sixten, noor], ids, parts, sid, page } = await setup(["Vera", "Sixten", "Noor"]);
    await sixten.put(`/series/${sid}`, { name: "Huset vid sjön", parts: [{ bookId: ids[1], num: 1 }, { bookId: ids[0], num: 2 }] });
    expect(await page(noor)).toMatchObject({ name: "Huset vid sjön", total: 2, parts: [{ book: { title: "Två" } }, { book: { title: "Ett" } }] });
    for (const bad of [[{ bookId: ids[0], num: 1 }, { bookId: ids[1], num: 1 }], [{ bookId: ids[0], num: 1 }, { bookId: ids[0], num: 2 }], [{ bookId: ids[0], num: -1 }], [{ bookId: ids[0], num: 1.234 }], [{ bookId: ids[0], num: "1" }], [{ bookId: 999, num: 1 }], [null]])
      await sixten.put(`/series/${sid}`, { name: "Huset", parts: bad }, 400);
    await sixten.post("/series", { name: "Tom", parts: [] }, 400);
    await admin.del(`/clubs/${cid}/members/4`);
    await noor.put(`/series/${sid}`, { name: "Min", parts }, 403);
    await noor.post("/series/find", { bookId: ids[0] }, 403);
    // A book is in one series: put into another it moves, and a series nothing is left in goes away.
    const { id: other } = await sixten.post<{ id: number }>("/series", { name: "Annan", parts: parts.slice(0, 2) });
    await sixten.get(`/series/${sid}`, 404);
    await sixten.put(`/series/${other}`, { name: "Annan", parts: [] });
    expect(db.select().from(series).all()).toEqual([]);
    expect((await sixten.get<BookPage>(`/books/${ids[0]}`)).series).toBeNull();
  });
});

describe("a series from a catalogue", () => {
  const part = (num: number, title: string) => ({ num, title, author: "Ida Berg", year: 2000 + num, work: `OL${num}W`, coverId: null });
  const found: FoundSeries = { name: "Huset", source: "openlibrary", parts: [part(1, "Ett"), part(2, "Två"), part(3, "Tre")] };
  const withSeries = (seriesOf: Catalogue["seriesOf"]): Catalogue => ({ ...noCatalogue, seriesOf, blurbOf: async (w) => `BAKSIDA ${w}` });

  it("comes along when one of its books is added, with books that are already here in their places", async () => {
    const seriesOf = vi.fn(async () => found);
    const { people: [vera, sixten] } = await club(["Vera", "Sixten"], { catalogue: withSeries(seriesOf) });
    const three = await add(vera, "Tre");
    expect(seriesOf).not.toHaveBeenCalled();
    const two = await add(vera, "Två", { source: "libris" });
    const { series: now } = await sixten.get<BookPage>(`/books/${two}`);
    expect(now).toMatchObject({ name: "Huset", num: 2, total: 3 });
    const page = await sixten.get<SeriesPage>(`/series/${now!.id}`);
    expect(page.parts.map((p) => [p.num, p.book.title])).toEqual([[1, "Ett"], [2, "Två"], [3, "Tre"]]);
    expect(page.parts[2].book.id).toBe(three);
    // One and the same when it is asked for again, by any of its books.
    expect(await sixten.post("/series/find", { bookId: three })).toEqual({ id: now!.id });
    expect(seriesOf).toHaveBeenCalledTimes(1);
    expect((await vera.get<SearchResult>("/books/search?q=ett")).books).toMatchObject([{ title: "Ett" }]);
  });

  it("keeps what a reader has put right, and only gives a missing book its place", async () => {
    const { people: [vera] } = await club(["Vera"], { catalogue: withSeries(async () => found) });
    const [one, two] = [await add(vera, "Ett"), await add(vera, "Två")];
    const { id } = await vera.post<{ id: number }>("/series", { name: "Mitt namn", parts: [{ bookId: one, num: 1 }] });
    expect(await vera.post("/series/find", { bookId: two })).toEqual({ id });
    expect(await vera.get<SeriesPage>(`/series/${id}`)).toMatchObject({ name: "Mitt namn", parts: [{ num: 1 }, { num: 2 }] });
  });

  it("is only asked for once at a time, and does no harm when nobody answers", async () => {
    vi.spyOn(console, "warn").mockImplementation(() => {});
    let answer: (s: FoundSeries | null) => void = () => {};
    const seriesOf = vi.fn(() => new Promise<FoundSeries | null>((r) => { answer = r; }));
    const { people: [vera] } = await club(["Vera"], { catalogue: withSeries(seriesOf) });
    const one = await add(vera, "Ett");
    const both = [vera.post("/series/find", { bookId: one }), vera.post("/series/find", { bookId: one })];
    await vi.waitFor(() => expect(seriesOf).toHaveBeenCalled());
    answer(found);
    const [a, b] = await Promise.all(both);
    expect(a).toEqual(b);
    expect(seriesOf).toHaveBeenCalledTimes(1);

    const down = await club(["Vera"], { catalogue: withSeries(async () => { throw new Error("503"); }) });
    await down.people[0].get(`/books/${await add(down.people[0], "Ett", { source: "libris" })}`);
  });
});

describe("the series of a translation", () => {
  const field = (tag: string, subs: Record<string, string>) => `<datafield ind1=" " ind2=" " tag="${tag}">${Object.entries(subs).map(([c, v]) => `<subfield code="${c}">${v}</subfield>`).join("")}</datafield>`;
  const record = (title: string, original: Record<string, string> | null, series?: string) => `<record>${original ? field("240", original) : ""}${field("245", { a: title })}${series ? field("490", { a: series }) : ""}</record>`;
  const marc = [record("Städerskan /", { a: "The cleaner.", l: "Svenska" }), record("Städerskans hemlighet /", { a: "The Cleaner-s Secret", l: "Svenska" }, "[Städerskan] ;"), record("Romaner /", { a: "The cleaner", k: "Urval", l: "Svenska" }), record("Annat /", null)].join("");
  const part = (num: number, title: string) => ({ num, title, author: "Ida Berg", year: 2020, work: `OL${num}W`, coverId: num });
  const english: FoundSeries = { name: "Cleaner series", source: "wikidata", parts: [part(1, "The Cleaner"), part(2, "The Cleaner's Secret"), part(2.5, "The Cleaner's Wedding")] };
  const swedish = inSwedish(english, { title: "Städerskan", original: "The cleaner" }, swedishTitles(marc));

  it("has the Swedish titles, and the English one for what isn't translated", () => {
    expect(swedish.name).toBe("Städerskan");
    expect(swedish.parts.map((p) => [p.num, p.title, p.language, p.coverId])).toEqual([[1, "Städerskan", "swe", null], [2, "Städerskans hemlighet", "swe", null], [2.5, "The Cleaner's Wedding", "eng", 2.5]]);
    // Nothing in Libris says that the series is called that.
    expect(inSwedish(english, { title: "Städerskan", original: "The cleaner" }, swedishTitles("")).name).toBe("Cleaner series");
  });

  const setup = async (seriesOfTranslation: Catalogue["seriesOfTranslation"] = async () => swedish) => {
    const asked = vi.fn(seriesOfTranslation);
    const catalogue: Catalogue = { ...noCatalogue, aboutOf: async (b) => ({ blurb: `BAKSIDA ${b.title}`, from: "libris", original: b.title === "Städerskan" ? "The cleaner" : null }), seriesOfTranslation: asked };
    return { asked, ...(await club(["Vera"], { catalogue })) };
  };
  it("is found when somebody opens the book, with links to the others and the later backs folded", async () => {
    const { db, people: [vera], asked } = await setup();
    const id = await add(vera, "Städerskan", { source: "libris", language: "swe" });
    const s = await vera.get<SeriesPage>(`/books/${id}/series`);
    expect(s).toMatchObject({ name: "Städerskan", total: 2, parts: [{ num: 1, book: { id } }, { num: 2, book: { title: "Städerskans hemlighet" } }, { num: 2.5 }] });
    expect(asked).toHaveBeenCalledWith({ title: "Städerskan", author: "Ida Berg", original: "The cleaner" });
    expect(await vera.get(`/books/${s.parts[1].book.id}/about`)).toMatchObject({ folded: true, blurb: null });
    expect(db.select().from(books).where(eq(books.id, s.parts[2].book.id)).get()).toMatchObject({ language: "eng" });
    // Taken out by a reader, it stays out.
    await vera.put(`/series/${s.id}`, { name: "Min", parts: [{ bookId: s.parts[1].book.id, num: 2 }] });
    expect(await vera.get(`/books/${id}/series`)).toBeNull();
    expect(asked).toHaveBeenCalledTimes(1);
  });
  it("is the one that knows most of the books", async () => {
    const short: FoundSeries = { name: "Kort", source: "wikidata", parts: [part(1, "Städerskan"), part(1.5, "Emellan"), part(1.7, "Mer")] };
    const catalogue: Catalogue = { ...noCatalogue, seriesOf: async () => short, seriesOfTranslation: async () => swedish };
    const { people: [vera] } = await club(["Vera"], { catalogue });
    const id = await add(vera, "Städerskan", { source: "libris", language: "swe" });
    expect(await vera.get<SeriesPage>(`/books/${id}/series`)).toMatchObject({ name: "Städerskan", total: 2 });
  });
  it("isn't asked for at every visit when there is none", async () => {
    vi.spyOn(console, "warn").mockImplementation(() => {});
    const { people: [vera], asked } = await setup(async () => { throw new Error("503"); });
    const id = await add(vera, "Städerskan", { source: "libris", language: "swe" });
    for (let i = 0; i < 2; i++) expect(await vera.get(`/books/${id}/series`)).toBeNull();
    expect(asked).toHaveBeenCalledTimes(1);
  });
});
