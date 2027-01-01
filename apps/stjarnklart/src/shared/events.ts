import { altAz, type Bodies, bodies, ground, type Planet } from "./ephemeris";
import { addDays, at, createNight } from "./night";
import type { Place } from "./places";
import { rareTonight, SHOWERS, type Shower, sunEclipse } from "./rare";
import { apart } from "./vec";

/*
 * What is worth keeping an eye on during the year, reckoned for a place: the same list in the app and in the calendar
 * one subscribes to. Clouds and northern lights can't be told this far ahead; for those there is the notification.
 */
export const EVENT_KINDS = ["showers", "eclipses", "planets", "dark", "aurora"] as const;
export type EventKind = (typeof EVENT_KINDS)[number];
export type EventName = Shower | "sun" | "moonTotal" | "moonPart" | "near" | "mercury" | "newMoon" | "lastDark" | "firstDark" | "aurora";
export interface SkyEvent {
  id: string; kind: EventKind; name: EventName;
  /** The evening it begins, and the last one when it goes on for more than a night. */ date: string; to?: string;
  /** When it is best. */ best: string; /** The hours, when it has any. */ from?: number; until?: number; peak?: number;
  /** What it lights in the collection. */ item: string | null; /** The next truly dark night, when this is the last. */ back?: string;
  /** How much of the moon is lit that night, 0 to 1; how much of the sun is covered. */ moon?: number; part?: number;
  /** One of the year's large ones. */ big?: boolean;
}
const evening = (date: string) => at(date, "21:00");
export const moonOn = (date: string) => { const a = bodies(evening(date)), b = bodies(evening(addDays(date, 1))); return { lit: a.moonLit, growing: b.moonLit > a.moonLit }; };
/** The sun's height at its lowest. */
const deepest = (date: string, place: Place) => Math.min(...[22.5, 23.5, 24.5, 25.5].map((h) => { const t = at(date, "12:00") + (h - 12) * 3600_000; return altAz(bodies(t).sun, ground(t, place))[0]; }));
const BLACK = -18;
/** Mercury is worth trying for when it stands this high with the sun six degrees down, for some days in a row. */
const MERCURY = { alt: 4, nights: 6 };
/** How high Mercury stands in the dusk, or -9 when it is out of the question. */
function mercuryAt(date: string, place: Place, { sun, planets }: Bodies): number {
  if (apart(sun, planets.Merkurius) < 10) return -9;
  const low = (t: number) => altAz(bodies(t).sun, ground(t, place))[0] < -6;
  let a = at(date, "13:00"), b = at(date, "23:45");
  if (low(a) || !low(b)) return -9;
  while (b - a > 300_000) { const m = (a + b) / 2; if (low(m)) b = m; else a = m; }
  return altAz(bodies(b).planets.Merkurius, ground(b, place))[0];
}

/** From an evening on. Begin a month back, and what is going on now has the day it began. */
export function skyEvents(from: string, place: Place, days = 365): SkyEvent[] {
  const out: SkyEvent[] = [], dates = Array.from({ length: days }, (_, i) => addDays(from, i)), sky = [addDays(from, -1), ...dates, addDays(from, days)].map((d) => bodies(evening(d))), moon = sky.map((b) => b.moonLit);
  const add = (e: Omit<SkyEvent, "id">) => out.push({ ...e, id: `${e.name}-${e.item ?? ""}-${e.best}` });

  const lows = [addDays(from, -1), ...dates].map((d) => deepest(d, place));
  let sun = false;
  for (const [i, date] of dates.entries()) {
    const k = i + 1, shower = SHOWERS.find((s) => s.evening === date.slice(5)), low = lows[k]!, before = lows[k - 1]!;
    if (shower) add({ kind: "showers", name: shower.name, date, best: date, peak: at(shower.best < "12" ? addDays(date, 1) : date, shower.best), item: "met", moon: moon[k], big: shower.name !== "quadrantids" });
    // The week around the new moon, when it gets dark at all.
    if (moon[k]! < moon[k - 1]! && moon[k]! <= moon[k + 1]! && low < BLACK) add({ kind: "dark", name: "newMoon", date: addDays(date, -3), to: addDays(date, 3), best: date, item: null });
    if (moon[k]! > moon[k - 1]! && moon[k]! >= moon[k + 1]!) for (const d of [addDays(date, -1), date, addDays(date, 1)]) {
      const e = rareTonight(createNight(d, place), place).find((r) => r.item === "ecl");
      if (e) { add({ kind: "eclipses", name: e.total ? "moonTotal" : "moonPart", date: d, best: d, from: e.from, until: e.to, peak: e.best, item: "ecl", big: true }); break; }
    }
    for (const p of ["Jupiter", "Mars", "Saturnus"] as Planet[]) {
      const [a, b, c] = [sky[k - 1]!, sky[k]!, sky[k + 1]!].map((s) => apart(s.sun, s.planets[p])) as [number, number, number];
      if (b > 165 && b > a && b >= c) add({ kind: "planets", name: "near", date, best: date, item: p, big: true });
    }
    if (low >= BLACK && before < BLACK) {
      let back = date;
      while (deepest(back, place) >= BLACK) back = addDays(back, 1);
      add({ kind: "dark", name: "lastDark", date: addDays(date, -1), best: addDays(date, -1), item: null, back });
    }
    // Only with the moon right beside it is there anything to look for.
    const s = !sun && moon[k]! < 0.03 ? sunEclipse(at(date, "00:00"), 1, place) : null;
    if (s) { sun = true; add({ kind: "eclipses", name: "sun", date, best: date, from: s.from, until: s.to, peak: s.best, item: "sol", part: s.part, big: true }); }
    if (low < BLACK && before >= BLACK) add({ kind: "dark", name: "firstDark", date, best: date, item: null, big: true });
  }

  const up = dates.map((date, i) => mercuryAt(date, place, sky[i + 1]!)), high = (i: number) => up[i] !== undefined && up[i] > MERCURY.alt;
  for (let i = 0; i < up.length; i++) {
    if (!high(i)) continue;
    let j = i;
    while (high(j + 1)) j++;
    // One that goes on past the end is told when all of it can be.
    if (j - i + 1 >= MERCURY.nights && j < up.length - 1) { const top = up.indexOf(Math.max(...up.slice(i, j + 1)), i); add({ kind: "planets", name: "mercury", date: dates[i]!, to: dates[j]!, best: dates[top]!, item: "Merkurius" }); }
    i = j;
  }
  for (const y of new Set(dates.map((d) => d.slice(0, 4)))) for (const [a, b] of [["03-06", "04-04"], ["09-09", "10-08"]]) if (`${y}-${b}` >= from && `${y}-${a}` <= dates.at(-1)!) add({ kind: "aurora", name: "aurora", date: `${y}-${a}`, to: `${y}-${b}`, best: `${y}-${a}`, item: "aur" });
  return out.sort((a, b) => a.date.localeCompare(b.date));
}
/** How far back the list begins. */
export const BEHIND = 40;
/** A year of it, and what has been lately. */
export const yearOf = (today: string, place: Place) => skyEvents(addDays(today, -BEHIND), place, BEHIND + 366);
export const ahead = (e: SkyEvent, today: string) => (e.to ?? e.date) >= today;
/** Is it on that evening? */
export const onDay = (e: SkyEvent, date: string) => date >= e.date && date <= (e.to ?? e.date);
