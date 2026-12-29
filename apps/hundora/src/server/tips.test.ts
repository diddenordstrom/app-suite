import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createApp } from "./app";
import { noCatalogue, type Fetch } from "./catalogue";
import { createDb } from "./db";
import { tips } from "./db/schema";
import { authorFrom, byFrom, createTips, placeOf, plain, quoteFrom } from "./tips";
import { browser, config } from "./testing";
import type { BookTip } from "../shared/api";

beforeEach(() => { vi.useFakeTimers({ toFake: ["Date"] }); vi.setSystemTime(Date.parse("2027-01-13T12:00:00Z")); vi.spyOn(console, "warn").mockImplementation(() => {}); });
afterEach(() => { vi.useRealTimers(); vi.restoreAllMocks(); });

const TEXT = "<p>En hiss som luktar mandel står i ett hus utan källare, och ingen i trapphuset vill riktigt säga varför den gör det eller vem som har satt upp lappen om att den är trasig.</p>\n<p>Den är rolig &amp; hem&shy;sk på samma g&aring;ng. Läs den.</p>\n<p><strong>Tips: Greta Holm</strong></p>\n<p><strong>Översättning: Nils Ek</strong></p>";
/** Three tips, and pages with who wrote them. */
function site({ down = false, authors = ["Ida Berg", "Omar Lind", "Eva Sten"] }: { down?: boolean; authors?: (string | null)[] } = {}) {
  const asked: string[] = [];
  const state = { down };
  const get = (async (u: string) => {
    asked.push(u);
    if (state.down) throw new Error("away");
    const url = new URL(u);
    const at = Number(url.searchParams.get("offset"));
    if (url.pathname.startsWith("/wp-json/")) return new Response(JSON.stringify([{ link: `https://vilaser.se/boktips/bok-${at}/`, title: { rendered: `Bok ${at}` }, content: { rendered: TEXT } }]), { headers: { "x-wp-total": "3" } });
    const author = authors[Number(url.pathname.match(/bok-(\d)/)![1])];
    return new Response(`<h1>Bok</h1>${author ? `<p class="author">${author}</p>` : ""}`);
  }) as unknown as Fetch;
  return { get, asked, state };
}

describe("a tip from Vi Läser", () => {
  it("takes one short sentence of theirs and leaves the rest", () => {
    const text = plain(TEXT.replace("&aring;", "å"));
    expect(quoteFrom(text)).toBe("Den är rolig & hemsk på samma gång.");
    expect(byFrom(text)).toBe("Greta Holm");
    expect(quoteFrom("Kort. Ännu kortare.")).toBeNull();
    expect(authorFrom('<p class="author">Jonas Ek &amp; <b>Lo Berg</b></p>')).toBe("Jonas Ek & Lo Berg");
    expect(authorFrom("<p>Ingen</p>")).toBeNull();
  });
  it("goes through them all before any comes back", () => {
    const seen = new Set(Array.from({ length: 952 }, (_, i) => placeOf(new Date(Date.parse("2027-01-01") + i * 86_400_000).toISOString().slice(0, 10), 952)));
    expect(seen.size).toBe(952);
  });
  it("is asked for once a day, at their place and nowhere else, and is the same after a restart", async () => {
    const db = createDb(":memory:");
    const { get, asked } = site();
    const tip = createTips(db, noCatalogue, get);
    expect(tip().tip).toBeNull();
    await tip().asked;
    const first = tip().tip!;
    expect(first).toMatchObject({ day: "2027-01-13", by: "Greta Holm", found: null });
    expect(asked).toHaveLength(3);
    expect(asked.every((u) => u.startsWith("https://vilaser.se/"))).toBe(true);
    expect(createTips(db, noCatalogue, get)().tip).toEqual(first);
    expect(asked).toHaveLength(3);
    // The day after there is another. Theirs is kept no longer than it takes to know that it has been here.
    vi.setSystemTime(Date.parse("2027-01-14T12:00:00Z"));
    await tip().asked;
    expect(tip().tip!.url).not.toBe(first.url);
    expect(JSON.stringify(db.select().from(tips).all())).not.toContain("mandel");
  });
  it("shows the last one while they are away, and doesn't nag", async () => {
    const db = createDb(":memory:");
    const { get, asked, state } = site();
    const tip = createTips(db, noCatalogue, get);
    await tip().asked;
    state.down = true;
    asked.length = 0;
    vi.setSystemTime(Date.parse("2027-01-14T12:00:00Z"));
    await tip().asked;
    expect(tip().tip!.day).toBe("2027-01-13");
    await tip().asked;
    expect(asked).toHaveLength(1);
  });
  it("tries another when nobody has written it", async () => {
    const db = createDb(":memory:");
    const { get } = site({ authors: [null, null, "Eva Sten"] });
    const tip = createTips(db, noCatalogue, get);
    for (let d = 13; d < 16; d++) { vi.setSystemTime(Date.parse(`2027-01-${d}T12:00:00Z`)); await tip().asked; }
    expect(db.select().from(tips).all().map((x) => x.author)).toEqual(["Eva Sten"]);
  });
  it("knows if the book is here, and what the reader has done with it", async () => {
    const db = createDb(":memory:");
    const tip = createTips(db, noCatalogue, site().get);
    await tip().asked;
    const vera = browser(createApp(db, config, noCatalogue, undefined, undefined, undefined, tip));
    const { title, author } = (await vera.get<BookTip>("/tip"));
    expect(await vera.get("/tip")).toMatchObject({ here: null, status: null });
    const { id } = await vera.post<{ id: number }>("/books", { title, author });
    await vera.put(`/books/${id}/reading`, { status: "want" });
    expect(await vera.get("/tip")).toMatchObject({ here: { id }, status: "want" });
  });
});
