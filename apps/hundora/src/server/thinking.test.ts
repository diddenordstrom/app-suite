import { describe, expect, it } from "vitest";
import { thoughts } from "./db/schema";
import { factsFor } from "./facts";
import { club } from "./testing";
import { bookKey } from "../shared/bookkey";
import type { BookPage, Thinking } from "../shared/api";

const mine = { seen: [{ trope: "chosen", turned: true }], felt: "a", because: "b", example: "c", text: "HEMLIGT", spoils: false };
async function setup(title = "Dune", author = "Frank Herbert") {
  const c = await club(["Vera", "Sixten"]);
  const [vera, sixten] = c.people;
  const { id: book } = await vera.post<{ id: number }>("/books", { title, author });
  for (const p of [vera, sixten]) await p.put(`/books/${book}/reading`, { status: "reading" });
  return { ...c, vera, sixten, book, at: `/books/${book}/thinking` };
}

describe("thinking a book through", () => {
  it("is for a book that is closed, and what is known of it only for one who has read it all", async () => {
    const { vera, sixten, book, at } = await setup();
    await vera.get(at, 409);
    await vera.put(at, mine, 409);
    await sixten.put(`/books/${book}/reading`, { status: "given_up" });
    expect(await sixten.get<Thinking>(at)).toEqual({ mine: null, facts: [] });
    await vera.post(`/books/${book}/finish`);
    const { facts } = await vera.get<Thinking>(at);
    expect(facts.map((f) => [f.trope, f.sure])).toEqual([["chosen", "known"], ["traitor", "reading"], [null, "disputed"]]);
  });
  it("is the reader's alone until they share it", async () => {
    const { vera, sixten, book, at, db } = await setup();
    for (const p of [vera, sixten]) await p.post(`/books/${book}/finish`);
    await vera.put(at, mine);
    expect((await vera.get<Thinking>(at)).mine).toEqual(mine);
    expect((await vera.get<BookPage>(`/books/${book}`)).mine!.thought).toBe("HEMLIGT");
    expect(JSON.stringify([await sixten.get(`/books/${book}`), await sixten.get(at), await sixten.get("/feed?scope=all")])).not.toContain("HEMLIGT");
    expect(JSON.stringify(await vera.get("/me/export"))).toContain("HEMLIGT");
    await vera.del(`/books/${book}/reading`);
    expect(db.select().from(thoughts).all()).toEqual([]);
  });
  it("takes only the devices there are, each once", async () => {
    const { vera, book, at } = await setup("Grannen", "Ida Berg");
    await vera.post(`/books/${book}/finish`);
    expect((await vera.get<Thinking>(at)).facts).toEqual([]);
    for (const seen of [[{ trope: "x" }], [null], [mine.seen[0], mine.seen[0]], "no"]) await vera.put(at, { ...mine, seen }, 400);
    await vera.put(at, { ...mine, felt: "x".repeat(301) }, 400);
    await vera.put(at, { seen: [] });
    await vera.del(at);
    expect((await vera.get<Thinking>(at)).mine).toBeNull();
  });
  it("says where what is known was read", () => {
    for (const f of factsFor(bookKey("Dune", "Frank Herbert"))) if (f.sure !== "reading") expect(f.source?.url).toMatch(/^https:/);
  });
});
