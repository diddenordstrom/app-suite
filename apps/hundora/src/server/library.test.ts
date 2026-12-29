/** The library in here is made up, and so are its answers; their forms are those that real ones were seen to have. */
import { describe, expect, it } from "vitest";
import { createOutside, OutsideError, type Outside } from "@homelab/server-kit";
import type { Fetch } from "./catalogue";
import { copiesFrom, createLibraries, demoLibraries, editionsOf, fromLibraryDatabase } from "./library";
import { club, everything } from "./testing";
import type { Club, LibraryAnswer, PickPage, Reach } from "../shared/api";

const BOOK = { title: "Grannen", author: "Ida Berg" };
const field = (tag: string, subs: Record<string, string>) => `<datafield ind1=" " ind2=" " tag="${tag}">${Object.entries(subs).map(([c, v]) => `<subfield code="${c}">${v}</subfield>`).join("")}</datafield>`;
interface Made { id: string; isbn?: string; title?: string; by?: string; genre?: string; lang?: string; year?: string; form?: string; more?: string; pages?: string }
const record = ({ id, isbn, title = "Grannen /", by = "Berg, Ida,", genre = "Romaner", lang = "swe", year = "2020", form = "||||", more = "", pages = "201 sidor" }: Made) =>
  `<record><leader> cam</leader><controlfield tag="001">${id}</controlfield><controlfield tag="008">200101s${year}    sw ||||||${form}|000 f|${lang}|d</controlfield>${isbn ? field("020", { a: isbn }) : ""}${field("100", { a: by, 4: "aut" })}${field("245", { a: title, c: "Ida Berg &amp; Co." })}${field("300", { a: pages })}${field("655", { a: genre })}${more}</record>`;
const marc = (...r: Made[]) => `<xsearch><collection>${r.map(record).join("")}</collection></xsearch>`;
const items = (...list: [status: string, place?: string, more?: string][]) =>
  `<?xml version="1.0" encoding="ISO-8859-1"?><Item_Information xmlns:xsi="x">${list.map(([status, place = "Vuxen", more = ""], i) => `<Item><Item_No>${i + 1}</Item_No><Location>${place}</Location><Status>${status}</Status><Status_Date></Status_Date>${more}</Item>`).join("")}</Item_Information>`;

describe("the library database", () => {
  const row = (ils: object, more: object = {}) => fromLibraryDatabase([{ sigel: "Lby", name: "Lindby stadsbibliotek", alive: true, address: [{ city: "" }, { city: "LINDBY" }], ils: [ils], ...more }])[0];
  it("gives an address only when it can be asked about an edition, over https", () => {
    expect(row({ item_status_url: "http://lindby.example/s?isbn=%ISBN%", opacsyntax_isbn: "https://lindby.example/sok?q=%ISBN%" })).toEqual({ id: "Lby", name: "Lindby stadsbibliotek", town: "Lindby", shows: true, status: "https://lindby.example/s?isbn=%ISBN%", link: "https://lindby.example/sok?q=%ISBN%" });
    for (const url of ["https://lindby.example/#/", "ftp://lindby.example/%ISBN%", "https://a:b@lindby.example/%ISBN%", "https://lindby.example:8443/%ISBN%", "javascript:alert('%ISBN%')", "", null]) expect(row({ item_status_url: url, catalogue_url: "https://lindby.example/" }), String(url)).toMatchObject({ shows: false, status: null });
  });
  it("leaves out those that are closed or lead nowhere, and never hands a phone anything but a web address", () => {
    expect(row({}, { alive: false, url: "https://lindby.example" })).toBeUndefined();
    expect(row({ opacsyntax_isbn: "javascript:alert(1)//%ISBN%" })).toBeUndefined();
    expect(row({ opacsyntax_isbn: "javascript:alert(1)" }, { url: "http://lindby.example/" })).toMatchObject({ link: "http://lindby.example/" });
  });
});

describe("the link", () => {
  const link = (name: string, opacsyntax_isbn: string) => fromLibraryDatabase([{ sigel: "Lby", name: "Lindby", ils: [{ name, opacsyntax_isbn, catalogue_url: "https://lindby.example/" }] }])[0].link;
  it("is put right where it is known to be wrong for a system, on the library's own host", () => {
    expect(link("quria", "https://lindby.example/search?isbn=%ISBN%")).toBe("https://lindby.example/web/arena/search?p_p_state=normal&p_p_lifecycle=1&p_p_action=1&p_p_id=searchResult_WAR_arenaportlets&p_p_mode=view&search_query=%ISBN%");
    for (const [name, url] of [["quria", "https://lindby.example/search?search_query=number_index%3A%ISBN%"], ["koha", "https://lindby.example/search?isbn=%ISBN%"]]) expect(link(name, url)).toBe(url);
    // One that has no place for a number leads to the library, like none at all.
    expect(link("quria", "https://lindby.example/search?isbn=")).toBe("https://lindby.example/");
  });
});

