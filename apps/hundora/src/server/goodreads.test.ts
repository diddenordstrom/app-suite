/** Bringing a shelf from Goodreads. The books and people in these files are made up; only the format is Goodreads'. */
import { afterEach, describe, expect, it, vi } from "vitest";
import { noCatalogue } from "./catalogue";
import { covers } from "./db/schema";
import { parseCsv, readGoodreads } from "./goodreads";
import { dressImported } from "./import";
import { club, everything } from "./testing";
import type { BookPage, Feed, GoalPage, Home, Import, ShelfBook } from "../shared/api";

afterEach(() => { vi.useRealTimers(); });

const HEAD = "Book Id,Title,Author,Author l-f,Additional Authors,ISBN,ISBN13,My Rating,Average Rating,Publisher,Binding,Number of Pages,Year Published,Original Publication Year,Date Read,Date Added,Bookshelves,Bookshelves with positions,Exclusive Shelf,My Review,Spoiler,Private Notes,Read Count,Owned Copies";
interface Row { title: string; author?: string; stars?: number; read?: string; added?: string; shelf?: string; review?: string; notes?: string; times?: number; year?: string }
const q = (s: string) => `"${s.replaceAll('"', '""')}"`;
const file = (...rows: Row[]) => [HEAD, ...rows.map((r, i) =>
  `${i + 1},${q(r.title)},${r.author ?? "Ida Berg"},"Berg, Ida",,"=""9100000${100 + i}""","=""9789100000${100 + i}""",${r.stars ?? 0},4.10,Förlaget,Pocket,300,2021,${r.year ?? "2019"},${r.read ?? ""},${r.added ?? "2023/01/02"},,,${r.shelf ?? "read"},${q(r.review ?? "")},,${q(r.notes ?? "")},${r.times ?? 1},0`)].join("\r\n");

const SHELF = file(
  { title: "Grannen (Huset, #1)", stars: 4, read: "2024/03/09", review: "Bra.<br/><br/>MÖRDAREN är \"brodern\", <i>tror</i> jag &amp; du", notes: "Lånad av Tove", times: 2 },
  { title: "Källaren: en roman", stars: 0, read: "" },
  { title: "Vinden", shelf: "to-read", stars: 0, times: 0 },
  { title: "Porten", shelf: "currently-reading", times: 1 },
  { title: "Taket", shelf: "dnf", stars: 2, read: "2024/05/01" },
  { title: "Kartongen", shelf: "borrowed-out" },
  { title: "Källaren", read: "2022/01/01", stars: 3 },
  { title: "Utan namn", author: " " },
);

describe("the file", () => {
  it("reads quotes, line breaks and commas", () => {
    expect(parseCsv('\uFEFFa,b\r\n"x, ""y""\nz",2\n\n,\n3')).toEqual([["a", "b"], ['x, "y"\nz', "2"], ["3"]]);
  });
  it("becomes books, and says what isn't taken and why", () => {
    const { books, not } = readGoodreads(SHELF, "2026-12-29")!;
    expect(books).toMatchObject([
      { title: "Grannen", author: "Ida Berg", year: 2019, isbns: ["9789100000100", "9100000100"], status: "finished", rating: 8, endedOn: "2024-03-09", times: 2, note: "Bra.\n\nMÖRDAREN är \"brodern\", tror jag & du\n\nLånad av Tove" },
      // The edition with a day, before the one without.
      { title: "Källaren", status: "finished", rating: 6, endedOn: "2022-01-01" },
      { title: "Vinden", status: "want", rating: null, endedOn: null, times: 1 },
      { title: "Porten", status: "reading", rating: null },
      { title: "Taket", status: "given_up", rating: 4, endedOn: "2024-05-01" },
    ]);
    expect(not).toEqual([{ title: "Kartongen", why: "shelf", shelf: "borrowed-out" }, { title: "Källaren", why: "twice" }, { title: "Utan namn", why: "unreadable" }]);
  });
  it("goes by the names of the columns, and takes the ratings with decimals too", () => {
    const now = "Book Id,Title,Author,ISBN13,My Rating,Date Read,Date Added,Exclusive Shelf,Read Count\n";
    const rated = (n: string) => readGoodreads(`${now}1,"Huset (Gatan, #1)",Ida Berg,"=""9789100000100""",${n},,2026/12/28,read,1`, "2026-12-29")!.books[0];
    expect(["4.0", "3.5", "5", "0", "0.0", "", "6.0"].map((n) => rated(n).rating)).toEqual([8, 7, 10, null, null, null, null]);
    // Quarters go up to the next half.
    expect(["3.75", "3.25", "4.75", "0.25"].map((n) => rated(n).rating)).toEqual([8, 7, 10, 1]);
    expect(["3.75", "3.5"].map((n) => rated(n).rounded)).toEqual([true, false]);
    expect(rated("4.0")).toMatchObject({ title: "Huset", status: "finished", endedOn: null, addedOn: "2026-12-28", isbns: ["9789100000100"], language: "swe", note: null });
    expect(readGoodreads(`${now}1,A,B,"=""9780000000100""",0,,,read,1\n2,C,D,"=""""",0,,,read,1`, "2026-12-29")!.books.map((b) => b.language)).toEqual(["eng", null]);
  });
  it("takes no day that hasn't been, and no other file", () => {
    expect(readGoodreads(file({ title: "A", read: "2027/01/01" }), "2026-12-29")!.books[0].endedOn).toBeNull();
    expect(readGoodreads(file({ title: "A", read: "2024/02/31" }), "2026-12-29")!.books[0].endedOn).toBeNull();
    expect(readGoodreads(file({ title: "Kallt (Rum: Ett, #2)" }), "2026-12-29")!.books[0].title).toBe("Kallt");
    expect(readGoodreads("Titel,Författare\nA,B", "2026-12-29")).toBeNull();
    expect(readGoodreads("", "2026-12-29")).toBeNull();
  });
});

