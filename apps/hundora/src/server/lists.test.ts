import { afterEach, describe, expect, it, vi } from "vitest";
import { eq } from "drizzle-orm";
import { lists } from "./db/schema";
import { anon, club, type Browser } from "./testing";
import type { ListPage, Lists } from "../shared/api";

afterEach(() => { vi.useRealTimers(); });
const at = (iso: string) => { vi.useFakeTimers({ toFake: ["Date"] }); vi.setSystemTime(new Date(iso)); };
const add = async (b: Browser, title: string) => (await b.post<{ id: number }>("/books", { title, author: "Ida Berg" })).id;
const make = async (b: Browser, body: object) => (await b.post<{ id: number }>("/lists", { title: "Vakna nätter", ...body })).id;
const page = (b: Browser, id: number | string) => b.get<ListPage>(`/lists/${id}`);
/** Everything the lists say to somebody, their own export included. */
const heard = async (b: Browser) => {
  const all = await b.get<Lists>("/lists");
  const pages = await Promise.all([...all.mine, ...all.clubs, ...all.all].map((l) => page(b, l.id)));
  return JSON.stringify([all, pages, await b.get("/me/export")]);
};

describe("who sees a list", () => {
  it("is oneself, a club or everyone, and nobody else, the admin included", async () => {
    const { app, admin, id: cid, people: [vera, sixten, noor] } = await club(["Vera", "Sixten", "Noor"]);
    // Noor is in Hundöra, but in another club.
    await noor.post("/clubs", { name: "Annan" });
    await noor.post(`/clubs/${cid}/leave`);
    const mine = await make(vera, { title: "HEMLIG", see: "me" });
    const ours = await make(vera, { title: "KLUBBENS", see: "club", clubId: cid });
    const all = await make(vera, { title: "ALLAS", see: "all" });

    for (const b of [admin, sixten, noor]) { await b.get(`/lists/${mine}`, 404); expect(await heard(b)).not.toContain("HEMLIG"); }
    expect((await page(sixten, ours)).title).toBe("KLUBBENS");
    await noor.get(`/lists/${ours}`, 404);
    expect(await heard(noor)).not.toContain("KLUBBENS");
    expect((await noor.get<Lists>("/lists")).all.map((l) => l.title)).toEqual(["ALLAS"]);
    await anon(app).get(`/lists/${all}`, 401);

    // Made narrower, it is gone for the others at once.
    await vera.patch(`/lists/${all}`, { see: "me" });
    await noor.get(`/lists/${all}`, 404);
    expect(await heard(noor)).not.toContain("ALLAS");
  });

  it("can only be a club that one is in", async () => {
    const { admin, id: cid, people: [vera, sixten] } = await club(["Vera", "Sixten"]);
    const { id: other } = await vera.post<{ id: number }>("/clubs", { name: "Annan" });
    await sixten.post("/lists", { title: "A", see: "club", clubId: other }, 400);
    await sixten.post("/lists", { title: "A", see: "club" }, 400);
    await sixten.post("/lists", { title: "A", see: "world" }, 400);
    await admin.del(`/clubs/${cid}/members/3`);
    // Outside every club there is no everyone.
    await sixten.post("/lists", { title: "A", see: "all" }, 403);
    await make(sixten, { see: "me" });
  });

  it("ends in both directions when someone leaves or is removed", async () => {
    const { admin, id: cid, people: [vera, sixten, noor] } = await club(["Vera", "Sixten", "Noor"]);
    const [a, b] = [await add(vera, "Ett"), await add(vera, "Två")];
    const veras = await make(vera, { title: "VERAS", see: "club", clubId: cid, othersAdd: true });
    const sixtens = await make(sixten, { title: "SIXTENS", see: "club", clubId: cid, othersAdd: true });
    const open = await make(noor, { title: "ÖPPEN", see: "all", othersAdd: true });
    await vera.post(`/lists/${sixtens}/books`, { bookId: a, why: "VERA SA" });
    await sixten.post(`/lists/${veras}/books`, { bookId: b, why: "SIXTEN SA" });
    const next = (await noor.get<Lists>("/lists")).clubs[0].id;
    await vera.post(`/lists/${next}/books`, { bookId: b, why: "VERA FÖRESLOG" });
    await vera.post(`/lists/${open}/books`, { bookId: a, why: "TILL ALLA" });

    await admin.del(`/clubs/${cid}/members/2`);
    // Vera's list is hers alone again, and says so.
    await sixten.get(`/lists/${veras}`, 404);
    expect(await page(vera, veras)).toMatchObject({ see: "me", club: null, title: "VERAS" });
    await vera.get(`/lists/${sixtens}`, 404);
    await vera.get(`/lists/${next}`, 404);
    await vera.get(`/lists/${open}`, 404);
    // The books stay where they were put, but not who said what.
    expect((await page(sixten, sixtens)).items).toMatchObject([{ book: { title: "Ett" }, by: null, why: null, whyHeld: false, mayRemove: true }]);
    expect((await page(vera, veras)).items).toMatchObject([{ book: { title: "Två" }, by: null, why: null }]);
    expect(await heard(noor)).not.toContain("VERA FÖRESLOG");
    expect(await heard(vera)).not.toMatch(/SIXTEN|ÖPPEN/);
    // What Vera wrote is still hers to take along, and what she told everyone everyone heard.
    expect(await heard(vera)).toContain("VERA FÖRESLOG");
    expect((await page(noor, open)).items[0]).toMatchObject({ by: { name: "Vera" }, why: "TILL ALLA" });
    // In "Nästa bok?" the host can clear away what somebody who left had suggested, and only that.
    expect((await page(noor, next)).items[0]).toMatchObject({ by: null, mayRemove: false });
    const { id: his } = await sixten.post<{ id: number }>(`/lists/${next}/books`, { bookId: a });
    await admin.del(`/lists/${next}/books/${his}`, 403);
    await admin.del(`/lists/${next}/books/${(await page(admin, next)).items[0].id}`);
  });

  it("doesn't open what others wrote for the club when the list is opened to everyone", async () => {
    const { id: cid, people: [vera, sixten, noor] } = await club(["Vera", "Sixten", "Noor"]);
    await noor.post("/clubs", { name: "Annan" });
    await noor.post(`/clubs/${cid}/leave`);
    const [a, b] = [await add(vera, "Ett"), await add(vera, "Två")];
    const list = await make(vera, { see: "club", clubId: cid, othersAdd: true });
    await vera.post(`/lists/${list}/books`, { bookId: a, why: "MIN" });
    await sixten.post(`/lists/${list}/books`, { bookId: b, why: "MELLAN OSS" });
    await vera.patch(`/lists/${list}`, { see: "all" });
    expect((await page(noor, list)).items).toMatchObject([{ by: { name: "Vera" }, why: "MIN" }, { by: null, why: null }]);
    expect((await page(vera, list)).items[1]).toMatchObject({ by: { name: "Sixten" }, why: "MELLAN OSS" });
  });

  it("takes away what somebody added when they delete themselves, and leaves the rest", async () => {
    const { db, id: cid, people: [vera, sixten] } = await club(["Vera", "Sixten"]);
    const a = await add(vera, "Ett");
    const list = await make(vera, { see: "club", clubId: cid, othersAdd: true });
    const own = await make(sixten, { see: "me" });
    await sixten.post(`/lists/${list}/books`, { bookId: a, why: "x" });
    await sixten.del("/me");
    expect((await page(vera, list)).items).toEqual([]);
    expect(db.select().from(lists).where(eq(lists.id, own)).get()).toBeUndefined();
  });
});

