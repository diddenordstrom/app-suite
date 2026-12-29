/** Removing a person: they can't get in, their name is gone, and what they wrote is held back as before. */
import { describe, expect, it } from "vitest";
import { sql } from "drizzle-orm";
import { createPasskeys } from "@homelab/server-kit";
import { passkeys } from "./db/schema";
import { club, config, everything, type Browser } from "./testing";
import type { BookPage, Club, Feed, Home, ListPage, Lists, Me, Profile, Someone } from "../shared/api";

const NAME = "Xerxes";
async function setup() {
  const c = await club([NAME, "Sixten", "Tove"]);
  const [xerxes, sixten, tove] = c.people;
  const { id: book } = await xerxes.post<{ id: number }>("/books", { title: "Grannen", author: "Ida Berg" });
  await xerxes.patch(`/books/${book}`, { chapters: 10 });
  await xerxes.post(`/books/${book}/progress`, { pos: 9 });
  await xerxes.post(`/books/${book}/slips`, { text: "HISSEN", pos: 9 });
  await xerxes.post(`/books/${book}/slips`, { text: "VIKT", pos: 2, folded: true });
  await xerxes.post(`/books/${book}/finish`);
  await xerxes.patch(`/books/${book}/reading`, { rating: 8, line: "KORT OCH OND" });
  const { id: open } = await xerxes.post<{ id: number }>("/lists", { title: "Öppen", see: "all" });
  const { id: shown } = await xerxes.post<{ id: number }>("/lists", { title: "Klubbens", see: "club", clubId: c.id });
  const { id: secret } = await xerxes.post<{ id: number }>("/lists", { title: "HEMLIG", see: "me" });
  for (const l of [open, shown, secret]) await xerxes.post(`/lists/${l}/books`, { bookId: book, why: `ORSAK ${l}` });
  const next = (await xerxes.get<Lists>("/lists")).clubs[0].id;
  await xerxes.post(`/lists/${next}/books`, { bookId: book, why: "TIPSET" });
  await xerxes.put("/me/four", { books: [book] });
  await xerxes.post(`/books/${book}/reviews`, { url: "https://example.com/a", outlet: "Bladet", quote: "CITATET", rating: 8 });
  await xerxes.post(`/books/${book}/reviews`, { url: "https://example.com/b", outlet: "Bloggen", quote: "SLUTCITATET", spoils: true });
  return { ...c, xerxes, sixten, tove, book, open, shown, secret, next, all: (b: Browser) => everything(b, book, c.id), page: (b: Browser) => b.get<BookPage>(`/books/${book}`) };
}

