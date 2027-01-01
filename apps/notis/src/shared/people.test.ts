import { describe, expect, it } from "vitest";
import type { Note, Person } from "./api";
import { everyone, excerpts, families, lastTopics, newPerson, nextDay, notesAbout, renamePerson, sameTown, snoozeUntil, suggestions, townOffers, townsOf, untagged, whoIn } from "./people";
import { nextDate, whenIn } from "./when";

const at = (day: string) => new Date(`${day}T12:00:00Z`).getTime();
let n = 0;
const note = (day: string, text: string, tags = ["@Karin"]): Note => ({ id: String(n++), text, tags, links: [], recordings: [], pictures: [], remindAt: null, happenedOn: null, createdAt: at(day), updatedAt: 0 });
const person = (patch: Partial<Person> = {}): Person => ({ ...newPerson("@Karin", at("2026-01-01")), every: 90, ...patch });
const on = (day: string, notes: Note[], people: Person[] = [person()]) => suggestions(notes, people, { now: at(day), timeZone: "Europe/Stockholm" });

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
  it("are only about those the user wants to keep in touch with", () => {
    expect(on("2028-12-05", [note("2026-11-01", "Fikade på stan med Karin")], [])).toEqual([]);
    expect(on("2028-12-05", [note("2026-11-01", "Fikade på stan med Karin")], [person({ every: null })])).toEqual([]);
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
    const all = on("2026-12-10", notes, [person({ birthday: "1980-12-14" }), { ...person(), tag: "@Johan" }]);
    expect(all.map((s) => [s.name, s.reason])).toEqual([["Karin", "birthday"], ["Johan", "time"]]);
    expect(all[0]).toMatchObject({ days: 4, gifts: ["En bok om fåglar"] });
  });
  it("tell of the user's own days, yearly or once", () => {
    const days = [{ id: "1", label: "Bröllopsdag", date: "2016-12-20", yearly: true }, { id: "2", label: "Opereras", date: "2026-12-12", yearly: false }];
    const people = [person({ every: 0, days })];
    expect(on("2026-12-10", [], people)).toMatchObject([{ reason: "day", days: 2, day: { label: "Opereras", years: 0 } }]);
    expect(on("2026-12-20", [], people)).toMatchObject([{ reason: "day", days: 0, day: { label: "Bröllopsdag", years: 10 } }]);
    expect(on("2027-12-12", [], people)).toMatchObject([{ day: { label: "Bröllopsdag", years: 11 }, days: 8 }]);
    expect(nextDay(days[1], "2026-12-13")).toBeNull();
    expect(nextDay({ ...days[0], date: "2027-01-05" }, "2026-12-13")).toEqual({ on: "2027-01-05", years: 0 });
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

it("untagged finds older notes by any name, but not those about someone else", () => {
  const notes = [note("2026-01-04", "Farsan ringde", []), note("2026-01-03", "Lisas farsan ringde", []), note("2026-01-02", "Karl åt hos farsan", ["@Karl"]), note("2026-01-01", "Såg Karl", ["@Bo"])];
  expect(untagged(notes, "@Karl", [{ tag: "@Karl", also: ["farsan"] }]).map((n) => n.text)).toEqual(["Farsan ringde", "Såg Karl"]);
});

describe("families", () => {
  const [eva, sven, nils] = ["@Eva Andersson", "@Sven Andersson", "@Nils Andersson"].map((tag) => ({ ...newPerson(tag, 1), outside: tag.startsWith("@Nils") }));
  const notes = [note("2026-12-02", "Middag hos Anderssons igen", ["@Andersson"]), note("2026-12-01", "Eva har börjat måla akvarell", ["@Eva Andersson"])];
  it("share the notes about them all, but not with those outside", () => {
    expect([eva, sven, nils].map((p) => notesAbout(notes, p).length)).toEqual([2, 1, 0]);
    expect(families(notes, [eva, sven, nils])).toMatchObject([{ name: "Andersson", tag: "@Andersson", members: [{ tag: "@Eva Andersson" }, { tag: "@Sven Andersson" }], outside: [{ tag: "@Nils Andersson" }] }]);
  });
  it("are not people to get in touch with", () => {
    expect(everyone(notes, [eva, sven]).map((p) => p.tag)).toEqual(["@Eva Andersson", "@Sven Andersson"]);
    expect(everyone(notes, [])).toHaveLength(1);
  });
  it("need more than one, or notes", () => {
    expect(families([], [eva])).toEqual([]);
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

describe("towns", () => {
  const lives = (tag: string, town: string) => ({ ...newPerson(tag, 1), town });
  const all = [lives("@Karin", "Umeå"), lives("@Micke", "Göteborg"), lives("@Lisa", "göteborg "), lives("@Bo", "Västra Frölunda"), lives("@Johan", "")];
  it("are listed once each, the most common first", () => expect(townsOf(all)).toEqual(["Göteborg", "Umeå", "Västra Frölunda"]));
  it("are offered while typing, and kept to one spelling", () => {
    const towns = townsOf(all);
    expect(townOffers(towns, "")).toEqual(towns);
    expect(townOffers(towns, "g")).toEqual(["Göteborg"]);
    expect(townOffers(towns, "GÖTEBORG")).toEqual([]);
    expect(townOffers(towns, "Lund")).toEqual([]);
    expect([sameTown(towns, "göteborg "), sameTown(towns, " Lund ")]).toEqual(["Göteborg", "Lund"]);
  });
  it("find who lives there, the one it has been longest since first", () => {
    const people = [{ ...all[1], contactAt: 500 }, { ...all[2], contactAt: 100 }, all[0], all[3]];
    expect(whoIn([], people, "göte").map((x) => [x.p.tag, x.last])).toEqual([["@Lisa", 100], ["@Micke", 500]]);
    expect(whoIn([], people, "Frölunda").map((x) => x.p.tag)).toEqual(["@Bo"]);
    for (const q of ["g", " ", "#göteborg", "@Göteborg"]) expect(whoIn([], people, q), q).toEqual([]);
  });
});

describe("a note about many", () => {
  const all = ["@Karin", "@Johan", "@Lisa Berg"];
  const about = (tag: string, text: string, tags = all) => excerpts([])(note("2026-12-24", text, tags), newPerson(tag, 0)).text;
  const evening = "Firade jul hemma hos mig, de här personerna var där.\n\nKarin fick: bok, strumpor, choklad\nJohan fick: en panna. Han ska börja träna i mars.\nLisa fick:\n- pussel\n- te\nDet snöade hela kvällen.";
  it("shows what is said of one of them, and what goes on about them", () => {
    expect(about("@Karin", evening)).toBe("Karin fick: bok, strumpor, choklad");
    expect(about("@Johan", evening)).toBe("Johan fick: en panna.\nHan ska börja träna i mars.");
    expect(about("@Lisa Berg", evening)).toBe("Lisa fick:\n- pussel\n- te");
  });
  it("reads names without @, a letter for a name, and passes over who was there", () => {
    const kim = { ...newPerson("@Kristoffer", 0), also: ["K", "Kricke"] };
    const text = "Firade juldagen med @Berg hemma hos oss.\n@Johan, @Pappa, @Kricke.\nK fick: akvarellkurs, penslar och mer.\nPappa fick: klockarmband, bok…";
    const of = (p: Person) => excerpts([kim])(note("2026-12-25", text, ["@Berg", "@Johan", "@Pappa", "@Kristoffer"]), p).text;
    expect(of(kim)).toBe("K fick: akvarellkurs, penslar och mer.");
    expect(of(newPerson("@Pappa", 0))).toBe("Pappa fick: klockarmband, bok…");
    expect(of(newPerson("@Johan", 0))).toBe(text);
    expect(of(newPerson("@Lisa Berg", 0))).toBe("Firade juldagen med @Berg hemma hos oss.");
  });
  it("is whole when it is about one, or does not name them", () => {
    expect(about("@Karin", "Bra dag. Karin ringde.", ["@Karin"])).toBe("Bra dag. Karin ringde.");
    expect(about("@Karin", "Johan ringde. Fint väder.", ["@Karin", "@Johan"])).toBe("Johan ringde. Fint väder.");
  });
  it("gives nobody someone else's words to be asked about", () => {
    const notes = [note("2026-09-01", "Karin bygger om köket hemma. Johan har köpt en gammal båt.", ["@Karin", "@Johan"])];
    expect(on("2026-12-24", notes)[0].topics).toEqual(["Karin bygger om köket hemma"]);
  });
  it("does not offer what was given as an idea", () => {
    const notes = [note("2026-12-24", "Karin fick en bok om fåglar", ["@Karin", "#klappar"])];
    expect(on("2027-01-01", notes, [person({ birthday: "1990-01-05" })])[0].gifts).toEqual([]);
  });
});
