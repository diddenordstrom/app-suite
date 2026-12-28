import { describe, expect, it, vi } from "vitest";
import { createCatalogue, type Fetch } from "./catalogue";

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

  it("puts what someone wrote before what was written about them", async () => {
    const list = [{ title: "Vilhelm Moberg", creator: "Holmes, Philip", language: "swe" }, { title: "Raskens", creator: "Moberg, Vilhelm, 1898-1973", language: "swe" }];
    const c = createCatalogue(web((url) => (url.includes("openlibrary") ? answer({}) : url.includes("swe") ? answer({ xsearch: { list } }) : undefined)));
    expect((await c.search("moberg")).found.map((f) => f.title)).toEqual(["Raskens", "Vilhelm Moberg"]);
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
