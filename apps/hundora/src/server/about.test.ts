import { describe, expect, it, vi } from "vitest";
import { aboutFrom, createCatalogue, noCatalogue, type AboutBook, type Fetch } from "./catalogue";
import { club } from "./testing";
import type { About, BookPage, SearchResult } from "../shared/api";

const field = (tag: string, subs: Record<string, string>) => `<datafield ind1=" " ind2=" " tag="${tag}">${Object.entries(subs).map(([c, v]) => `<subfield code="${c}">${v}</subfield>`).join("")}</datafield>`;
interface Made { title?: string; by?: string; volume?: string; lang?: string; back?: string; original?: Record<string, string>; genre?: string; more?: string }
const record = ({ title = "Städerskan /", by = "Berg, Ida,", volume = "", lang = "swe", back, original, genre = "Romaner", more = "" }: Made) =>
  `<record><controlfield tag="008">200101s2020    sw ||||||||||000 f|${lang}|d</controlfield>${field("041", { a: lang })}${field("100", { a: by })}${original ? field("240", original) : ""}${field("245", { a: title, ...(volume && { n: volume, p: "Hemligheten" }), ...(more && { b: more }) })}${back ? field("520", { a: back }) : ""}${field("655", { a: genre })}</record>`;
const marc = (...r: Made[]) => `<xsearch><collection>${r.map(record).join("")}</collection></xsearch>`;
const book = { title: "Städerskan", author: "Ida Berg", language: "swe", work: null };
const text = (word: string, n = 500) => `${word} ${"hon städar huset. ".repeat(Math.ceil(n / 18))}`.slice(0, n).trim();

describe("the back of a book, from Libris", () => {
  it("takes the one of a sensible length, and the title it was written under", () => {
    const a = aboutFrom(marc({ back: text("LÅNG", 1100), original: { a: "The cleaner.", l: "Svenska" } }, { back: text("LAGOM &amp; bra", 480), original: { a: "The cleaner", l: "Svenska" } }, { back: "Kort." }), book);
    expect(a.original).toBe("The cleaner");
    expect(a.blurb).toMatch(/^LAGOM & bra hon/);
  });
  it("leaves out other books, languages, easy versions and collections", () => {
    const back = text("FEL");
    expect(aboutFrom(marc({ title: "Städerskan ser dig /", back }, { by: "Lind, Omar,", back }, { lang: "nor", back }, { genre: "Lättläst", back }, { more: "trilogin", back }, { original: { a: "Romaner", k: "Urval", l: "Svenska" } }, { original: { a: "Städerskan" } }), book)).toEqual({ blurb: "", original: null, pages: null });
  });
  it("doesn't take another volume, nor say that it is called the same abroad", () => {
    const second = { volume: "2", back: text("FEL"), original: { a: "The cleaner's secret", l: "Svenska" } };
    expect(aboutFrom(marc(second, { original: { a: "Städerskan", l: "Svenska" } }), book)).toEqual({ blurb: "", original: null, pages: null });
    expect(aboutFrom(marc(second), book)).toEqual({ blurb: "", original: null, pages: null });
  });
  it("puts back the space a paper cover's lines had between them", () => {
    expect(aboutFrom(marc({ back: "Vad betyder ett lag för en stad?Allt. Det säger Ida McFadden som bor där." }), book).blurb).toBe("Vad betyder ett lag för en stad? Allt. Det säger Ida McFadden som bor där.");
  });
  it("uses Libris for a Swedish book and Open Library for an English one, and what there is when one is down", async () => {
    const get = (down = "") => (async (u: string) => (down && u.includes(down) ? new Response("", { status: 503 }) : u.includes("libris") ? new Response(marc({ back: text("LIBRIS") }, { back: text("LIBRIS"), lang: "eng" })) : new Response(JSON.stringify({ description: text("OPEN") })))) as unknown as Fetch;
    const ask = async (language: string, down?: string) => (await createCatalogue(get(down)).aboutOf({ ...book, language, work: "OL1W" })).from;
    expect([await ask("swe"), await ask("eng"), await ask("swe", "libris"), await ask("eng", "openlibrary")]).toEqual(["libris", "openlibrary", "openlibrary", "libris"]);
    await expect(createCatalogue(get("libris")).aboutOf(book)).rejects.toThrow("libris 503");
  });
});

describe("a book's page", () => {
  const withAbout = (aboutOf: () => Promise<AboutBook>) => club(["Vera", "Sixten"], { catalogue: { ...noCatalogue, aboutOf } });
  it("says what it is about, asks once, and finds it here by its original title", async () => {
    const aboutOf = vi.fn(async (): Promise<AboutBook> => ({ blurb: "BAKSIDA", from: "libris", original: "The cleaner" }));
    const { people: [vera, sixten] } = await withAbout(aboutOf);
    const { id } = await vera.post<{ id: number }>("/books", { title: "Städerskan", author: "Ida Berg" });
    const all = await Promise.all([vera, sixten, vera].map((b) => b.get<About>(`/books/${id}/about`)));
    expect(all[1]).toEqual({ original: "The cleaner", blurb: "BAKSIDA", from: "libris", folded: false, pages: null });
    expect(aboutOf).toHaveBeenCalledTimes(1);
    expect((await sixten.get<SearchResult>("/books/search?q=the%20cleaner")).books).toMatchObject([{ id }]);
  });
  it("keeps quiet when Libris is away, and doesn't ask at every visit", async () => {
    vi.spyOn(console, "warn").mockImplementation(() => {});
    const aboutOf = vi.fn(async (): Promise<AboutBook> => { throw new Error("away"); });
    const { people: [vera] } = await withAbout(aboutOf);
    const { id } = await vera.post<{ id: number }>("/books", { title: "Städerskan", author: "Ida Berg" });
    expect(await vera.get(`/books/${id}/about`)).toEqual({ original: null, blurb: null, from: null, folded: false, pages: null });
    expect(aboutOf).toHaveBeenCalledTimes(1);
  });
  it("folds the back of a later part until those before are read, or it is asked for", async () => {
    const { people: [vera, sixten] } = await withAbout(async () => ({ blurb: "BAKSIDA", from: "libris", original: null }));
    const [one, two] = [await vera.post<{ id: number }>("/books", { title: "Ett", author: "Ida Berg" }), await vera.post<{ id: number }>("/books", { title: "Två", author: "Ida Berg" })].map((b) => b.id);
    await vera.post("/series", { name: "Huset", parts: [{ bookId: one, num: 1 }, { bookId: two, num: 2 }] });
    expect((await vera.get<BookPage>(`/books/${two}`)).series?.num).toBe(2);
    expect(await vera.get<About>(`/books/${one}/about`)).toMatchObject({ blurb: "BAKSIDA", folded: false });
    expect(await vera.get<About>(`/books/${two}/about`)).toMatchObject({ blurb: null, from: null, folded: true });
    expect(await vera.get<About>(`/books/${two}/about?unfold=1`)).toMatchObject({ blurb: "BAKSIDA", folded: false });
    await vera.post(`/books/${one}/finish`);
    expect(await vera.get<About>(`/books/${two}/about`)).toMatchObject({ blurb: "BAKSIDA", folded: false });
    expect(await sixten.get<About>(`/books/${two}/about`)).toMatchObject({ folded: true });
  });
});
