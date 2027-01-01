import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { club, type Browser } from "./testing";
import type { Club, Ending, GoalPage, Lists } from "../shared/api";

const at = (iso: string) => { vi.useFakeTimers({ toFake: ["Date"] }); vi.setSystemTime(new Date(iso)); };
beforeEach(() => at("2027-06-15T12:00:00Z"));
afterEach(() => { vi.useRealTimers(); });

const read = async (b: Browser, title: string, endedOn?: string) => {
  const { id } = await b.post<{ id: number }>("/books", { title, author: "Ida Berg" });
  await b.post(`/books/${id}/finish`);
  if (endedOn) await b.patch(`/books/${id}/reading`, { endedOn });
  return id;
};
const goal = (b: Browser, year = 2027) => b.get<GoalPage>(`/goals/${year}`);
/** Everything a friend can ask for that could have something to do with somebody's goal. */
const heard = async (b: Browser, clubId: number, about: number) => {
  const { clubs } = await b.get<Lists>("/lists");
  const paths = [`/clubs/${clubId}`, "/home", "/feed", "/feed?scope=all", "/goals", "/goals/2027", "/me", "/me/export", ...clubs.map((l) => `/lists/${l.id}`)];
  const one = await b.req("GET", `/goals/2027/of/${about}`);
  return [`${one.status} ${await one.text()}`, ...(await Promise.all(paths.map(async (p) => `${p} ${await (await b.req("GET", p)).text()}`)))].join("\n");
};

describe("the year's shelf", () => {
  it("fills with what was finished in the year, earlier books too, and not with what was put down", async () => {
    const { people: [vera] } = await club(["Vera"]);
    expect((await vera.get<GoalPage>("/goals"))).toMatchObject({ year: 2027, target: null, mine: true, open: true, years: [2027] });
    await vera.put("/goals/2027", { target: 12 });
    const last = await read(vera, "Ett");
    await read(vera, "Två", "2027-02-01");
    await read(vera, "Tre", "2026-12-31");
    const { id: down } = await vera.post<{ id: number }>("/books", { title: "Fyra", author: "Ida Berg" });
    await vera.put(`/books/${down}/reading`, { status: "given_up" });
    const page = await goal(vera);
    expect(page.target).toBe(12);
    expect(page.books.map((b) => b.book.title)).toEqual(["Två", "Ett"]);
    // Nothing about the one that was put down.
    expect(JSON.stringify(page)).not.toContain("Fyra");
    expect((await vera.get<Ending>(`/books/${last}/ending`)).year).toEqual({ year: 2027, target: 12, titles: ["Två", "Ett"] });
    await vera.del("/goals/2027");
    expect((await goal(vera)).target).toBeNull();
    expect((await goal(vera)).books).toHaveLength(2);
    expect((await vera.get<Ending>(`/books/${last}/ending`)).year).toBeNull();
  });

  it("takes a sensible number, for this year and the next", async () => {
    const { people: [vera] } = await club(["Vera"]);
    for (const target of [0, 366, 1.5, "12"]) await vera.put("/goals/2027", { target }, 400);
    await vera.put("/goals/2026", { target: 5 }, 400);
    await vera.put("/goals/2029", { target: 5 }, 400);
    at("2027-12-20T12:00:00Z");
    // In December it is the next one that is asked about.
    expect(await vera.get<GoalPage>("/goals")).toMatchObject({ year: 2028, years: [2027, 2028] });
    await vera.put("/goals/2028", { target: 5 });
    await vera.put("/goals/2027", { target: 5 });
    expect((await vera.get<GoalPage>("/goals")).year).toBe(2027);
  });
});