describe("removing a person", () => {
  it("is the admin's alone, and not for oneself", async () => {
    const { admin, sixten } = await setup();
    await sixten.get("/people", 403);
    await sixten.post("/people/2/remove", {}, 403);
    expect((await admin.get<Someone[]>("/people")).map((p) => [p.person.name, p.clubs, p.me])).toEqual([["Dev", ["Torsdagsklubben"], true], [NAME, ["Torsdagsklubben"], false], ["Sixten", ["Torsdagsklubben"], false], ["Tove", ["Torsdagsklubben"], false]]);
    await admin.post("/people/1/remove", {}, 403);
    await admin.post("/people/99/remove", {}, 404);
  });

  it("shuts the cookie, the recovery link, the passkey and the club's link at once", async () => {
    const { db, admin, xerxes, sixten, id, code } = await setup();
    const { url } = await xerxes.get<{ url: string }>("/me/link");
    const link = await code();
    db.insert(passkeys).values({ id: "nyckel", ownerId: 2, publicKey: Buffer.from("x"), counter: 0, transports: [], createdAt: 1 }).run();
    await admin.post("/people/2/remove");
    expect(await xerxes.get<Me>("/me")).toMatchObject({ me: null, clubs: [] });
    for (const p of ["/home", "/shelf", "/me/export", "/people/2"]) await xerxes.get(p, 401);
    expect((await xerxes.req("GET", new URL(url).pathname.slice(4))).headers.get("location")).toBe("/?fel=lank");
    await xerxes.post("/recover", { link: url }, 404);
    expect(createPasskeys(db, config, { passkeys }, { name: "Hundöra" }).count(2)).toBe(0);
    expect(db.select().from(passkeys).all()).toEqual([]);
    await xerxes.post(`/in/${link}`, { name: NAME }, 404);
    expect((await sixten.get<Club>(`/clubs/${id}`)).members.map((m) => m.name)).toEqual(["Dev", "Sixten", "Tove"]);
    await admin.post("/people/2/remove", {}, 404);
  });

  it("keeps what they wrote, without a name, and held back as it was", async () => {
    const { db, admin, xerxes, sixten, tove, book, open, shown, secret, next, all, page, id } = await setup();
    await sixten.put(`/books/${book}/lines/2/heart`, { on: true });
    await tove.put(`/books/${book}/lines/2/heart`, { on: true });
    await xerxes.post(`/books/${book}/again`);
    await admin.post("/people/2/remove");
    for (const b of [admin, sixten, tove]) {
      const said = await all(b);
      expect(said).not.toContain(NAME);
      expect(said).toContain("KORT OCH OND");
      // Nobody has come that far.
      expect(said).toContain("CITATET");
      for (const held of ["HISSEN", "VIKT", "HEMLIG", "SLUTCITATET"]) expect(said).not.toContain(held);
    }
    // Nor anywhere in the database.
    for (const { name } of db.all<{ name: string }>(sql`select name from sqlite_master where type = 'table'`)) expect(JSON.stringify(db.$client.prepare(`select * from "${name}"`).all()), name).not.toContain(NAME);

    const before = await page(sixten);
    expect(before.verdicts).toMatchObject([{ by: { name: "", gone: true }, friend: true, status: "finished", rating: 8, line: "KORT OCH OND", hearts: 2, hearted: true }]);
    // Not the number they had, which an old page may still have beside the name.
    expect(before.verdicts[0].by.id).toBeGreaterThan(4);
    expect(before).toMatchObject({ all: { rating: 8, count: 1 }, readers: [], slips: [{ pos: 2, text: null, folded: true }, { pos: 9, text: null }] });
    await sixten.get<Profile>(`/people/${before.verdicts[0].by.id}`, 404);
    await sixten.get<Profile>("/people/2", 404);
    expect((await sixten.get<Feed>("/feed?scope=all")).people).toBe(3);
    expect((await sixten.get<Feed>("/feed?scope=club")).people).toBe(3);
    expect((await sixten.get<Lists>("/lists")).audience.all).toBe(2);
    expect((await sixten.get<Home>("/home")).four).toBeNull();

    // The reviews they linked to are nobody's: the admin's to change, and still held back.
    expect(before.reviews).toMatchObject([{ quote: "CITATET", mayEdit: false }, { quote: null, quoteHeld: true, mayEdit: false }]);
    expect((await page(admin)).reviews).toMatchObject([{ mayEdit: true }, { quote: null, mayEdit: true }]);

    // Read that far, the slips open as they would have.
    await sixten.post(`/books/${book}/progress`, { pos: 9 });
    expect((await page(sixten)).slips.map((s) => s.text)).toEqual([null, "HISSEN"]);
    await sixten.post(`/books/${book}/finish`);
    expect((await page(sixten)).slips.map((s) => s.text)).toEqual(["VIKT", "HISSEN"]);

    // The lists others saw are there; the one nobody saw isn't.
    expect(await sixten.get<ListPage>(`/lists/${open}`)).toMatchObject({ by: { gone: true }, items: [{ why: `ORSAK ${open}`, by: { gone: true } }] });
    expect(await sixten.get<ListPage>(`/lists/${shown}`)).toMatchObject({ by: { gone: true }, items: [{ why: `ORSAK ${shown}` }] });
    expect((await sixten.get<ListPage>(`/lists/${next}`)).items).toMatchObject([{ why: "TIPSET", by: { gone: true }, mayRemove: false }]);
    expect((await admin.get<ListPage>(`/lists/${next}`)).items[0].mayRemove).toBe(true);
    await sixten.get(`/lists/${secret}`, 404);
    await sixten.del(`/lists/${open}`, 403);
    await admin.del(`/lists/${open}`);

    // The slips were for the club: whoever leaves it doesn't see them any longer.
    await sixten.post("/clubs", { name: "Annan" });
    await sixten.post(`/clubs/${id}/leave`);
    expect((await page(sixten)).slips).toEqual([]);
    expect(db.$client.pragma("foreign_key_check")).toEqual([]);
  });

  it("still holds back a line that gives the end away", async () => {
    const { admin, xerxes, sixten, book, all, page } = await setup();
    await xerxes.patch(`/books/${book}/reading`, { line: "MÖRDAREN", lineSpoils: true });
    await admin.post("/people/2/remove");
    expect(await all(sixten)).not.toContain("MÖRDAREN");
    expect((await page(sixten)).verdicts).toMatchObject([{ line: null, lineHeld: true }]);
  });

  it("can take what they wrote as well", async () => {
    const { db, admin, sixten, all, page } = await setup();
    await admin.post("/people/2/remove", { everything: true });
    const said = await all(sixten);
    for (const gone of [NAME, "KORT OCH OND", "ORSAK", "TIPSET", "HISSEN", "CITATET", "Bladet"]) expect(said).not.toContain(gone);
    expect(await page(sixten)).toMatchObject({ book: { title: "Grannen", chapters: 10 }, all: null, slips: [], verdicts: [], reviews: [], critics: null });
    expect(db.$client.prepare("select count(*) n from readers").get()).toEqual({ n: 3 });
  });

  it("works for somebody who was alone in a club", async () => {
    const { db, admin, xerxes, sixten } = await setup();
    const { id } = await xerxes.post<{ id: number }>("/clubs", { name: "Ensam" });
    const { id: list } = await xerxes.post<{ id: number }>("/lists", { title: "Bara där", see: "club", clubId: id });
    await admin.post("/people/2/remove");
    expect(db.$client.prepare("select count(*) n from clubs").get()).toEqual({ n: 1 });
    expect(db.$client.prepare("select count(*) n from lists where id = ?").get(list)).toEqual({ n: 0 });
    await sixten.get("/home");
  });
});
