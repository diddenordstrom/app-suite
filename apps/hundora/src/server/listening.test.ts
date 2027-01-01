/** Listening somewhere else: the bookmark follows, opens nothing early, and nobody else is told that it was listened to. */
import { afterEach, describe, expect, it, vi } from "vitest";
import { OutsideError, type Outside } from "@homelab/server-kit";
import { createApp } from "./app";
import { noCatalogue } from "./catalogue";
import { createDb } from "./db";
import { createListening, serverAddress } from "./listening";
import { browser, club, config, everything } from "./testing";
import type { BookPage, Home, Listening, Me, ShelfBook, Today } from "../shared/api";

afterEach(() => { vi.useRealTimers(); });

const KEY = "NYCKELN";
const URL_ = "https://bok.example.com/audiobookshelf";
type Progress = Record<string, unknown>;

/** A server like the real one: what it answers was copied from Audiobookshelf 3.0.1, with made-up books. */
function server() {
  const state = { progress: new Map<string, Progress>(), key: KEY, down: false, asked: [] as string[], sessions: [] as Progress[] };
  const items: Record<string, [string, string, string[]]> = {
    grannen: ["Grannen ovanpå", "Ida Berg", ["Intro", ...Array.from({ length: 8 }, (_, i) => `Kapitel ${i + 1}`), "Eftertext"]],
    vind: ["Vind: en roman", "Omar Lind", ["Vind"]],
    gammal: ["Gammal", "Ida Berg", ["1", "2", "3"]],
  };
  const item = (id: string) => ({ id, mediaType: "book", media: { duration: items[id][2].length * 100, chapters: items[id][2].map((title, i) => ({ id: i, start: i * 100, end: (i + 1) * 100, title })), metadata: { title: items[id][0], authorName: items[id][1], authors: [{ name: items[id][1] }], publishedYear: "2024", isbn: null } } });
  const outside: Outside = async (address, ask) => {
    const path = address.replace(URL_, "");
    state.asked.push(path);
    if (state.down) throw new OutsideError("failed");
    const answer = (status: number, body: unknown) => ({ url: address, status, type: "application/json", data: Buffer.from(typeof body === "string" ? body : JSON.stringify(body)) });
    if (ask.headers?.authorization !== `Bearer ${state.key}`) return answer(401, "Unauthorized");
    if (path === "/api/me") return answer(200, { id: "u", username: "lyssnaren", mediaProgress: [...state.progress.values()] });
    if (path.startsWith("/api/me/listening-sessions")) {
      const page = Number(path.match(/page=(\d+)$/)![1]);
      return answer(200, { total: state.sessions.length, page, itemsPerPage: 10, sessions: [...state.sessions].sort((a, b) => Number(b.updatedAt) - Number(a.updatedAt)).slice(page * 10, page * 10 + 10) });
    }
    if (path === "/api/items/batch/get") return answer(200, { libraryItems: (JSON.parse(ask.body!) as { libraryItemIds: string[] }).libraryItemIds.map(item) });
    const id = path.match(/^\/api\/items\/(\w+)/)?.[1];
    return id && items[id] ? answer(200, item(id)) : answer(404, "Not Found");
  };
  const listen = (id: string, time: number, more: Progress = {}) => {
    const now = Date.now();
    const duration = items[id][2].length * 100;
    state.progress.set(id, { libraryItemId: id, episodeId: null, mediaItemType: "book", duration, progress: more.isFinished ? 1 : time / duration, currentTime: time, isFinished: false, hideFromContinueListening: false, ebookProgress: 0, lastUpdate: now, startedAt: now, finishedAt: more.isFinished ? now : null, ...more });
  };
  return { state, outside, listen };
}

async function setup() {
  const abs = server();
  const db = createDb(":memory:");
  const service = createListening(db, config, abs.outside);
  const c = await club(["Vera", "Sixten"], { db, listening: service });
  const [vera, sixten] = c.people;
  let clock = Date.now();
  /** Time has to pass for the server to have something new to tell. */
  const later = (ms = 60_000) => { clock += ms; vi.useFakeTimers({ toFake: ["Date"], now: clock }); };
  later();
  const connect = () => vera.post<Listening>("/listening", { url: URL_, key: KEY });
  const sync = () => vera.post<Listening>("/listening/sync");
  const bookId = async (title: string) => (await vera.get<ShelfBook[]>("/shelf")).find((b) => b.book.title === title)!.book.id;
  return { ...c, ...abs, db, service, vera, sixten, later, connect, sync, bookId, page: (id: number, who = vera) => who.get<BookPage>(`/books/${id}`) };
}

