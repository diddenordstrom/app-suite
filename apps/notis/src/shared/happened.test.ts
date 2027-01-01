import { expect, it } from "vitest";
import { newestFirst, noteDay, pastDaysIn } from "./happened";

// A Saturday.
const SAID = "2026-12-26";
const days = (text: string, said = SAID) => pastDaysIn(text, said);

it("finds a day that has been, however it is written", () => {
  for (const text of ["Vi åt ute 12 december 2026", "dec 12-2026 åt vi ute", "Dec 12, 2026", "den 12:e dec 2026", "tolfte december 2026", "2026-12-12", "12/12 2026", "12/12-2026", "den 12 december åt vi ute"])
    expect([text, days(text)]).toEqual([text, ["2026-12-12"]]);
  expect(days("Sommaren började 3 maj 2019, eller May 4 2019")).toEqual(["2019-05-03", "2019-05-04"]);
});
it("counts back from the day it was written", () => {
  expect([days("Igår åt vi"), days("i går"), days("i förrgår"), days("i fredags"), days("i lördags"), days("i söndags")]).toEqual([["2026-12-25"], ["2026-12-25"], ["2026-12-24"], ["2026-12-25"], ["2026-12-19"], ["2026-12-20"]]);
  expect(days("Den 30 december var vi borta", "2027-01-02")).toEqual(["2026-12-30"]);
});
it("leaves out what is to come, what is no day and birthdays", () => {
  for (const text of ["28 december 2026", "26 december 2026", "den 14 maj", "30 februari 2025", "2026-13-40", "Karin är född 12 december 1990", "imorgon", "12 december2026kr", "ring 070-2026-12-12"]) expect([text, days(text)]).toEqual([text, []]);
});
it("puts a note on the day it is about, and else on the day it was written", () => {
  const at = (id: string, createdAt: string, happenedOn: string | null = null) => ({ id, createdAt: new Date(createdAt).getTime(), happenedOn });
  const notes = [at("old", "2026-12-10T09:00"), at("moved", "2026-12-26T09:00", "2026-12-12"), at("new", "2026-12-20T09:00")];
  expect(notes.sort(newestFirst).map((n) => n.id)).toEqual(["new", "moved", "old"]);
  expect(notes.map((n) => noteDay(n))).toEqual(["2026-12-20", "2026-12-12", "2026-12-10"]);
});