describe("the editions", () => {
  const kinds = (...r: Made[]) => editionsOf(marc(...r), BOOK).map((e) => [e.id, e.kind, e.language]);
  it("tells the novel from other things with its title", () => {
    expect(kinds({ id: "a" }, { id: "b", lang: "eng" }, { id: "c", genre: "Lättläst" }, { id: "d", genre: "Tecknade serier" }, { id: "e", form: "||6|", genre: "" }, { id: "f", lang: "dan" }, { id: "g", genre: "Dramatik" }, { id: "h", more: field("700", { a: "Lind, Omar,", 4: "adp" }) }))
      .toEqual([["a", "book", "swe"], ["b", "book", "eng"], ["c", "easy", "swe"], ["d", "comic", "swe"], ["e", "comic", "swe"], ["f", "language", "dan"], ["g", "other", "swe"], ["h", "other", "swe"]]);
  });
  it("keeps to the book that was asked about", () => {
    expect(kinds({ id: "a", title: "Grannen :" }, { id: "b", title: "Grannen. 2" }, { id: "c", by: "Lind, Omar," }, { id: "d", title: "GRANNEN (svensk utgåva) /" })).toEqual([["a", "book", "swe"], ["d", "book", "swe"]]);
    expect(editionsOf(marc({ id: "a", isbn: "978-91-0000-000-1 (inb.)", genre: "Lättläst", pages: "90 sidor", more: field("700", { a: "Lind, Omar,", 4: "adp" }) }), BOOK)[0]).toMatchObject({ isbn: "9789100000001", pages: 90, by: "Omar Lind" });
  });
});

describe("a library's words", () => {
  const states = (xml: string, how: BufferEncoding = "utf8") => copiesFrom(Buffer.from(xml, how))?.map((c) => c.state);
  it("are understood as they come", () => {
    expect(states(items(["Tillgänglig"], ["Ej utlånad"], ["available"], ["Utlånad"], ["Utlånad till 2027-01-07"], ["Ej tillgänglig"], ["Beställd"], [""]))).toEqual(["in", "in", "in", "out", "out", "away", "away", "away"]);
    // As declared, and as not.
    expect(states(items(["Tillgänglig"], ["Utlånad"]), "latin1")).toEqual(["in", "out"]);
    expect(states(items(["Tillg&#228;nglig"]))).toEqual(["in"]);
  });
  it("say when a copy can't be borrowed", () => {
    expect(states(items(["Tillgänglig", "Magasin", "<Loan_Policy>Ej hemlån</Loan_Policy>"], ["Tillgänglig", "Hall", "<Loan_Policy>Hemlån</Loan_Policy>"], ["available", 'Hall, <span class="x">Unavailable</span>']))).toEqual(["stays", "in", "away"]);
  });
  it("are nothing when it is another kind of page", () => {
    expect(copiesFrom(Buffer.from("<html>Logga in</html>"))).toBeNull();
    expect(copiesFrom(Buffer.from("<x><Item_Information/></x>"))).toEqual([]);
    expect(copiesFrom(Buffer.from(items(["Tillgänglig", " Lindby - <b>Hylla &amp; vägg</b>"])))![0].place).toBe("Lindby - Hylla & vägg");
  });
});

/** A town with one library, that has what `books` says, and answers what `status` says for each number. */
function lindby(books: Made[], status: Record<string, string | null>, url = "https://lindby.example/s?isbn=%ISBN%") {
  const asked: string[] = [];
  const get = (async (address: string | URL | Request) => {
    const u = String(address);
    asked.push(u);
    if (u.startsWith("https://bibdb.libris.kb.se/")) return Response.json({ libraries: /sigel=Lby$|folkbib&start=0$/.test(u) ? [{ sigel: "Lby", name: "Lindby stadsbibliotek", alive: true, address: [{ city: "Lindby" }], ils: [{ item_status_url: url, opacsyntax_isbn: "https://lindby.example/sok?q=%ISBN%" }] }] : [] });
    if (u.startsWith("https://libris.kb.se/xsearch")) return new Response(marc(...books));
    throw new Error("nobody there");
  }) as Fetch;
  const outside: Outside = async (address, ask) => {
    asked.push(address);
    expect(ask.hops ?? 0).toBe(0);
    const body = status[new URL(address).searchParams.get("isbn") ?? ""];
    if (body === undefined) throw new OutsideError("failed");
    return { url: address, status: body === null ? 404 : 200, type: "", data: Buffer.from(body ?? "") };
  };
  return { asked, get, outside, libraries: createLibraries(get, outside) };
}
const [A, B, C] = ["9789100000001", "9789100000002", "9789100000003"];

