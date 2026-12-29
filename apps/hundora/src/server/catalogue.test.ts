import { describe, expect, it, vi } from "vitest";
import { cleanBlurb, createCatalogue, type Fetch } from "./catalogue";

const LIBRIS_SWE = { xsearch: { list: [
  { title: "Björnstad · D. 2", creator: "Backman, Fredrik, 1981-", isbn: "9789175413624", date: "2017", language: "swe" },
  { title: "Björnstad", creator: "Backman, Fredrik, 1981-", isbn: "9789175037240", date: ["[2017]", "2017"], language: "swe" },
  { title: "Björnstad : roman", creator: "Backman, Fredrik", isbn: ["9789164205094"], date: "2016", language: "swe" },
  { title: "Beszéd", creator: "Backman, Fredrik", date: "2020", language: "hun" },
  { title: "Utan upphov", date: "2020", language: "swe" },
] } };
const OPEN = { docs: [
  { key: "/works/OL1W", title: "The Scandal: Published as Beartown", author_name: ["Fredrik Backman"], first_publish_year: 2017, cover_i: 1, edition_count: 14, editions: { docs: [{ title: "Beartown", language: ["eng"], cover_i: 2 }] } },
  { key: "/works/OL2W", title: "Björnstad", author_name: ["Fredrik Backman"], first_publish_year: 2016, cover_i: 3, edition_count: 2, editions: { docs: [{ title: "Björnstad", language: ["swe"], cover_i: 3 }] } },
  { title: "Summary of Björnstad", author_name: ["Någon"], edition_count: 1 },
] };
const answer = (v: unknown) => new Response(JSON.stringify(v), { headers: { "content-type": "application/json" } });
const web = (over: (url: string) => Response | Promise<Response> | undefined = () => undefined) =>
  vi.fn(async (u: string | URL | Request) => {
    const url = String(u);
    return (await over(url)) ?? answer(url.includes("openlibrary") ? OPEN : url.includes("swe") ? LIBRIS_SWE : { xsearch: { list: [] } });
  }) as unknown as Fetch;

