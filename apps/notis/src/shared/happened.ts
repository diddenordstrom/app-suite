import type { Note } from "./api";
import { addDays, localDay, MONTHS, ORDINALS, WEEKDAYS } from "./when";

type Dated = Pick<Note, "createdAt" | "happenedOn">;
/** Where a note stands in time: the day it is about when that is said, or else when it was written. Midday, so that the day is the same wherever it is read. */
export const noteTime = (n: Dated): number => (n.happenedOn ? new Date(`${n.happenedOn}T12:00:00`).getTime() : n.createdAt);
export const noteDay = (n: Dated, timeZone?: string): string => n.happenedOn ?? localDay(n.createdAt, timeZone);
/** The heap's order. */
export const newestFirst = (a: Dated & { id: string }, b: Dated & { id: string }): number => noteTime(b) - noteTime(a) || b.createdAt - a.createdAt || (a.id < b.id ? 1 : -1);

const pad = (n: number) => String(n).padStart(2, "0");
// Those that English spells in another way too.
const MONTH = `(${[...MONTHS, "january", "february", "march", "may", "june", "july", "august", "october"].join("|")}|${MONTHS.map((m) => m.slice(0, 3)).join("|")}|sept|oct)\\.?`;
const monthOf = (word: string) => ({ may: 4, oct: 9 })[word.slice(0, 3)] ?? MONTHS.findIndex((m) => m.startsWith(word.slice(0, 3)));
const YEAR = "((?:19|20)\\d{2})";
const EDGE = ["(?<![\\p{L}\\p{N}/-])", "(?![\\p{L}\\p{N}])"];
const isDay = (day: string) => { const d = new Date(`${day}T00:00:00Z`); return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === day; };

/**
 * Days already past that a text names, in the order it names them: "12 december 2026", "dec 12-2026", "2026-12-12",
 * "12/12 2026", "i går", "i lördags". Without a year it is the last time that day came, unless that is over half a
 * year ago: then the next one is more likely meant. `said` is the day the text was written.
 */
export function pastDaysIn(text: string, said: string, max = 3): string[] {
  const t = text.slice(0, 5000).toLocaleLowerCase("sv");
  const found: { at: number; day: string }[] = [];
  const each = (re: string, day: (m: RegExpMatchArray) => string | null) => {
    for (const m of t.matchAll(new RegExp(`${EDGE[0]}(?:${re})${EDGE[1]}`, "gu"))) {
      const d = day(m);
      // When someone was born is not when the note happened.
      if (d && isDay(d) && d < said && !/(?:född|fyller(?: år)?)(?: den)? $/.test(t.slice(0, m.index))) found.push({ at: m.index, day: d });
    }
  };
  const on = (year: string | undefined, month: number, day: number): string | null => {
    const monthDay = `${pad(month + 1)}-${pad(day)}`;
    if (year) return `${year}-${monthDay}`;
    const last = `${Number(said.slice(0, 4)) - (monthDay > said.slice(5) ? 1 : 0)}-${monthDay}`;
    return last >= addDays(said, -183) ? last : null;
  };
  each(`(\\d{1,2}|${ORDINALS.join("|")})(?::?[ea]|st|nd|rd|th)?\\s+${MONTH}(?:(?:\\s*[-,]\\s*|\\s+)${YEAR})?`, (m) => on(m[3], monthOf(m[2]), ORDINALS.indexOf(m[1]) + 1 || Number(m[1])));
  each(`${MONTH}\\s+(\\d{1,2})(?:st|nd|rd|th)?(?:\\s*[-,]\\s*|\\s+)${YEAR}`, (m) => on(m[3], monthOf(m[1]), Number(m[2])));
  each(`${YEAR}-(\\d{2})-(\\d{2})`, (m) => `${m[1]}-${m[2]}-${m[3]}`);
  each(`(\\d{1,2})/(\\d{1,2})(?:\\s*[-,/]\\s*|\\s+)${YEAR}`, (m) => on(m[3], Number(m[2]) - 1, Number(m[1])));
  each("i\\s?går|yesterday", () => addDays(said, -1));
  each("i\\s?förrgår", () => addDays(said, -2));
  each(`i\\s+(${WEEKDAYS.join("|")})s`, (m) => addDays(said, -(((new Date(`${said}T00:00:00Z`).getUTCDay() - WEEKDAYS.indexOf(m[1]) + 6) % 7) + 1)));
  return [...new Set(found.sort((a, b) => a.at - b.at).map((f) => f.day))].slice(0, max);
}