describe("connecting", () => {
  it("tries the key first, and never gives it back", async () => {
    const { vera, sixten, state, connect, db } = await setup();
    expect(await vera.get("/listening")).toBeNull();
    expect(await vera.post("/listening", { url: URL_, key: "FEL" }, 400)).toEqual({ error: "key" });
    expect((await vera.get<Me>("/me")).listens).toBe(false);
    expect(await connect()).toMatchObject({ url: URL_, moves: true, shelves: true, asks: true, error: null, books: [] });
    expect((await vera.get<Me>("/me")).listens).toBe(true);
    for (const text of [JSON.stringify(await vera.get("/listening")), JSON.stringify(await vera.get("/me/export")), JSON.stringify(db.$client.prepare("select * from listening").all())]) expect(text).not.toContain(KEY);
    expect(JSON.stringify(await vera.get("/me/export"))).toContain(URL_);
    expect(await sixten.get("/listening")).toBeNull();
    state.down = true;
    expect(await vera.post("/listening", { url: URL_, key: KEY }, 400)).toEqual({ error: "away" });
    expect((await vera.get<Listening>("/listening")).url).toBe(URL_);
    await vera.del("/listening");
    expect(await vera.get("/listening")).toBeNull();
  });
  it("takes an address as it is pasted, and no key in the clear", () => {
    expect(serverAddress(" bok.example.com/ ", [])).toBe("https://bok.example.com");
    expect(serverAddress("https://bok.example.com:13378/audiobookshelf/?x=1", [])).toBe("https://bok.example.com:13378/audiobookshelf");
    expect(serverAddress("http://10.0.0.5:13378", ["http://10.0.0.5:13378"])).toBe("http://10.0.0.5:13378");
    for (const bad of ["http://bok.example.com", "ftp://bok.example.com", "https://u:p@bok.example.com", "", "http://10.0.0.5:13379"]) expect(() => serverAddress(bad, ["http://10.0.0.5:13378"]), bad).toThrow();
  });
  it("can't be used to reach the network behind the server", async () => {
    const db = createDb(":memory:");
    const b = browser(createApp(db, config, noCatalogue));
    for (const url of ["https://127.0.0.1:1", "https://localhost:1", "https://192.168.1.1"]) expect(await b.post("/listening", { url, key: KEY }, 400), url).toEqual({ error: "inside" });
  });
  it("isn't for a demo", async () => {
    await browser(createApp(createDb(":memory:"), { ...config, authMode: "demo" })).post("/listening", { url: URL_, key: KEY }, 403);
  });
});