describe("finding a book", () => {
  it("puts the editions together and takes the cover from the edition with the same title", async () => {
    const { found, partial } = await createCatalogue(web()).search("björnstad");
    expect(partial).toBe(false);
    expect(found[0]).toEqual({ title: "Björnstad", author: "Fredrik Backman", year: 2016, language: "swe", source: "libris", work: "OL2W", coverId: 3, isbns: ["9789175037240", "9789164205094"] });
    expect(found.map((f) => f.title)).not.toContain("Beszéd");
    expect(found.some((f) => f.title.includes("Summary"))).toBe(false);
  });

  it("doesn't put the English cover on a Swedish book", async () => {
    const doc = { key: "/works/OL3W", title: "Utvandrarna", author_name: ["Vilhelm Moberg"], cover_i: 9, edition_count: 30, editions: { docs: [{ title: "Utvandrarna", language: ["swe"] }] } };
    const { found } = await createCatalogue(web((url) => (url.includes("openlibrary") ? answer({ docs: [doc] }) : undefined))).search("utvandrarna");
    expect(found).toMatchObject([{ title: "Utvandrarna", coverId: null, work: "OL3W" }]);
  });

  it("offers the Swedish editions' covers first", async () => {
    const entries = [{ covers: [1], languages: [{ key: "/languages/ger" }] }, { covers: [2], languages: [{ key: "/languages/eng" }] }, { covers: [3, 4], languages: [{ key: "/languages/swe" }] }, { covers: [-1] }, {}];
    const c = createCatalogue(web(() => answer({ entries })));
    expect(await c.coversOf("OL3W")).toEqual([3, 2, 1]);
    expect(await c.coversOf("../x")).toEqual([]);
  });

  it("finds the Swedish book by its English title, and says so", async () => {
    const swe = [{ title: "Hembiträdet", creator: "McFadden, Freida", language: "swe" }, { title: "Hembiträdet", creator: "McFadden, Freida, 1980-", language: "swe" }, { title: "Pigan i huset", creator: "Lind, Omar", language: "swe" }, { title: "The housemaid", creator: "McFadden, Freida", language: "swe" }];
    const eng = [{ title: "The housemaid", creator: "McFadden, Freida", language: "eng" }, { title: "The housemaid", creator: "Ezike, Bo", language: "eng" }];
    const c = createCatalogue(web((url) => (url.includes("openlibrary") ? answer({}) : answer({ xsearch: { list: decodeURIComponent(url).includes("språk:swe") ? swe : eng } }))));
    expect((await c.search("the housemaid")).found.map((f) => [f.title, f.translated])).toEqual([["The housemaid", undefined], ["Hembiträdet", true], ["The housemaid", undefined]]);
    // A Swedish title brings nothing along.
    expect((await c.search("hembiträdet")).found.map((f) => [f.title, f.translated])).toEqual([["Hembiträdet", undefined]]);
  });

  it("puts what someone wrote before what was written about them", async () => {
    const list = [{ title: "Vilhelm Moberg", creator: "Holmes, Philip", language: "swe" }, { title: "Raskens", creator: "Moberg, Vilhelm, 1898-1973", language: "swe" }];
    const c = createCatalogue(web((url) => (url.includes("openlibrary") ? answer({}) : url.includes("swe") ? answer({ xsearch: { list } }) : undefined)));
    expect((await c.search("moberg")).found.map((f) => f.title)).toEqual(["Raskens", "Vilhelm Moberg"]);
  });

  it("puts the book called just that before those by somebody with that name", async () => {
    const list = [{ title: "Lägg av!", creator: "Björnstad, Ida", language: "swe" }, { title: "Björnstad", creator: "Backman, Fredrik", language: "swe" }];
    const c = createCatalogue(web((url) => (url.includes("openlibrary") ? answer({}) : url.includes("swe") ? answer({ xsearch: { list } }) : undefined)));
    expect((await c.search("björnstad")).found.map((f) => f.title)).toEqual(["Björnstad", "Lägg av!"]);
  });

  it("answers with what there is when a catalogue is down, and asks again next time", async () => {
    vi.spyOn(console, "warn").mockImplementation(() => {});
    const get = web((url) => (url.includes("openlibrary") ? new Response("", { status: 503 }) : undefined));
    const c = createCatalogue(get);
    expect(await c.search("björnstad")).toMatchObject({ partial: true, found: [{ title: "Björnstad", coverId: null }] });
    await c.search("björnstad");
    expect(get).toHaveBeenCalledTimes(6);
  });

  it("remembers an answer, and asks nobody about nothing", async () => {
    const get = web();
    const c = createCatalogue(get);
    await c.search("Björnstad");
    await c.search("björnstad ");
    expect(get).toHaveBeenCalledTimes(3);
    expect(await c.search(" ?! ")).toEqual({ found: [], partial: false });
    expect(get).toHaveBeenCalledTimes(3);
  });

  it("only keeps real pictures, and looks by ISBN when there is no number", async () => {
    const jpeg = () => new Response(new Uint8Array(5000), { headers: { "content-type": "image/jpeg" } });
    const c = createCatalogue(web((url) => (url.includes("/isbn/222") ? jpeg() : url.includes("covers") ? new Response("", { status: 404 }) : undefined)));
    expect((await c.coverFor({ coverId: 9, isbns: ["111", "222"] }))?.data.length).toBe(5000);
    expect(await c.coverFor({ coverId: null, isbns: ["111"] })).toBeNull();
    const html = createCatalogue(web(() => new Response("x".repeat(5000), { headers: { "content-type": "text/html" } })));
    expect(await html.cover(1, "M")).toBeNull();
  });
});