describe("asking", () => {
  it("counts the novel, and shows the rest apart", async () => {
    const { libraries } = lindby([{ id: "a", isbn: A }, { id: "b", isbn: B, lang: "eng" }, { id: "c", isbn: C, genre: "Lättläst", pages: "90 sidor" }],
      { [A]: items(["Tillgänglig", "Magasin"], ["Utlånad"]), [B]: items(["Tillgänglig", "Engelska"]), [C]: items(["Tillgänglig"], ["Tillgänglig"], ["Tillgänglig"]) });
    expect(await libraries.ask("Lby", BOOK)).toMatchObject({
      name: "Lindby stadsbibliotek", has: true, link: `https://lindby.example/sok?q=${A}`,
      found: { in: 2, out: 1, stored: 1, languages: [{ language: "swe", in: 1, out: 1 }, { language: "eng", in: 1, out: 0 }], versions: [{ kind: "easy", in: 3, pages: 90 }], more: false },
    });
  });

  it("links to an edition that is in, before one that is lent, and never to the easy one first", async () => {
    const books = [{ id: "a", isbn: A, year: "2024" }, { id: "b", isbn: B, year: "1980" }, { id: "c", isbn: C, genre: "Lättläst" }];
    const link = async (status: Record<string, string>, list: Made[] = books) => { const r = await lindby(list, status).libraries.ask("Lby", BOOK); return [r?.isbn, r?.direct, r?.link?.split("=")[1]]; };
    const [there, lent] = [items(["Tillgänglig"]), items(["Utlånad"])];
    expect(await link({ [A]: lent, [B]: there, [C]: there })).toEqual([B, true, B]);
    expect(await link({ [A]: lent, [B]: lent, [C]: there })).toEqual([A, true, A]);
    expect(await link({ [B]: lent, [C]: there })).toEqual([B, true, B]);
    // No number to look for: the library's front page.
    expect(await lindby([{ id: "a" }], {}).libraries.ask("Lby", BOOK)).toMatchObject({ isbn: null, direct: false, link: "https://lindby.example" });
  });

  it("counts a copy once, also when two editions answer for it", async () => {
    const same = items(["Tillgänglig", "Vuxen", "<UniqueItemId>17</UniqueItemId>"]);
    const { libraries } = lindby([{ id: "a", isbn: A }, { id: "b", isbn: B }], { [A]: same, [B]: same });
    expect((await libraries.ask("Lby", BOOK))?.found).toMatchObject({ in: 1, places: [{ place: "Vuxen", in: 1 }] });
  });

  it("asks once for a while, however many look, and sends only the title and the numbers", async () => {
    const { libraries, asked } = lindby([{ id: "a", isbn: A }], { [A]: items(["Tillgänglig"]) });
    await Promise.all([1, 2, 3].map(() => libraries.ask("Lby", BOOK)));
    await libraries.ask("Lby", BOOK);
    expect(asked).toEqual(["https://bibdb.libris.kb.se/api/lib?level=full&sigel=Lby", `https://libris.kb.se/xsearch?format=marcxml&n=50&query=${encodeURIComponent("grannen ida berg mat:bok bib:Lby")}`, `https://lindby.example/s?isbn=${A}`]);
  });

  it("still has the link when the library says nothing, or something else", async () => {
    for (const status of [{}, { [A]: null }, { [A]: "<html>" }, { [A]: items() }]) {
      expect(await lindby([{ id: "a", isbn: A }], status).libraries.ask("Lby", BOOK)).toMatchObject({ has: true, link: `https://lindby.example/sok?q=${A}`, found: null });
    }
    expect(await lindby([], {}).libraries.ask("Lby", BOOK)).toMatchObject({ has: false, found: null });
    // One that answers for some of it says so.
    expect((await lindby([{ id: "a", isbn: A }, { id: "b", isbn: B }], { [A]: items(["Tillgänglig"]) }).libraries.ask("Lby", BOOK))?.found).toMatchObject({ in: 1, more: true });
  });

  it("can't be used to look around on the inside", async () => {
    for (const url of ["https://127.0.0.1/%ISBN%", "https://10.0.0.7/%ISBN%", "https://localhost/%ISBN%", "https://[::1]/%ISBN%"]) {
      const { get } = lindby([{ id: "a", isbn: A }], {}, url);
      const tried: unknown[] = [];
      const real = createOutside();
      const guarded: Outside = (address, ask) => real(address, ask).catch((e: unknown) => { tried.push((e as OutsideError).why); throw e; });
      expect((await createLibraries(get, guarded).ask("Lby", BOOK))?.found, url).toBeNull();
      expect(tried, url).toEqual(["inside"]);
    }
  });

  it("finds a library by its name or its town", async () => {
    const { libraries } = lindby([], {});
    expect(await libraries.search("lindby stads")).toEqual([{ id: "Lby", name: "Lindby stadsbibliotek", town: "Lindby", shows: true }]);
    expect(await libraries.search("storby")).toEqual([]);
  });
});