describe("listening", () => {
  it("puts the book on the night table and moves the bookmark, chapter by chapter", async () => {
    const { vera, sixten, listen, connect, sync, later, bookId, page } = await setup();
    listen("grannen", 150);
    await connect();
    const id = await bookId("Grannen ovanpå");
    // No chapters yet: percent, and what the file seems to have is only asked about.
    expect(await page(id)).toMatchObject({ mine: { status: "reading", pos: 15 }, heard: { suggested: 8, track: 2, tracks: 10, follow: true } });
    await vera.patch(`/books/${id}`, { chapters: 8 });
    await vera.patch(`/listening/books/${id}`, { follow: true });
    expect(await page(id)).toMatchObject({ mine: { pos: 0 }, heard: { exact: true, skip: 1, suggested: null } });
    later(); listen("grannen", 420);
    await sync();
    expect((await page(id)).mine?.pos).toBe(3);
    expect((await vera.get<Home>("/home")).heard).toMatchObject([{ book: { title: "Grannen ovanpå" }, pos: 3 }]);
    // Listening to a passage again doesn't take anything back.
    later(); listen("grannen", 210);
    await sync();
    expect((await page(id)).mine?.pos).toBe(3);
    // A friend sees the book and the chapter, not how.
    expect(await page(id, sixten)).toMatchObject({ readers: [{ by: { name: "Vera" }, pos: 3 }], heard: null });
    expect((await sixten.get<Home>("/home")).heard).toEqual([]);
  });

  it("opens a slip when its chapter has been heard to the end, and not before", async () => {
    const { id: clubId, vera, sixten, listen, connect, sync, later, bookId } = await setup();
    listen("grannen", 150);
    await connect();
    const id = await bookId("Grannen ovanpå");
    await vera.patch(`/books/${id}`, { chapters: 8 });
    await sixten.post(`/books/${id}/progress`, { pos: 4 });
    await sixten.post(`/books/${id}/slips`, { text: "HISSEN", pos: 4 });
    later(); listen("grannen", 495);
    await sync();
    expect(await everything(vera, id, clubId)).not.toContain("HISSEN");
    later(); listen("grannen", 501);
    await sync();
    expect(await everything(vera, id, clubId)).toContain("HISSEN");
    // Nothing about the server or the listening in what he is sent.
    for (const secret of [URL_, "\"heard\":{", "Eftertext"]) expect(await everything(sixten, id, clubId)).not.toContain(secret);
  });

  it("lets the reader have the last word", async () => {
    const { vera, listen, connect, sync, later, bookId, page } = await setup();
    listen("grannen", 420);
    await connect();
    const id = await bookId("Grannen ovanpå");
    await vera.patch(`/books/${id}`, { chapters: 8 });
    await vera.patch(`/listening/books/${id}`, { follow: true });
    expect((await page(id)).mine?.pos).toBe(3);
    // Two tracks before chapter 1, not one.
    await vera.patch(`/listening/books/${id}`, { skip: 2 });
    expect(await page(id)).toMatchObject({ mine: { pos: 2 }, heard: { skip: 2, exact: true } });
    // Put back by hand, it stays there until it is asked to follow again.
    await vera.post(`/books/${id}/progress`, { pos: 1 });
    later(); listen("grannen", 720);
    await sync();
    expect(await page(id)).toMatchObject({ mine: { pos: 1 }, heard: { follow: false } });
    await vera.patch(`/listening/books/${id}`, { follow: true });
    expect((await page(id)).mine?.pos).toBe(5);
    // Read further on paper, it isn't pulled back.
    await vera.post(`/books/${id}/progress`, { pos: 7 });
    later(); listen("grannen", 730);
    await sync();
    expect(await page(id)).toMatchObject({ mine: { pos: 7 }, heard: { follow: true } });
    await vera.patch("/listening/books/99", { skip: 1 }, 404);
    await vera.patch(`/listening/books/${id}`, {}, 404);
  });

  it("asks what one thought at the end, or closes the book by itself", async () => {
    const { vera, listen, connect, sync, later, bookId, page } = await setup();
    await connect();
    later(); listen("vind", 60);
    await sync();
    const id = await bookId("Vind");
    later(); listen("vind", 100, { isFinished: true });
    await sync();
    expect(await page(id)).toMatchObject({ mine: { status: "reading", pos: 100 }, heard: { over: true } });
    await vera.post(`/books/${id}/finish`);
    expect((await page(id)).heard).toBeNull();
    // Read again, it isn't over at once.
    await vera.post(`/books/${id}/again`);
    expect(await page(id)).toMatchObject({ mine: { pos: 0 }, heard: { over: false } });
    await vera.del(`/books/${id}/again`);

    await vera.patch("/listening", { asks: false });
    later(); listen("grannen", 1000, { isFinished: true });
    await sync();
    expect((await page(await bookId("Grannen ovanpå"))).mine).toMatchObject({ status: "finished" });
  });

  it("does only what is turned on", async () => {
    const { vera, listen, connect, sync, later } = await setup();
    await connect();
    await vera.patch("/listening", { shelves: false });
    later(); listen("grannen", 420);
    await sync();
    expect(await vera.get("/shelf")).toEqual([]);
    const { id } = await vera.post<{ id: number }>("/books", { title: "Grannen ovanpå", author: "Ida Berg" });
    await vera.put(`/books/${id}/reading`, { status: "reading" });
    later(); listen("grannen", 520);
    await vera.patch("/listening", { moves: false });
    await sync();
    expect((await vera.get<BookPage>(`/books/${id}`))).toMatchObject({ mine: { pos: 0 }, heard: null });
    await vera.patch("/listening", { moves: true });
    expect((await vera.get<BookPage>(`/books/${id}`)).mine?.pos).toBe(52);
  });

  it("leaves what was before the connection, until it is asked for", async () => {
    const { vera, sixten, state, listen, connect } = await setup();
    listen("gammal", 300, { isFinished: true, finishedAt: Date.parse("2025-05-02T10:00:00Z") });
    listen("vind", 40, { lastUpdate: Date.now() - 200 * 86_400_000 });
    state.progress.set("pod", { ...state.progress.get("vind")!, libraryItemId: "pod", episodeId: "e1", mediaItemType: "podcastEpisode", lastUpdate: Date.now() });
    await connect();
    expect(await vera.get("/shelf")).toEqual([]);
    expect(await vera.get("/listening/finished")).toEqual({ books: [{ title: "Gammal", author: "Ida Berg", endedOn: "2025-05-02" }] });
    expect(await vera.post("/listening/finished")).toEqual({ count: 1 });
    expect(await vera.get<ShelfBook[]>("/shelf")).toMatchObject([{ status: "finished", endedOn: "2025-05-02", book: { title: "Gammal" } }]);
    expect(await vera.post("/listening/finished")).toEqual({ count: 0 });
    expect((await sixten.get<{ items: unknown[] }>("/feed")).items).toEqual([]);
    await sixten.get("/listening/finished", 409);
  });

  it("says when it doesn't answer, goes on when it does, and stops asking with a key that is refused", async () => {
    const { vera, state, listen, connect, sync, later, service } = await setup();
    await connect();
    state.down = true;
    expect((await sync()).error).toBe("away");
    state.down = false;
    later(); listen("vind", 30);
    await service.syncAll();
    expect(await vera.get("/listening")).toMatchObject({ error: null, books: [{ pos: 30 }] });
    state.key = "NY";
    expect((await sync()).error).toBe("key");
    const before = state.asked.length;
    await service.syncAll();
    expect(state.asked).toHaveLength(before);
    // A new key goes on where the old one was.
    expect(await vera.post<Listening>("/listening", { url: URL_, key: "NY" })).toMatchObject({ error: null, books: [{ pos: 30 }] });
    // What hasn't changed isn't asked about again.
    state.asked.length = 0;
    await sync();
    expect(state.asked).toEqual(["/api/me"]);
  });

  it("goes with the reader", async () => {
    const { db, admin, vera, listen, connect } = await setup();
    listen("grannen", 420);
    await connect();
    await admin.post("/people/2/remove");
    for (const table of ["listening", "heard"]) expect(db.$client.prepare(`select * from ${table}`).all()).toEqual([]);
    await vera.get("/listening", 401);
  });
});