describe("finding a book by its number", () => {
  const swe = { title: "Kallocain", creator: "Boye, Karin, 1900-1941", isbn: "9789100117610", date: "2007", language: "swe" };
  const eng = { title: "Dune", creator: "Herbert, Frank", isbn: "9780441013593", date: "2005", language: "eng" };
  const doc = { key: "/works/OL893414W", title: "Dune", author_name: ["Frank Herbert"], first_publish_year: 1965, cover_i: 1, edition_count: 156, editions: { docs: [{ title: "Dune", language: ["eng"], cover_i: 2 }] } };
  const shops = (list: object[], docs: object[] = []) => web((url) => answer(url.includes("openlibrary") ? { docs } : { xsearch: { list } }));

  it("shows it, though the number says nothing about the title, with or without hyphens", async () => {
    for (const q of ["9789100117610", "978-91-0-011761-0", "ISBN 978 91 0 011761 0"]) {
      const get = shops([swe, { ...swe, title: "En annan", isbn: "9789177238317" }]);
      expect(await createCatalogue(get).search(q), q).toEqual({ partial: false, found: [{ title: "Kallocain", author: "Karin Boye", year: 2007, language: "swe", source: "libris", work: null, coverId: null, isbns: ["9789100117610"] }] });
      expect(vi.mocked(get).mock.calls.map(([u]) => decodeURIComponent(String(u)).match(/query=(.*)|q=(.*)/)?.slice(1).find(Boolean))).toEqual(["9789100117610", "isbn:9789100117610"]);
    }
  });
  it("puts what both catalogues know of an English one together, from the shorter number too", async () => {
    expect((await createCatalogue(shops([eng], [doc])).search("0-441-01359-7")).found).toEqual([{ title: "Dune", author: "Frank Herbert", year: 1965, language: "eng", source: "libris", work: "OL893414W", coverId: 2, isbns: ["9780441013593"] }]);
    // Only one of them has it, and in a third language.
    expect((await createCatalogue(shops([], [{ ...doc, editions: { docs: [{ title: "Der Wüstenplanet", language: ["ger"] }] } }])).search("9780441013593")).found).toMatchObject([{ title: "Der Wüstenplanet", isbns: ["9780441013593"] }]);
  });
  it("finds nothing by a number that is wrong, or that nobody has", async () => {
    expect((await createCatalogue(shops([swe])).search("9789100117611")).found).toEqual([]);
    expect(await createCatalogue(shops([])).search("9789100117610")).toEqual({ found: [], partial: false });
  });
});

