import { type CalendarEvent, MAX_EVENT_TITLE } from "./api";
import { plain } from "./markdown";
import { addDays, localDay, whenIn } from "./when";

/** When to be reminded, read from what was said. Runs on the phone, so times are the user's own. */

const NUMBERS: Record<string, number> = { en: 1, ett: 1, två: 2, tre: 3, fyra: 4, fem: 5, tio: 10, femton: 15, tjugo: 20, trettio: 30 };
const word = (text: string, re: string) => new RegExp(`(?<![\\p{L}\\p{N}])(?:${re})(?![\\p{L}\\p{N}])`, "u").exec(text);
const HOURS = ["ett", "två", "tre", "fyra", "fem", "sex", "sju", "åtta", "nio", "tio", "elva", "tolv"];
const HOUR = `\\d{1,2}|${HOURS.join("|")}`;
const hourOf = (w: string) => HOURS.indexOf(w) + 1 || Number(w);
/** Nine: awake, and with the day ahead. */
export const MORNING = 9;
export const EVENING = 18;

/** A day and a time on the user's clock. */
export const at = (day: string, hour: number, minute = 0): number => {
  const [y, m, d] = day.split("-").map(Number);
  return new Date(y, m - 1, d, hour, minute).getTime();
};

function timeIn(t: string): { hour: number; minute: number } | null {
  // "Kl 15.30", "klockan tio", "halv tre", "klockan kvart över två".
  const clock = word(t, `(?:kl\\.?|klockan)\\s*(?:(kvart över|kvart i|halv)\\s+)?(${HOUR})(?:[.:](\\d{2}))?`) ?? word(t, `(kvart över|kvart i|halv)\\s+(${HOUR})`);
  if (clock && hourOf(clock[2]) < 24 && Number(clock[3] ?? 0) < 60) {
    const [part, named] = [clock[1], hourOf(clock[2])];
    let hour = part === "halv" || part === "kvart i" ? (named + 23) % 24 : named;
    const minute = part === "halv" ? 30 : part === "kvart i" ? 45 : part ? 15 : Number(clock[3] ?? 0);
    // Said aloud, three is in the afternoon and eight in the evening is twenty. "03.00" is written by someone who means it.
    const late = word(t, "i\\s?kväll|på kvällen|\\p{L}+ kväll|i eftermiddag|på eftermiddagen|\\p{L}+ eftermiddag");
    const early = clock[3] !== undefined || word(t, "bitti|tidigt|på morgonen|på natten|i natt|\\p{L}+ morgon(?<!i\\s?morgon)");
    if (hour < 12 && (late || (hour >= 1 && hour < 7 && !early))) hour += 12;
    return { hour, minute };
  }
  if (word(t, "i\\s?kväll|på kvällen|\\p{L}+ kväll")) return { hour: EVENING, minute: 0 };
  if (word(t, "bitti|tidigt")) return { hour: 7, minute: 0 };
  if (word(t, "på förmiddagen|på morgonen")) return { hour: MORNING, minute: 0 };
  if (word(t, "(?:vid|till|efter) lunch|på lunchen")) return { hour: 12, minute: 0 };
  if (word(t, "i eftermiddag|på eftermiddagen|\\p{L}+ eftermiddag")) return { hour: 14, minute: 0 };
  return null;
}

/** The time a text speaks of, counted from when it was said; null when it names none or it has been. */
export function remindIn(text: string, said: number, now = said): number | null {
  const t = text.toLocaleLowerCase("sv");
  const soon = word(t, `om (?:(?:ungefär |cirka )?(\\d{1,3}|${Object.keys(NUMBERS).join("|")}) (minuter|minut|min|timmar|timme|tim)|(en kvart)|(en halvtimme))`);
  if (soon) {
    const minutes = soon[3] ? 15 : soon[4] ? 30 : (NUMBERS[soon[1]] ?? Number(soon[1])) * (soon[2].startsWith("m") ? 1 : 60);
    const when = said + minutes * 60_000;
    return when > now ? when : null;
  }
  const today = localDay(said);
  const time = timeIn(t);
  const day = whenIn(text, today);
  if (!day && !time && !word(t, "i\\s?dag")) return null;
  let when = at(day ?? today, time?.hour ?? (day ? MORNING : EVENING), time?.minute ?? 0);
  // "Kl 8", said in the evening, is tomorrow; "i dag" is not.
  if (!day && time && when <= said && !word(t, "i\\s?dag|i\\s?kväll|i eftermiddag")) when = at(addDays(today, 1), time.hour, time.minute);
  return when > now ? when : null;
}

/** The day a text names, with its time when it names one: what can go in a calendar. "Till sommaren" can't. */
export function eventIn(text: string, said: number, now = said): { start: number } | { day: string } | null {
  const t = text.toLocaleLowerCase("sv");
  const today = localDay(said);
  const day = whenIn(text, today, true) ?? (word(t, "i\\s?dag|i\\s?kväll|i eftermiddag") ? today : null);
  if (!day || day < localDay(now)) return null;
  const time = timeIn(t);
  // "Karin ringde i dag" has been; only a time makes today something to come.
  if (!time) return day > today ? { day } : null;
  const start = at(day, time.hour, time.minute);
  return start > now ? { start } : null;
}

/** Every sentence or row that names a day, on its own, so that each time goes with its own day. */
export function eventsIn(text: string, said: number, now = said): CalendarEvent[] {
  const events: CalendarEvent[] = [];
  for (const part of text.split(/\n+|(?<!(?<!\p{L})kl)[.!?]+\s+/iu)) {
    const title = plain(part.replace(/^\s*(?:[-*+]|\d+\.)\s+(?:\[[ x]\]\s+)?/i, "")).trim().replace(/[\s.,!?]+$/, "").slice(0, MAX_EVENT_TITLE);
    const when = title && eventIn(part, said, now);
    if (when) events.push({ title, ...when });
  }
  return events.slice(0, 3);
}

/** What to offer: what the note itself says first, then the usual ones. */
export function remindOffers(text: string, said: number, now: number): number[] {
  const today = localDay(now);
  const own = remindIn(text.slice(0, 1000), said, now);
  return [...new Set([...(own ? [own] : []), at(today, EVENING), at(addDays(today, 1), MORNING), at(addDays(today, 7), MORNING)])].filter((x) => x > now + 10 * 60_000 || x === own).slice(0, 3);
}