describe("bringing it here", () => {
  it("shows first, saves then, and changes nothing the second time", async () => {
    const { people: [vera] } = await club(["Vera"]);
    const { id: grannen } = await vera.post<{ id: number }>("/books", { title: "Grannen", author: "Ida Berg" });
    await vera.patch(`/books/${grannen}`, { chapters: 12 });
    await vera.put(`/books/${grannen}/reading`, { status: "want" });
    const look = await vera.post<Import>("/import/goodreads/look", { csv: SHELF });
    expect(look.books).toHaveLength(5);
    expect(look.already).toEqual([]);
    expect(await vera.get<ShelfBook[]>("/shelf")).toHaveLength(1);

    await vera.post("/import/goodreads", { csv: SHELF });
    const shelf = async () => (await vera.get<ShelfBook[]>("/shelf")).map((b) => [b.book.title, b.status, b.rating, b.endedOn]).sort();
    const first = await shelf();
    expect(first).toEqual([["Grannen", "finished", 8, "2024-03-09"], ["Källaren", "finished", 6, "2022-01-01"], ["Porten", "reading", null, null], ["Taket", "given_up", 4, "2024-05-01"], ["Vinden", "want", null, null]]);
    // Read twice, but the file only knows the one day.
    expect((await vera.get<BookPage>(`/books/${grannen}`)).mine).toMatchObject({ pos: 12, again: true, line: null, earlier: [{ endedOn: null, rating: null }] });
    expect((await vera.get<GoalPage>("/goals/2024")).books).toMatchObject([{ book: { title: "Grannen" } }]);

    await vera.patch(`/books/${grannen}/reading`, { rating: 10 });
    const again = await vera.post<Import>("/import/goodreads", { csv: SHELF });
    expect(again.books).toEqual([]);
    expect(again.already).toHaveLength(5);
    expect((await vera.get<BookPage>(`/books/${grannen}`)).mine).toMatchObject({ rating: 10, earlier: [{}] });
    expect(await shelf()).toHaveLength(5);
    await vera.post("/import/goodreads", { csv: "hej" }, 400);
  });

  it("keeps the reviews to oneself, and says nothing in the talk", async () => {
    const { id, people: [vera, sixten], admin } = await club(["Vera", "Sixten"]);
    await vera.post("/import/goodreads", { csv: SHELF });
    const { book } = (await vera.get<ShelfBook[]>("/shelf")).find((b) => b.book.title === "Grannen")!;
    expect((await vera.get<BookPage>(`/books/${book.id}`)).mine?.note).toContain("MÖRDAREN");
    expect(await vera.get<string>("/me/export").then((e) => JSON.stringify(e))).toContain("MÖRDAREN");
    await sixten.post(`/books/${book.id}/finish`);
    for (const b of [sixten, admin]) for (const secret of ["MÖRDAREN", "Lånad"]) expect(await everything(b, book.id, id)).not.toContain(secret);
    const page = await sixten.get<BookPage>(`/books/${book.id}`);
    expect(page).toMatchObject({ all: { rating: 8 }, verdicts: [{ by: { name: "Vera" }, rating: 8, line: null }] });
    for (const scope of ["club", "all"]) expect((await sixten.get<Feed>(`/feed?scope=${scope}`)).items.map((i) => i.by.name)).toEqual(["Sixten"]);
    expect((await sixten.get<Home>("/home")).popular).toEqual([]);
    // Thrown away, it is gone; the rating stays.
    await vera.del(`/books/${book.id}/note`);
    expect((await vera.get<BookPage>(`/books/${book.id}`)).mine).toMatchObject({ note: null, rating: 8 });
  });

  it("fetches the covers afterwards, one for each new book", async () => {
    const asked: string[] = [];
    const data = Buffer.alloc(1200);
    const catalogue = { ...noCatalogue, coverFor: async ({ isbns }: { isbns: string[] }) => { asked.push(...isbns); return isbns[0].endsWith("1") ? null : { type: "image/jpeg", data }; } };
    const { db, people: [vera] } = await club(["Vera"]);
    const make = async (title: string) => (await vera.post<{ id: number }>("/books", { title, author: "Ida Berg" })).id;
    await dressImported(db, catalogue, [{ id: await make("A"), isbns: ["9789100000100", "9100000100"] }, { id: await make("B"), isbns: [] }, { id: await make("C"), isbns: ["9789100000101"] }], 0);
    expect(asked).toEqual(["9789100000100", "9789100000101"]);
    expect(db.select({ id: covers.bookId }).from(covers).all()).toHaveLength(1);
  });
});