describe("finding a series", () => {
  const cell = (value: string, lang?: string) => ({ value, ...(lang ? { "xml:lang": lang } : {}) });
  const row = (s: string, name: [string, string], n: string, title: string, by: string) => ({ s: cell(s), name: cell(...name), n: cell(n), book: cell(`${s}/${title}`), title: cell(title, "sv"), by: cell(by, "sv") });
  const beck: [string, string] = ["Martin Beck", "sv"];
  const rows = [
    row("Q1", beck, "2", "Mannen som gick upp i rök", "Sjöwall/Wahlöö"), row("Q1", ["Beck series", "en"], "1", "Roseanna", "Sjöwall/Wahlöö"), row("Q1", beck, "1", "Roseanna", "Sjöwall/Wahlöö"),
    row("Q1", beck, "1-10", "Alla böckerna", "Sjöwall/Wahlöö"), row("Q1", beck, "2.5", "Emellan", "Någon Annan"), row("Q2", ["Annat", "sv"], "1", "Roseanna", "En Annan"), row("Q2", ["Annat", "sv"], "2", "Mer", "En Annan"),
  ];
  const swedish = { title: "Roseanna", author: "Maj Sjöwall", language: "swe", work: null };
  const docs = [
    { key: "/works/OL2W", title: "Dune Messiah", author_name: ["Frank Herbert"], cover_i: 22, series_key: ["OL9L", "OL1L"], series_name: ["Box", "Dune"], series_position: ["7", "2"], editions: { docs: [{ title: "Le Messie", language: ["fre"], cover_i: 99 }] } },
    { key: "/works/OL1W", title: "Dune", author_name: ["Frank Herbert"], cover_i: 11, series_key: ["OL1L"], series_name: ["Dune"], series_position: ["1"] },
    { key: "/works/OL3W", title: "Dune 1-6", author_name: ["Frank Herbert"], series_key: ["OL1L"], series_name: ["Dune"], series_position: ["1-6"] },
  ];

  it("asks Wikidata first for a Swedish book, and only takes the series by the same writer", async () => {
    const get = web((url) => (url.includes("wikidata") ? answer({ results: { bindings: rows } }) : undefined));
    expect(await createCatalogue(get).seriesOf(swedish)).toEqual({ name: "Martin Beck", source: "wikidata", parts: [
      { num: 1, title: "Roseanna", author: "Maj Sjöwall", year: null, work: null, coverId: null }, { num: 2, title: "Mannen som gick upp i rök", author: "Maj Sjöwall", year: null, work: null, coverId: null },
      { num: 2.5, title: "Emellan", author: "Någon Annan", year: null, work: null, coverId: null },
    ] });
    expect(get).toHaveBeenCalledTimes(1);
  });

  it("asks for an English title in the ways it can be written", async () => {
    const asked: string[] = [];
    await createCatalogue(web((url) => { asked.push(decodeURIComponent(url)); return answer({}); })).seriesOf({ title: "Gone with the wind", author: "Margaret Mitchell", language: "eng", work: null });
    expect(asked.find((u) => u.includes("wikidata"))).toContain('"Gone with the wind"@en "Gone with the wind"@mul "Gone With The Wind"@en "Gone With The Wind"@mul "Gone with the Wind"@en');
  });

  it("can't be led to ask for something else by a title", async () => {
    const asked: string[] = [];
    await createCatalogue(web((url) => { asked.push(url); return answer({}); })).seriesOf({ ...swedish, title: 'A" } ?x ?y ?z . { "B\\' });
    expect(decodeURIComponent(asked[0])).toContain('"A\\" } ?x ?y ?z . { \\"B\\\\"@sv');
  });

  it("asks Open Library first for an English one, by its own number for the series, without boxes and other languages", async () => {
    const get = web((url) => (url.includes("openlibrary") ? answer({ docs: url.includes("series_key%3A") ? docs : [docs[1]] }) : answer({})));
    const s = await createCatalogue(get).seriesOf({ title: "Dune", author: "Frank Herbert", language: "eng", work: "OL1W" });
    expect(s).toEqual({ name: "Dune", source: "openlibrary", parts: [
      { num: 1, title: "Dune", author: "Frank Herbert", year: null, work: "OL1W", coverId: 11 }, { num: 2, title: "Dune Messiah", author: "Frank Herbert", year: null, work: "OL2W", coverId: 22 },
    ] });
  });

  it("is none when nobody knows, or nobody answers", async () => {
    vi.spyOn(console, "warn").mockImplementation(() => {});
    expect(await createCatalogue(web(() => answer({}))).seriesOf(swedish)).toBeNull();
    expect(await createCatalogue(web(() => new Response("", { status: 503 }))).seriesOf(swedish)).toBeNull();
  });

  it("cuts links, sources and lists of editions out of a description", () => {
    const text = "Paul reigns over **Arrakis**, and nobody is [safe](http://x.y) any more. ([source][1])\r\n\r\n----------\r\nAlso contained in:\r\n[Dune 1-6](https://z)\r\n\r\n[1]: https://w";
    expect(cleanBlurb(text)).toBe("Paul reigns over Arrakis, and nobody is safe any more.");
    expect(cleanBlurb("Short.")).toBe("");
    expect(cleanBlurb("word ".repeat(400)).length).toBeLessThan(1210);
  });
});