describe("one's library", () => {
  it("is one's own business", async () => {
    const { id, people: [vera, sixten], admin } = await club(["Vera", "Sixten"]);
    const { id: book } = await vera.post<{ id: number }>("/books", { title: "Kallocain", author: "Karin Boye" });
    expect(await vera.get("/library")).toBeNull();
    expect(await vera.get(`/books/${book}/library`)).toBeNull();
    await vera.put("/library", { id: "Nope" }, 404);
    await vera.put("/library", { id: "Demo1" });
    expect(await vera.get<LibraryAnswer>(`/books/${book}/library`)).toMatchObject({ name: "Lindby stadsbibliotek", found: { in: 3 } });
    expect(await vera.get("/me/export")).toMatchObject({ library: { name: "Lindby stadsbibliotek" } });
    for (const b of [sixten, admin]) { expect(await everything(b, book, id)).not.toMatch(/Lindby|Demo1/); expect(await b.get(`/books/${book}/library`)).toBeNull(); }
    await vera.put("/library", { id: null });
    expect(await vera.get("/library")).toBeNull();
  });

  it("goes with the account, and doesn't take the page with it when nobody answers", async () => {
    const down = { ...demoLibraries(), ask: async () => { throw new Error("away"); } };
    const { db, admin, people: [vera] } = await club(["Vera"], { libraries: down });
    const { id: book } = await vera.post<{ id: number }>("/books", { title: "Kallocain", author: "Karin Boye" });
    await vera.put("/library", { id: "Demo1" });
    expect(await vera.get(`/books/${book}/library`)).toMatchObject({ name: "Lindby stadsbibliotek", found: null, has: null });
    await admin.post("/people/2/remove");
    expect(db.$client.prepare("select * from reader_libraries").all()).toEqual([]);
  });
});

describe("getting hold of the club's book", () => {
  it("is said by each for themselves, and forgotten when the book is another", async () => {
    const { id, admin, people: [vera, sixten], db } = await club(["Vera", "Sixten"]);
    const [one, two] = [await vera.post<{ id: number }>("/books", { title: "Kallocain", author: "Karin Boye" }), await vera.post<{ id: number }>("/books", { title: "Aniara", author: "Harry Martinson" })];
    const month = (await admin.get<Club>(`/clubs/${id}`)).turns[0].month;
    const path = `/clubs/${id}/picks/${month}`;
    await vera.get(path, 404);
    await admin.put(path, { bookId: one.id });
    await vera.put(`${path}/way`, { way: "steal" }, 400);
    await vera.put(`${path}/way`, { way: "borrow" });
    await sixten.put(`${path}/way`, { way: "have" });
    await vera.put(`${path}/way`, { way: "listen" });
    expect((await sixten.get<PickPage>(path)).people.map((p) => p.way)).toEqual([null, "listen", "have"]);
    expect((await admin.get<Club>(`/clubs/${id}`)).got).toBe(2);
    // A new placard on the same book changes nothing.
    await admin.put(path, { bookId: one.id, placard: "Ny" });
    await sixten.post(`/clubs/${id}/leave`);
    expect((await admin.get<PickPage>(path)).people.map((p) => p.way)).toEqual([null, "listen"]);
    await sixten.get(path, 404);
    await sixten.put(`${path}/way`, { way: "have" }, 404);
    await admin.put(path, { bookId: two.id });
    expect((await admin.get<PickPage>(path)).people.map((p) => p.way)).toEqual([null, null]);
    expect(db.$client.prepare("select * from pick_ways").all()).toEqual([]);
  });

  it("counts the copies on paper that the club sees, and no others", async () => {
    const { id, admin, people: [vera, sixten] } = await club(["Vera", "Sixten"]);
    const { id: book } = await vera.post<{ id: number }>("/books", { title: "Kallocain", author: "Karin Boye" });
    for (const b of [vera, sixten]) await b.post(`/books/${book}/copy`);
    const reach = () => admin.get<Reach>(`/clubs/${id}/reach/${book}`);
    expect(await reach()).toEqual({ members: 3, copies: [] });
    await vera.put(`/clubs/${id}/loans`, { shown: true });
    expect(await reach()).toMatchObject({ members: 3, copies: [{ name: "Vera" }] });
    const { id: other } = await vera.post<{ id: number }>("/clubs", { name: "Annan" });
    expect(await vera.get<Reach>(`/clubs/${other}/reach/${book}`)).toEqual({ members: 1, copies: [] });
    await admin.get(`/clubs/${other}/reach/${book}`, 404);
  });
});
