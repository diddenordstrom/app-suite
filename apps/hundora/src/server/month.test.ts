import { afterEach, describe, expect, it, vi } from "vitest";
import { club, type Browser } from "./testing";
import type { BookPage, Club, Feed, Home, Invite } from "../shared/api";

afterEach(() => { vi.useRealTimers(); });
const at = (iso: string) => { vi.useFakeTimers({ toFake: ["Date"] }); vi.setSystemTime(new Date(iso)); };
const add = async (b: Browser, title: string) => (await b.post<{ id: number }>("/books", { title, author: "Ida Berg" })).id;

describe("the book of the month", () => {
  it("is chosen by whoever has the month, or by the host", async () => {
    at("2027-01-05T12:00:00Z");
    const { admin, id, people: [vera, sixten], code } = await club(["Vera", "Sixten"]);
    const [a, b] = [await add(vera, "Ett"), await add(vera, "Två")];
    await vera.put(`/clubs/${id}/picks/2027-01`, { bookId: a }, 403);
    await admin.put(`/clubs/${id}/picks/2027-01`, { bookId: a, placard: "Katten lever.", why: "Den fick mig att läsa igen." });
    await vera.put(`/clubs/${id}/picks/2027-02`, { bookId: b, placard: "x".repeat(61) }, 400);
    await vera.put(`/clubs/${id}/picks/2027-02`, { bookId: 999 }, 400);
    await vera.put(`/clubs/${id}/picks/2027-02`, { bookId: b });
    await vera.put(`/clubs/${id}/picks/2028-02`, { bookId: b }, 404);
    const view = async () => sixten.get<Club>(`/clubs/${id}`);
    expect((await view()).pick).toMatchObject({ month: "2027-01", by: { name: "Dev" }, book: { title: "Ett" }, placard: "Katten lever." });
    expect((await view()).turns.map((t) => t.book?.title ?? null)).toEqual(["Ett", "Två", null]);
    expect((await sixten.get<Home>("/home")).picks[0]).toMatchObject({ pick: { book: { title: "Ett" } }, joined: false, next: { name: "Sixten", month: "2027-03", me: true } });
    expect((await sixten.get<Invite>(`/in/${await code()}`)).book?.title).toBe("Ett");

    // The new month brings the new book; when nobody has chosen, the last one stays.
    at("2027-02-02T12:00:00Z");
    expect((await view()).pick?.book.title).toBe("Två");
    at("2027-03-02T12:00:00Z");
    expect((await view()).pick?.book.title).toBe("Två");
  });

  it("has the club's placard, else the admin's for the book, else none", async () => {
    at("2027-01-05T12:00:00Z");
    const { admin, id, people: [vera] } = await club(["Vera"]);
    const a = await add(vera, "Ett");
    const pick = async () => (await vera.get<Home>("/home")).picks[0].pick;
    await admin.put(`/clubs/${id}/picks/2027-01`, { bookId: a });
    expect(await pick()).toMatchObject({ own: null, placard: null });
    // Not even the one who added the book: it is seen by everyone.
    await vera.patch(`/books/${a}`, { placard: "Min" }, 403);
    await admin.patch(`/books/${a}`, { placard: "x".repeat(61) }, 400);
    await admin.patch(`/books/${a}`, { placard: "Katten lever." });
    expect(await pick()).toMatchObject({ own: null, placard: "Katten lever." });
    expect(await vera.get<BookPage>(`/books/${a}`)).toMatchObject({ placard: "Katten lever.", admin: false });
    await admin.put(`/clubs/${id}/picks/2027-01`, { bookId: a, placard: "Vår egen." });
    expect(await pick()).toMatchObject({ own: "Vår egen.", placard: "Vår egen." });
    await admin.put(`/clubs/${id}/picks/2027-01`, { bookId: a });
    await admin.patch(`/books/${a}`, { placard: "" });
    expect(await pick()).toMatchObject({ placard: null });
  });

  it("stays when the one who chose it leaves, and the others' months only move when they must", async () => {
    at("2027-01-05T12:00:00Z");
    const { admin, id, people: [vera, sixten, noor] } = await club(["Vera", "Sixten", "Noor"]);
    const [a, c] = [await add(vera, "Ett"), await add(vera, "Tre")];
    await admin.put(`/clubs/${id}/picks/2027-01`, { bookId: a });
    await sixten.put(`/clubs/${id}/picks/2027-03`, { bookId: c });
    const turns = async () => (await noor.get<Club>(`/clubs/${id}`)).turns.map((t) => [t.person.name, t.month, t.book?.title ?? null]);
    await admin.post(`/clubs/${id}/leave`);
    expect(await turns()).toEqual([["Vera", "2027-02", null], ["Sixten", "2027-03", "Tre"], ["Noor", "2027-04", null]]);
    expect((await noor.get<Club>(`/clubs/${id}`)).pick?.book.title).toBe("Ett");
    await vera.post(`/clubs/${id}/leave`);
    expect(await turns()).toEqual([["Sixten", "2027-02", "Tre"], ["Noor", "2027-03", null]]);
  });

  it("shows how far everyone has come, without what they wrote there", async () => {
    const { admin, id, people: [vera, sixten] } = await club(["Vera", "Sixten"]);
    const a = await add(vera, "Ett");
    await vera.patch(`/books/${a}`, { chapters: 20 });
    const month = (await admin.get<Club>(`/clubs/${id}`)).turns[0].month;
    await admin.put(`/clubs/${id}/picks/${month}`, { bookId: a });
    await vera.post(`/books/${a}/progress`, { pos: 14 });
    await sixten.post(`/books/${a}/finish`);
    expect((await admin.get<Club>(`/clubs/${id}`)).progress.map((p) => [p.person.name, p.pos, p.done])).toEqual([["Sixten", 20, true], ["Vera", 14, false], ["Dev", 0, false]]);
  });
});