describe("who sees a goal", () => {
  it("is nobody, until it is shown to a club, and then that club only", async () => {
    const { admin, id: cid, people: [vera, sixten, noor] } = await club(["Vera", "Sixten", "Noor"]);
    // Noor knows Vera from another club, and isn't in this one.
    const { id: other } = await vera.post<{ id: number }>("/clubs", { name: "Annan" });
    await noor.post(`/in/${(await vera.get<Club>(`/clubs/${other}`)).inviteUrl.split("/").at(-1)}`);
    await noor.post(`/clubs/${cid}/leave`);
    await vera.put("/goals/2027", { target: 137 });
    await read(vera, "Ett");
    for (const b of [admin, sixten, noor]) { await b.get("/goals/2027/of/2", 404); expect((await b.get<Club>(`/clubs/${b === noor ? other : cid}`)).shelves).toEqual([]); }

    await vera.put(`/goals/2027/clubs/${cid}`, { shown: true });
    expect((await sixten.get<Club>(`/clubs/${cid}`)).shelves).toEqual([{ person: { id: 2, name: "Vera" }, year: 2027, target: 137, count: 1 }]);
    expect(await sixten.get<GoalPage>("/goals/2027/of/2")).toMatchObject({ mine: false, target: 137, books: [{ book: { title: "Ett" } }], clubs: [] });
    await noor.get("/goals/2027/of/2", 404);
    expect((await noor.get<Club>(`/clubs/${other}`)).shelves).toEqual([]);

    await vera.put(`/goals/2027/clubs/${cid}`, { shown: false });
    await sixten.get("/goals/2027/of/2", 404);
    // Taken down and put up again, it is private again.
    await vera.put(`/goals/2027/clubs/${cid}`, { shown: true });
    await vera.del("/goals/2027");
    await vera.put("/goals/2027", { target: 12 });
    await sixten.get("/goals/2027/of/2", 404);
  });

  it("ends when either of them leaves or is removed, and doesn't come back by itself", async () => {
    const { admin, id: cid, code, people: [vera, sixten] } = await club(["Vera", "Sixten"]);
    for (const b of [vera, sixten]) { await b.put("/goals/2027", { target: 137 }); await b.put(`/goals/2027/clubs/${cid}`, { shown: true }); }
    await admin.del(`/clubs/${cid}/members/2`);
    await vera.get("/goals/2027/of/3", 404);
    await sixten.get("/goals/2027/of/2", 404);
    expect((await sixten.get<Club>(`/clubs/${cid}`)).shelves.map((s) => s.person.name)).toEqual(["Sixten"]);
    // Her own goal is still hers, and she can't show it to a club she isn't in.
    expect(await goal(vera)).toMatchObject({ target: 137, clubs: [] });
    await vera.put(`/goals/2027/clubs/${cid}`, { shown: true }, 404);
    await vera.post(`/in/${await code()}`);
    await sixten.get("/goals/2027/of/2", 404);
    expect((await vera.get<{ goals: object[] }>("/me/export")).goals).toEqual([{ year: 2027, books: 137 }]);
  });
});

describe("the club's goal together", () => {
  it("counts what its members have finished, and is set by any of them", async () => {
    const { admin, id: cid, people: [vera, sixten, noor] } = await club(["Vera", "Sixten", "Noor"]);
    await noor.post("/clubs", { name: "Annan" });
    await noor.post(`/clubs/${cid}/leave`);
    await vera.put(`/clubs/${cid}/goal/2027`, { target: 40 });
    await noor.put(`/clubs/${cid}/goal/2027`, { target: 1 }, 404);
    await vera.put(`/clubs/${cid}/goal/2027`, { target: 0 }, 400);
    await read(vera, "Ett");
    await read(sixten, "Ett");
    await read(sixten, "Två", "2026-03-01");
    await read(noor, "Ett");
    expect((await admin.get<Club>(`/clubs/${cid}`)).goal).toEqual({ year: 2027, target: 40, count: 2 });
    await sixten.put(`/clubs/${cid}/goal/2027`, { target: null });
    expect((await admin.get<Club>(`/clubs/${cid}`)).goal).toBeNull();
  });

  it("says nothing about anyone's private goal: not one byte differs, whatever it is", async () => {
    // Two in the club, so that what isn't one's own must be the other's.
    const { id: cid, people: [vera, sixten] } = await club(["Vera", "Sixten"]);
    await sixten.put(`/clubs/${cid}/goal/2027`, { target: 40 });
    await read(vera, "Ett");
    await sixten.put("/goals/2027", { target: 9 });
    const none = await heard(sixten, cid, 2);
    expect(none).toContain('"target":40,"count":1');
    await vera.put("/goals/2027", { target: 137 });
    expect(await heard(sixten, cid, 2)).toBe(none);
    await vera.put("/goals/2027", { target: 3 });
    expect(await heard(sixten, cid, 2)).toBe(none);
    // Not when it is shown to another club either.
    const { id: other } = await vera.post<{ id: number }>("/clubs", { name: "Annan" });
    await vera.put(`/goals/2027/clubs/${other}`, { shown: true });
    expect(await heard(sixten, cid, 2)).toBe(none);
  });
});