describe("what others may do", () => {
  it("is to add, when it is on, and to take away what they added", async () => {
    const { id: cid, people: [vera, sixten, noor] } = await club(["Vera", "Sixten", "Noor"]);
    const [a, b] = [await add(vera, "Ett"), await add(vera, "Två")];
    const list = await make(vera, { see: "club", clubId: cid, ranked: true });
    const { id: first } = await vera.post<{ id: number }>(`/lists/${list}/books`, { bookId: a });
    await sixten.post(`/lists/${list}/books`, { bookId: b }, 403);
    await vera.patch(`/lists/${list}`, { othersAdd: true });
    const { id: second } = await sixten.post<{ id: number }>(`/lists/${list}/books`, { bookId: b, why: "Hissen" });
    // The same book again changes nothing.
    expect(await noor.post(`/lists/${list}/books`, { bookId: b, why: "Annat" })).toEqual({ id: second });
    expect((await page(noor, list)).items.map((i) => [i.book.title, i.by?.name, i.why, i.mayRemove])).toEqual([["Ett", "Vera", null, false], ["Två", "Sixten", "Hissen", false]]);

    await sixten.del(`/lists/${list}/books/${first}`, 403);
    await noor.del(`/lists/${list}/books/${second}`, 403);
    await noor.patch(`/lists/${list}/books/${second}`, { why: "Annat" }, 403);
    await vera.patch(`/lists/${list}/books/${second}`, { why: "Annat" }, 403);
    await sixten.patch(`/lists/${list}`, { title: "Min" }, 403);
    await sixten.put(`/lists/${list}/order`, { items: [second, first] }, 403);
    await sixten.del(`/lists/${list}`, 403);
    await sixten.patch(`/lists/${list}/books/${second}`, { why: "Dörren" });
    await sixten.del(`/lists/${list}/books/${second}`);
    await vera.del(`/lists/${list}/books/${first}`);
    expect((await page(vera, list)).items).toEqual([]);
    await sixten.post(`/lists/${list}/books`, { bookId: a, why: "x".repeat(81) }, 400);
    await sixten.post(`/lists/${list}/books`, { bookId: 999 }, 400);
  });
});