describe("the meeting", () => {
  it("is set by anyone, answered by each, and gone when it has been", async () => {
    at("2027-01-05T12:00:00Z");
    const { id, people: [vera, sixten], code } = await club(["Vera", "Sixten"]);
    await vera.put(`/clubs/${id}/meeting`, { date: "2027-01-04" }, 400);
    await vera.put(`/clubs/${id}/meeting`, { date: "2027-01-28", place: "Hemma hos Sixten", readTo: 12 });
    const get = async () => (await sixten.get<Club>(`/clubs/${id}`)).meeting;
    const m = (await get())!;
    expect(m).toMatchObject({ date: "2027-01-28", place: "Hemma hos Sixten", readTo: 12, coming: [{ name: "Vera" }] });
    await sixten.put(`/clubs/${id}/meeting/${m.id}/coming`, { coming: true });
    await vera.put(`/clubs/${id}/meeting/${m.id}/coming`, { coming: false });
    expect((await get())?.coming.map((p) => p.name)).toEqual(["Sixten"]);
    expect((await sixten.get<Invite>(`/in/${await code()}`)).meeting).toBe("2027-01-28");
    // Changing it keeps the answers.
    await sixten.put(`/clubs/${id}/meeting`, { date: "2027-01-29", place: null });
    expect(await get()).toMatchObject({ date: "2027-01-29", place: null, coming: [{ name: "Sixten" }] });
    // Whoever leaves the club isn't coming.
    await vera.put(`/clubs/${id}/meeting/${m.id}/coming`, { coming: true });
    await vera.post(`/clubs/${id}/leave`);
    expect((await get())?.coming.map((p) => p.name)).toEqual(["Sixten"]);
    at("2027-01-30T12:00:00Z");
    expect(await get()).toBeNull();
    await sixten.put(`/clubs/${id}/meeting/${m.id}/coming`, { coming: true }, 404);
  });
});

describe("the talk", () => {
  it("has friends' slips and ends in one half, and everyone's ends in the other", async () => {
    const { admin, id, people: [vera, sixten] } = await club(["Vera", "Sixten"]);
    const a = await add(vera, "Ett");
    await vera.patch(`/books/${a}`, { chapters: 20 });
    await vera.post(`/books/${a}/progress`, { pos: 11 });
    await vera.post(`/books/${a}/slips`, { text: "LÅNGT FRAM", pos: 11 });
    await sixten.post(`/books/${a}/finish`);
    await sixten.patch(`/books/${a}/reading`, { rating: 7, line: "Törstig på mer." });
    await admin.post(`/books/${a}/progress`, { pos: 6 });
    const near = await admin.get<Feed>("/feed?scope=club");
    expect(near.people).toBe(3);
    expect(near.items.find((i) => i.what === "slip")).toMatchObject({ by: { name: "Vera" }, pos: 11, text: null, held: true, mine: 6 });
    expect(near.items.find((i) => i.what === "finished")).toMatchObject({ by: { name: "Sixten" }, text: "Törstig på mer.", rating: 7 });
    expect(near.truths).toBeNull();
    expect((await admin.get<Feed>("/feed?scope=all")).items.map((i) => i.what)).toEqual(["finished"]);

    // Sixten moves to a club of their own, and is one of everybody.
    await sixten.post("/clubs", { name: "Annan" });
    await sixten.post(`/clubs/${id}/leave`);
    await vera.post(`/books/${a}/finish`);
    await vera.patch(`/books/${a}/reading`, { rating: 10 });
    expect((await admin.get<Feed>("/feed?scope=club")).items.some((i) => i.by.name === "Sixten")).toBe(false);
    expect((await admin.get<Feed>("/feed?scope=all")).truths).toMatchObject({ friends: { rating: 10, count: 1 }, all: { rating: 8.5, count: 2 } });
    expect((await admin.get<BookPage>(`/books/${a}`)).friends?.rating).toBe(10);
  });
});
