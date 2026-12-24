import { describe, expect, it } from "vitest";
import type { Note, Person } from "./api";
import { everyone, lastTopics, newPerson, renamePerson, snoozeUntil, suggestions } from "./people";
import { nextDate, whenIn } from "./when";

const at = (day: string) => new Date(`${day}T12:00:00Z`).getTime();
let n = 0;
const note = (day: string, text: string, tags = ["@Karin"]): Note => ({ id: String(n++), text, tags, links: [], recordings: [], pictures: [], createdAt: at(day), updatedAt: 0 });
const person = (patch: Partial<Person> = {}): Person => ({ ...newPerson("@Karin", at("2026-01-01")), ...patch });
const on = (day: string, notes: Note[], people: Person[] = []) => suggestions(notes, people, { now: at(day), timeZone: "Europe/Stockholm" });

describe("whenIn", () => {
  // 24 December 2026 is a Thursday.
  it.each([
    ["Börjar nytt jobb i mars", "2027-03-01"], ["Flyttar 14 maj", "2027-05-14"], ["Gifter sig den 3:e juni", "2027-06-03"], ["Kommer på lördag", "2026-12-26"], ["Vi ses på torsdag", "2026-12-31"],
    ["Ring i morgon", "2026-12-25"], ["Opereras om två veckor", "2027-01-07"], ["Säljer båten till våren", "2027-04-01"], ["Hör av sig efter nyår", "2027-01-03"], ["Nästa månad bär det av", "2027-01-01"],
  ])("%s", (text, day) => expect(whenIn(text, "2026-12-24")).toBe(day));
  it.each(["Fyllde år i december", "Var i Marstrand", "Majs till middag", "God morgon", "Bytte däck på 34 minuter", "Den 45 mars"])("nothing in: %s", (text) => expect(whenIn(text, "2026-12-24")).toBeNull());
  it("handles leap days", () => {
    expect(nextDate("02-29", "2027-01-01")).toBe("2027-02-28");
    expect(nextDate("02-29", "2028-01-01")).toBe("2028-02-29");
  });
});

describe("suggestions", () => {
  it("say who it has been a while since, and what was last talked about", () => {
    const notes = [note("2026-09-01", "Karin bygger om köket hemma. Det var kul. Hon springer maraton igen."), note("2026-08-01", "Något mycket äldre som hände")];
    expect(on("2026-10-01", notes)).toEqual([]);
    expect(on("2026-12-01", notes)).toMatchObject([{ tag: "@Karin", reason: "time", days: 91, topics: ["Karin bygger om köket hemma", "Hon springer maraton igen"] }]);
  });
  it("follow the chosen rhythm, and never means never", () => {
    const notes = [note("2026-11-01", "Fikade på stan med Karin")];
    expect(on("2026-12-05", notes, [person({ every: 30 })])).toHaveLength(1);
    expect(on("2028-12-05", notes, [person({ every: 0 })])).toEqual([]);
  });
  it("bring back what was to happen when it has, until they have been in touch", () => {
    const notes = [note("2026-12-24", "Karin börjar nytt jobb i mars. Hon ser fram emot det.")];
    expect(on("2027-02-27", notes)).toEqual([]);
    expect(on("2027-03-04", notes)[0]).toMatchObject({ reason: "thread", topics: ["Karin börjar nytt jobb i mars", "Hon ser fram emot det"] });
    expect(on("2027-03-04", notes, [person({ contactAt: at("2027-03-02") })])).toEqual([]);
  });
  it("tell of a birthday with gift ideas, first of all", () => {
    const notes = [note("2026-12-01", "En bok om fåglar @Karin #klappar", ["@Karin", "#klappar"]), note("2026-01-01", "Bodde i Umeå förr i tiden", ["@Johan"])];
    const all = on("2026-12-10", notes, [person({ birthday: "1980-12-14" })]);
    expect(all.map((s) => [s.name, s.reason])).toEqual([["Karin", "birthday"], ["Johan", "time"]]);
    expect(all[0]).toMatchObject({ days: 4, gifts: ["En bok om fåglar"] });
  });
  it("wait when told not now, but a birthday comes back on the day", () => {
    const now = at("2026-12-10");
    const snoozed = [person({ birthday: "1980-12-14", snoozedUntil: snoozeUntil({ reason: "birthday", days: 4 }, now, "Europe/Stockholm") })];
    expect(on("2026-12-12", [], snoozed)).toEqual([]);
    expect(on("2026-12-14", [], snoozed)[0]).toMatchObject({ reason: "birthday", days: 0 });
    expect(snoozeUntil({ reason: "time", days: 100 }, now)).toBe(at("2026-12-24"));
  });
  it("do not take a gift idea for a talk", () => {
    const notes = [note("2026-09-01", "Fikade på stan med Karin"), note("2026-11-30", "En bok om fåglar", ["@Karin", "#klappar"])];
    expect(on("2026-12-01", notes)).toMatchObject([{ reason: "time", days: 91, gifts: ["En bok om fåglar"] }]);
  });
  it("leave someone just added alone", () => {
    expect(on("2026-12-24", [], [person({ addedAt: at("2026-12-20") })])).toEqual([]);
  });
});

describe("a new name", () => {
  it("keeps the details and still answers to the old one", () => {
    expect(renamePerson([person({ town: "Umeå" })], "@Karin", "@Karin Ek")).toMatchObject({ tag: "@Karin Ek", town: "Umeå", also: ["Karin"] });
    expect(renamePerson([person({ also: ["Kajsa"] })], "@Karin", "@Kajsa")).toMatchObject({ tag: "@Kajsa", also: ["Karin"] });
    expect(renamePerson([], "@Karin", "@Kajsa")).toBeNull();
  });
  it("that someone has makes them one", () => {
    const both = [person({ phone: "1", birthday: "1980-01-01" }), { ...person({ phone: "2" }), tag: "@Kajsa" }];
    expect(renamePerson(both, "@Karin", "@Kajsa")).toMatchObject({ tag: "@Kajsa", phone: "2", birthday: "1980-01-01", also: ["Karin"] });
  });
});

it("everyone counts those with only a tag, once", () => {
  const all = everyone([note("2026-01-02", "a"), note("2026-01-01", "b", ["@karin", "#x"])], []);
  expect(all).toEqual([newPerson("@Karin", at("2026-01-01"))]);
});
it("topics skip lists and presents", () => {
  expect(lastTopics([note("2026-01-03", "- [ ] Ett två tre fyra fem"), note("2026-01-02", "En bok om fåglar", ["@Karin", "#klappar"])])).toEqual([]);
});
