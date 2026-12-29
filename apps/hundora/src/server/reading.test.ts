import { afterEach, describe, expect, it, vi } from "vitest";
import { days } from "./reading";
import { club } from "./testing";
import type { BookPage, Ending, ShelfBook } from "../shared/api";

afterEach(() => { vi.useRealTimers(); });
const at = (iso: string) => { vi.useFakeTimers({ toFake: ["Date"] }); vi.setSystemTime(new Date(iso)); };

describe("the bars", () => {
  it("shows what was read each day, with the days between", () => {
    expect(days([{ day: "2027-01-02", pos: 3 }, { day: "2027-01-04", pos: 8 }], "2027-01-01", "2027-01-05")).toEqual({ unit: "day", counts: [0, 3, 0, 5, 0] });
    // Going back is not reading backwards.
    expect(days([{ day: "2027-01-01", pos: 5 }, { day: "2027-01-02", pos: 2 }, { day: "2027-01-03", pos: 4 }], "2027-01-01", "2027-01-03").counts).toEqual([5, 0, 2]);
  });
  it("goes by weeks for a long book", () => {
    const d = days([{ day: "2027-01-01", pos: 1 }, { day: "2027-03-01", pos: 9 }], "2027-01-01", "2027-03-01");
    expect(d.unit).toBe("week");
    expect(d.counts).toEqual([1, 0, 0, 0, 0, 0, 0, 0, 8]);
  });
});

describe("closing a book", () => {
  it("is saved at once, with everything after it left out or added later", async () => {
    at("2027-01-01T12:00:00Z");
    const { people: [vera] } = await club(["Vera"]);
    const { id } = await vera.post<{ id: number }>("/books", { title: "Glas", author: "H S" });
    await vera.patch(`/books/${id}`, { chapters: 6 });
    await vera.post(`/books/${id}/progress`, { pos: 2 });
    await vera.patch(`/books/${id}/reading`, { rating: 5 }, 409);
    at("2027-01-03T12:00:00Z");
    await vera.post(`/books/${id}/finish`);
    const mine = async () => (await vera.get<BookPage>(`/books/${id}`)).mine;
    expect(await mine()).toMatchObject({ status: "finished", pos: 6, startedOn: "2027-01-01", endedOn: "2027-01-03", rating: null, line: null });
    expect(await vera.get<Ending>(`/books/${id}/ending`)).toMatchObject({ from: "2027-01-01", to: "2027-01-03", counts: [2, 0, 4], hidden: [], shelf: [] });
    await vera.patch(`/books/${id}/reading`, { rating: 9, stamps: [{ key: "hooked" }], guess: "fooled", line: "Kort och ond." });
    await vera.patch(`/books/${id}/reading`, { rating: 11 }, 400);
    await vera.patch(`/books/${id}/reading`, { endedOn: "2027-02-01" }, 400);
    expect(await mine()).toMatchObject({ rating: 9, stamps: [{ key: "hooked" }], guess: "fooled", line: "Kort och ond." });
    // Finishing twice changes nothing.
    await vera.post(`/books/${id}/finish`);
    expect(await mine()).toMatchObject({ rating: 9, endedOn: "2027-01-03" });
  });

  it("is as easy when giving up", async () => {
    const { people: [vera] } = await club(["Vera"]);
    const { id } = await vera.post<{ id: number }>("/books", { title: "Röda rummet", author: "A S" });
    await vera.put(`/books/${id}/reading`, { status: "reading" });
    await vera.put(`/books/${id}/reading`, { status: "given_up", line: "Inte nu." });
    expect(await vera.get<ShelfBook[]>("/shelf")).toMatchObject([{ status: "given_up", line: "Inte nu.", book: { title: "Röda rummet" } }]);
    await vera.del(`/books/${id}/reading`);
    expect(await vera.get<ShelfBook[]>("/shelf")).toEqual([]);
  });
});
