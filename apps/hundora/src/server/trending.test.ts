import { afterEach, describe, expect, it, vi } from "vitest";
import { climbing, createCatalogue, hotBooks, noCatalogue, type Fetch } from "./catalogue";
import { club } from "./testing";
import { createTrending } from "./trending";
import type { Found, Hot } from "../shared/api";

afterEach(() => { vi.useRealTimers(); vi.restoreAllMocks(); });
const doc = (n: number, title: string, by: string, edition: string, language: string, cover = n) => ({ key: `/works/OL${n}W`, title, author_name: [by], cover_i: 900 + n, editions: { docs: [{ title: edition, language: [language], cover_i: cover }] } });
const book = (title: string): Found => ({ title, author: "Ida Berg", year: 2020, language: "swe", source: "openlibrary", work: "OL1W", coverId: null, isbns: [] });

describe("what the world reads", () => {
  it("leaves out what always stands that high", () => {
    expect(climbing(["vanor", "dyn", "ny", "lag"], ["vanor", "lag", "x", "dyn"])).toEqual(["dyn", "ny"]);
  });

  it("takes the Swedish edition, else the English, and one book for each author", () => {
    const keys = [1, 2, 3, 4, 5].map((n) => `/works/OL${n}W`);
    const sv = [doc(1, "The Kite Runner", "Khaled Hosseini", "Flyga drake", "swe"), doc(2, "O Alquimista", "Paulo Coelho", "Alchemik", "pol"), doc(3, "Lights Out / Caught Up", "Navessa Allen", "Lights Out", "eng"), doc(4, "Ett", "Khaled Hosseini", "Ett", "swe"), doc(5, "Bara tysk", "Någon", "Nur", "ger")];
    const en = [doc(1, "The Kite Runner", "Khaled Hosseini", "The Kite Runner", "eng"), doc(2, "O Alquimista", "Paulo Coelho", "the Alchemist Collector's Edition", "eng", 22), doc(3, "Lights Out / Caught Up", "Navessa Allen", "Lights Out", "eng"), doc(5, "Bara tysk", "Någon", "Nur", "ger")];
    expect(hotBooks(keys, sv, en).map((b) => [b.title, b.coverId])).toEqual([["Flyga drake", 1], ["The Alchemist", 22]]);
  });

  it("asks Open Library and nobody else", async () => {
    const asked: string[] = [];
    const get = (async (u: string) => {
      asked.push(u);
      const works = u.includes("weekly") ? [{ key: "/works/OL1W" }, { key: "/works/OL2W" }, { key: "bad" }] : [{ key: "/works/OL1W" }];
      return new Response(JSON.stringify(u.includes("/trending/") ? { works } : { docs: [doc(2, "Two", "B", "Two", "eng")] }));
    }) as unknown as Fetch;
    expect((await createCatalogue(get).trending()).map((b) => b.title)).toEqual(["Two"]);
    expect(asked).toHaveLength(4);
    expect(asked.every((u) => u.startsWith("https://openlibrary.org/"))).toBe(true);
  });

  it("asks seldom, and keeps what it had when there is no answer", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.spyOn(console, "warn").mockImplementation(() => {});
    const ask = vi.fn(async () => [book("Ett")]);
    const get = createTrending({ ...noCatalogue, trending: ask });
    await Promise.all([get(), get()]);
    await get();
    expect(ask).toHaveBeenCalledTimes(1);
    ask.mockRejectedValue(new Error("away"));
    vi.setSystemTime(Date.now() + 13 * 3600_000);
    expect((await get()).map((b) => b.title)).toEqual(["Ett"]);
    await new Promise((r) => setTimeout(r));
    await get();
    expect(ask).toHaveBeenCalledTimes(2);
  });

  it("says which are here already, and is empty when nobody answers", async () => {
    const { people: [vera] } = await club(["Vera"], { catalogue: { ...noCatalogue, trending: async () => [book("Ett"), book("Två")] } });
    const { id } = await vera.post<{ id: number }>("/books", { title: "Två", author: "Ida Berg" });
    expect(await vera.get<Hot[]>("/trending")).toMatchObject([{ here: null, found: { title: "Ett" } }, { here: { id } }]);
    vi.spyOn(console, "warn").mockImplementation(() => {});
    const away = await club(["Vera"], { catalogue: { ...noCatalogue, trending: async () => { throw new Error("away"); } } });
    expect(await away.people[0].get("/trending")).toEqual([]);
  });
});