describe("how long it was listened to", () => {
  const session = (id: string, start: number, minutes: number, more: Progress = {}) => ({ id, libraryItemId: "grannen", mediaType: "book", timeListening: minutes * 60 + 0.4, startedAt: start, updatedAt: start + minutes * 60_000, ...more });
  it("counts towards the day, older ones too, and asks only for what is new", async () => {
    const { vera, state, listen, connect, sync, later, db } = await setup();
    const now = Date.now();
    state.sessions.push(...Array.from({ length: 23 }, (_, i) => session(`s${i}`, now - i * 86_400_000 - 1800_000, 10)), session("podd", now - 60_000, 99, { mediaType: "podcast" }));
    listen("grannen", 250);
    await connect();
    const all = () => db.$client.prepare("select count(*) n, sum(seconds) s from listened").get();
    expect(all()).toEqual({ n: 23, s: 23 * 600 });
    expect((await vera.get<Today>("/today")).streak).toBeGreaterThanOrEqual(22);
    const asks = () => state.asked.filter((p) => p.includes("listening-sessions")).length;
    expect(asks()).toBe(3);
    await sync();
    expect(asks()).toBe(3);
    // The last one went on.
    later();
    state.sessions[0] = session("s0", now - 1800_000, 25);
    listen("grannen", 350);
    await sync();
    expect(asks()).toBe(4);
    expect(all()).toEqual({ n: 23, s: 23 * 600 + 900 });
    await vera.del("/listening");
    expect(all()).toMatchObject({ n: 0 });
  });
});
