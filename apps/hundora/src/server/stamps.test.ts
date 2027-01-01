import { describe, expect, it } from "vitest";
import { club, everything } from "./testing";
import type { BookPage, StampDrawer } from "../shared/api";

async function setup() {
  const c = await club(["Vera", "Sixten"]);
  const [vera, sixten] = c.people;
  const { id: book } = await vera.post<{ id: number }>("/books", { title: "Grannen", author: "Ida Berg" });
  for (const b of c.people) await b.post(`/books/${book}/finish`);
  const stamp = (b: typeof vera, stamps: object[], status = 200) => b.patch(`/books/${book}/reading`, { stamps }, status);
  return { ...c, vera, sixten, book, stamp, page: (b: typeof vera) => b.get<BookPage>(`/books/${book}`) };
}

describe("stamps", () => {
  it("are one or two, of the app's words or at most 20 characters", async () => {
    const { vera, stamp, page } = await setup();
    await stamp(vera, [{ key: "hooked" }, { text: " Läst  på dass ", keep: true }]);
    expect((await page(vera)).mine?.stamps).toEqual([{ key: "hooked" }, { text: "Läst på dass", spoils: false }]);
    for (const bad of [[{ key: "hooked" }, { key: "cried" }, { key: "slow" }], [{ key: "cried" }, { key: "cried" }], [{ text: "Hej" }, { text: "hej" }], [{ text: "x".repeat(21) }], [{ text: " " }], [{ key: "nope" }], ["hooked"], [null], [{}]]) await stamp(vera, bad as object[], 400);
    // The old words are only for the books that have them.
    await stamp(vera, [{ key: "chill" }], 400);
    await stamp(vera, []);
    expect((await page(vera)).mine?.stamps).toEqual([]);
  });

  it("keeps an old word on the book that has it, beside a new one", async () => {
    const { db, vera, stamp, page } = await setup();
    db.$client.exec(`update readings set stamps = '[{"key":"chill"}]' where reader_id = 2`);
    await stamp(vera, [{ key: "chill" }, { key: "cried" }]);
    expect((await page(vera)).mine?.stamps).toEqual([{ key: "chill" }, { key: "cried" }]);
    await stamp(vera, [{ key: "cried" }]);
    await stamp(vera, [{ key: "chill" }], 400);
  });

  it("lends one's own to friends for as long as they are friends, and keeps them for oneself until they are thrown away", async () => {
    const { id, vera, sixten, stamp, page } = await setup();
    await stamp(vera, [{ text: "Läst på dass", keep: true }]);
    expect(await sixten.get<StampDrawer>("/stamps")).toEqual({ mine: [], friends: ["Läst på dass"] });
    // Used from somebody else's drawer it doesn't move into one's own.
    await stamp(sixten, [{ text: "Läst på dass" }]);
    expect(await sixten.get<StampDrawer>("/stamps")).toEqual({ mine: [], friends: ["Läst på dass"] });
    expect((await page(sixten)).stamps).toMatchObject({ counts: [{ count: 2 }], of: 2 });
    await stamp(vera, [{ text: "LÄST PÅ DASS", keep: true }]);
    expect((await vera.get<StampDrawer>("/stamps")).mine).toHaveLength(1);
    await sixten.post(`/clubs/${id}/leave`);
    expect(await sixten.get<StampDrawer>("/stamps")).toEqual({ mine: [], friends: [] });
    await vera.del(`/stamps/${encodeURIComponent("Läst på dass")}`);
    expect(await vera.get<StampDrawer>("/stamps")).toEqual({ mine: [], friends: [] });
    expect((await page(vera)).mine?.stamps).toHaveLength(1);
  });

  it("counts friends who have closed the book, not everybody", async () => {
    const { admin, vera, sixten, book, id, stamp, page } = await setup();
    await stamp(vera, [{ key: "cried" }, { key: "hooked" }]);
    await stamp(sixten, [{ key: "hooked" }]);
    await admin.put(`/books/${book}/reading`, { status: "reading" });
    expect((await page(admin)).stamps).toEqual({ counts: [{ stamp: { key: "hooked" }, count: 2 }, { stamp: { key: "cried" }, count: 1 }], held: 0, of: 2 });
    await sixten.post("/clubs", { name: "Annan" });
    await sixten.post(`/clubs/${id}/leave`);
    expect((await page(admin)).stamps).toMatchObject({ of: 1 });
    expect((await page(sixten)).stamps).toMatchObject({ of: 1, counts: [{ stamp: { key: "hooked" }, count: 1 }] });
  });

  it("stay without a name when somebody is removed, with their drawer gone", async () => {
    const { db, id, admin, vera, sixten, book, stamp, page } = await setup();
    await stamp(vera, [{ text: "Läst på dass", keep: true }]);
    await vera.patch(`/books/${book}/reading`, { longer: "En lång text." });
    await admin.post("/people/2/remove");
    expect((await page(sixten)).verdicts).toMatchObject([{ by: { gone: true }, stamps: [{ text: "Läst på dass" }], longer: "open" }]);
    expect(db.$client.prepare("select * from own_stamps").all()).toEqual([]);
    expect(await everything(sixten, book, id)).not.toContain("Vera");
  });
});

describe("the longer text", () => {
  it("is as long as a review from Goodreads can be, and in the export", async () => {
    const { vera, book, page } = await setup();
    const put = (longer: string, status = 200) => vera.patch(`/books/${book}/reading`, { longer }, status);
    await put("x".repeat(20_001), 400);
    await put("x".repeat(20_000));
    await put("Först.\n\nSedan.");
    expect((await page(vera)).mine).toMatchObject({ line: null, longer: "Först.\n\nSedan." });
    expect(await vera.get("/me/export")).toMatchObject({ books: [{ longer: "Först.\n\nSedan." }] });
    await put("");
    expect((await page(vera)).mine?.longer).toBeNull();
  });
});