describe("a ranked list", () => {
  it("is put in order by its owner, with what is new last", async () => {
    const { id: cid, people: [vera, sixten] } = await club(["Vera", "Sixten"]);
    const list = await make(vera, { see: "club", clubId: cid, ranked: true, othersAdd: true });
    const put = async (b: Browser, title: string) => (await b.post<{ id: number }>(`/lists/${list}/books`, { bookId: await add(b, title) })).id;
    const [a, b, c] = [await put(vera, "Ett"), await put(vera, "Två"), await put(vera, "Tre")];
    const titles = async () => (await page(sixten, list)).items.map((i) => i.book.title);
    await vera.put(`/lists/${list}/order`, { items: [c, a, b] });
    expect(await titles()).toEqual(["Tre", "Ett", "Två"]);
    await put(sixten, "Fyra");
    expect(await titles()).toEqual(["Tre", "Ett", "Två", "Fyra"]);
    // Somebody added one while the owner was dragging: it isn't lost, and numbers from elsewhere do nothing.
    await vera.put(`/lists/${list}/order`, { items: [b, 999, c, a] });
    expect(await titles()).toEqual(["Två", "Tre", "Ett", "Fyra"]);
    await vera.patch(`/lists/${list}`, { ranked: false });
    await vera.put(`/lists/${list}/order`, { items: [a, b, c] }, 409);
  });
});

describe("the lists that are there from the start", () => {
  it("has 'next book?' in every club, for all in it to suggest in, without what is already chosen", async () => {
    at("2027-01-05T12:00:00Z");
    const { admin, id: cid, people: [vera, sixten] } = await club(["Vera", "Sixten"]);
    const [a, b, d] = [await add(vera, "Ett"), await add(vera, "Två"), await add(vera, "Tre")];
    const [next] = (await vera.get<Lists>("/lists")).clubs;
    expect(next).toMatchObject({ kind: "next", title: null, mayAdd: true, count: 0, club: { id: cid } });
    // One and the same for everybody.
    expect((await sixten.get<Lists>("/lists")).clubs[0].id).toBe(next.id);
    await vera.post(`/lists/${next.id}/books`, { bookId: a, why: "Kort och obehaglig." });
    await sixten.post(`/lists/${next.id}/books`, { bookId: b });
    await vera.patch(`/lists/${next.id}`, { title: "Min" }, 403);
    expect((await page(sixten, next.id)).next).toEqual({ name: "Dev", month: "2027-01", me: false, mayPick: false });
    expect((await page(admin, next.id)).next).toMatchObject({ me: true, mayPick: true });

    await admin.put(`/clubs/${cid}/picks/2027-01`, { bookId: a });
    const after = await page(vera, next.id);
    expect(after.items.map((i) => i.book.title)).toEqual(["Två"]);
    expect(after).toMatchObject({ count: 1, taken: [a], next: { name: "Vera", me: true } });
    // Another choice, and the suggestion is there again.
    await admin.put(`/clubs/${cid}/picks/2027-01`, { bookId: d });
    expect((await page(vera, next.id)).items.map((i) => i.book.title)).toEqual(["Ett", "Två"]);
  });

  it("fills 'read together' and 'want to read' by themselves, the last for oneself only", async () => {
    at("2027-01-05T12:00:00Z");
    const { app, admin, id: cid, people: [vera, sixten] } = await club(["Vera", "Sixten"]);
    const [a, b] = [await add(vera, "Ett"), await add(vera, "Två")];
    await admin.put(`/clubs/${cid}/picks/2027-01`, { bookId: a });
    await vera.put(`/clubs/${cid}/picks/2027-02`, { bookId: b });
    await vera.put(`/books/${b}/reading`, { status: "want" });
    // The one for next month isn't read yet.
    expect((await page(sixten, `together-${cid}`)).items).toMatchObject([{ book: { title: "Ett" }, month: "2027-01", by: { name: "Dev" } }]);
    expect((await page(vera, "want")).items).toMatchObject([{ book: { title: "Två" } }]);
    expect((await page(sixten, "want")).items).toEqual([]);
    await sixten.post(`/clubs/${cid}/leave`);
    await sixten.get(`/lists/together-${cid}`, 404);
    await anon(app).get("/lists/want", 401);
    expect((await vera.get<Lists>(`/lists?book=${b}`)).mine[0]).toMatchObject({ kind: "want", has: true });
  });
});
