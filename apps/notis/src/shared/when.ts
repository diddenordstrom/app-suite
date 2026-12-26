/** Dates as "YYYY-MM-DD", and the Swedish ways of saying when, found in a note so that it can come back in time. */

const pad = (n: number) => String(n).padStart(2, "0");
const utc = (day: string) => new Date(`${day}T00:00:00Z`);
const dayOf = (d: Date) => d.toISOString().slice(0, 10);
export const addDays = (day: string, n: number): string => { const d = utc(day); d.setUTCDate(d.getUTCDate() + n); return dayOf(d); };
export const daysBetween = (from: string, to: string): number => Math.round((utc(to).getTime() - utc(from).getTime()) / 86_400_000);
/** The date where the user is; the server passes their time zone, the phone uses its own. */
export const localDay = (ms: number, timeZone?: string): string => new Intl.DateTimeFormat("en-CA", { timeZone, year: "numeric", month: "2-digit", day: "2-digit" }).format(ms);

export const MONTHS = ["januari", "februari", "mars", "april", "maj", "juni", "juli", "augusti", "september", "oktober", "november", "december"];
export const WEEKDAYS = ["söndag", "måndag", "tisdag", "onsdag", "torsdag", "fredag", "lördag"];
const NUMBERS: Record<string, number> = { en: 1, ett: 1, två: 2, tre: 3, fyra: 4, fem: 5, sex: 6, sju: 7, åtta: 8, nio: 9, tio: 10 };
/** "Den tolfte januari", as speech to text may write it. */
export const ORDINALS = ["första", "andra", "tredje", "fjärde", "femte", "sjätte", "sjunde", "åttonde", "nionde", "tionde", "elfte", "tolfte", "trettonde", "fjortonde", "femtonde", "sextonde", "sjuttonde", "artonde", "nittonde", "tjugonde",
  "tjugoförsta", "tjugoandra", "tjugotredje", "tjugofjärde", "tjugofemte", "tjugosjätte", "tjugosjunde", "tjugoåttonde", "tjugonionde", "trettionde", "trettioförsta"];
/** Roughly when a season has come. */
const SEASONS: [RegExp, string][] = [[/(?:i vår|till våren|på våren)/, "04-01"], [/(?:i sommar|till sommaren|på sommaren)/, "06-20"], [/(?:i höst|till hösten|på hösten)/, "09-15"], [/(?:i vinter|till vintern|på vintern)/, "12-01"], [/efter nyår/, "01-03"], [/(?:till|i|före|innan) jul(?:en)?/, "12-15"]];

/** The next time a "MM-DD" comes, `from` included. 29 February is the 28th in other years. */
export function nextDate(monthDay: string, from: string): string {
  const year = Number(from.slice(0, 4));
  const on = (y: number) => (monthDay === "02-29" && new Date(Date.UTC(y, 1, 29)).getUTCMonth() !== 1 ? `${y}-02-28` : `${y}-${monthDay}`);
  return on(year) >= from ? on(year) : on(year + 1);
}

/**
 * The first day in the future that a text speaks of, counted from the day it was said; null when it names none.
 * `exact` leaves out what is only roughly a day: "i mars", "nästa vecka", "till sommaren".
 */
export function whenIn(text: string, said: string, exact = false): string | null {
  const t = text.toLocaleLowerCase("sv");
  const word = (re: string) => new RegExp(`(?<![\\p{L}\\p{N}])(?:${re})(?![\\p{L}\\p{N}])`, "u").exec(t);
  const found: string[] = [];

  const date = word(`(\\d{1,2}|${ORDINALS.join("|")})(?::?[ea])?\\s+(${MONTHS.map((m) => `${m}|${m.slice(0, 3)}`).join("|")})`);
  if (date) {
    const day = ORDINALS.indexOf(date[1]) + 1 || Number(date[1]);
    const month = MONTHS.findIndex((m) => m.startsWith(date[2].slice(0, 3)));
    if (day >= 1 && day <= new Date(Date.UTC(2024, month + 1, 0)).getUTCDate()) found.push(nextDate(`${pad(month + 1)}-${pad(day)}`, addDays(said, 1)));
  } else if (!exact) {
    const month = word(`(?:i|till|under|innan|före|efter)\\s+(?:början av |mitten av |slutet av )?(${MONTHS.join("|")})`);
    // Said in March, "i mars" is now and not something to come back to.
    if (month && MONTHS.indexOf(month[1]) !== Number(said.slice(5, 7)) - 1) found.push(nextDate(`${pad(MONTHS.indexOf(month[1]) + 1)}-01`, said));
  }
  // "Tandläkare fredag klockan tio" too, but not "varje fredag" or "förra fredag".
  const days = WEEKDAYS.join("|");
  const weekday = word(`(?:på|till|nu)\\s+(${days})`) ?? word(`(?<!(?:varje|varannan|förra|en)\\s+)(${days})(?=\\s+(?:kl|klockan|halv|förmiddag|eftermiddag|kväll|morgon))`);
  if (weekday) found.push(addDays(said, ((WEEKDAYS.indexOf(weekday[1]) - utc(said).getUTCDay() + 6) % 7) + 1));
  if (word("i\\s?övermorgon")) found.push(addDays(said, 2));
  else if (word("i\\s?morgon")) found.push(addDays(said, 1));
  if (!exact && word("nästa vecka")) found.push(addDays(said, 7));
  if (!exact && word("nästa månad")) { const d = utc(`${said.slice(0, 7)}-01`); d.setUTCMonth(d.getUTCMonth() + 1); found.push(dayOf(d)); }
  const later = word(`om\\s+(?:ungefär\\s+|cirka\\s+)?(\\d{1,2}|${Object.keys(NUMBERS).join("|")})\\s+(dag|dagar|vecka|veckor|månad|månader)`);
  if (later && !(exact && later[2].startsWith("m"))) found.push(addDays(said, (NUMBERS[later[1]] ?? Number(later[1])) * (later[2].startsWith("d") ? 1 : later[2].startsWith("v") ? 7 : 30)));
  if (!exact) for (const [re, monthDay] of SEASONS) if (word(re.source)) found.push(nextDate(monthDay, addDays(said, 1)));
  return found.sort()[0] ?? null;
}

/** Whether one has been away too long. Not knowing since when, or a clock that has gone back, counts as too long. */
export function awayTooLong(minutes: number, since: number | null, now: number): boolean {
  return since === null || !Number.isFinite(since) || now < since || now - since >= minutes * 60_000;
}
