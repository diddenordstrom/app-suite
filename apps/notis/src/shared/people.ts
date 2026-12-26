import { withoutStrikes } from "./rows";
import { startsWord } from "./search";
import type { Day, Note, Person, PersonPatch } from "./api";
import { newestFirst, noteTime } from "./happened";
import { parseList } from "./list";
import { partsOf } from "./names";
import { plain } from "./markdown";
import { findTags, isPerson, type Known, splitSentences, tagKey, tagName, withNames } from "./tags";
import { addDays, daysBetween, localDay, nextDate, whenIn } from "./when";

/**
 * Who to get in touch with and what about, worked out from dates and the user's own words; no language model. One
 * calm suggestion at a time: nothing turns red, and "not now" is always an answer (docs/decisions/notis.md).
 */

export const RHYTHMS = [7, 30, 60, 90, 182, 365, 0] as const;
/** Presents are tagged with this. */
export const GIFTS = "#klappar";
const BIRTHDAY_AHEAD = 10;
/** How long something that was to happen is still worth asking about. */
const THREAD_DAYS = 45;
const DAY = 86_400_000;
export const SNOOZE_DAYS = 14;

export const newPerson = (tag: string, addedAt: number): Person =>
  ({ tag, every: null, birthday: null, days: [], outside: false, town: "", phone: "", also: [], contactAt: null, snoozedUntil: null, addedAt });

/** Two entries about the same person, made one: what the kept one lacks is filled in from the other. */
export const mergePerson = (kept: Person, other: Person): Person => ({
  ...kept,
  every: kept.every ?? other.every, birthday: kept.birthday ?? other.birthday, town: kept.town || other.town, phone: kept.phone || other.phone,
  days: [...kept.days, ...other.days.filter((d) => !kept.days.some((k) => k.date === d.date && k.label === d.label))], outside: kept.outside && other.outside,
  also: [...new Set([...kept.also, ...other.also])].slice(0, 10),
  contactAt: Math.max(kept.contactAt ?? 0, other.contactAt ?? 0) || null, addedAt: Math.min(kept.addedAt, other.addedAt),
});
/** After a new name the old one is still found in what is said. Null when there is no entry to change. */
export function renamePerson(people: readonly Person[], from: string, to: string): Person | null {
  const old = people.find((p) => tagKey(p.tag) === tagKey(from));
  const there = tagKey(from) === tagKey(to) ? undefined : people.find((p) => tagKey(p.tag) === tagKey(to));
  const base = there ? mergePerson(there, old ?? { ...newPerson(from, there.addedAt) }) : old && { ...old, tag: to };
  if (!base) return null;
  const same = (n: string) => tagKey(`@${n}`) === tagKey(to);
  return { ...base, also: [...new Set([...base.also, tagName(from)])].filter((n) => !same(n)).slice(0, 10) };
}

/** What can be saved about someone, to put it back as it was. */
export const personDetails = ({ every, birthday, days, outside, town, phone, also, contactAt, snoozedUntil }: Person): PersonPatch => ({ every, birthday, days, outside, town, phone, also, contactAt, snoozedUntil });

type Who = Pick<Person, "tag" | "also" | "outside">;
/** The family's tag for someone with a last name; null for those who only share it. */
export const familyOf = (p: Pick<Person, "tag" | "outside">): string | null => { const { last } = partsOf(tagName(p.tag)); return last && !p.outside ? `@${last}` : null; };
/** The tags whose notes are about someone: their own, and their family's. A family can also be given as another name. */
export const tagsFor = (p: Who): string[] => [p.tag, ...(familyOf(p) ? [familyOf(p)!] : []), ...p.also.map((n) => `@${n}`)].map(tagKey);

const has = (n: Note, tag: string) => n.tags.some((t) => tagKey(t) === tagKey(tag));
export function notesAbout(notes: readonly Note[], p: Who): Note[] {
  const keys = new Set(tagsFor(p));
  return notes.filter((n) => n.tags.some((t) => keys.has(tagKey(t))));
}
/** Notes that mention someone but were made before the name was known: they lack the tag. */
export const untagged = (notes: readonly Note[], tag: string, known: readonly Known[]): Note[] => notes.filter((n) => n.text && !has(n, tag) && findTags(n.text, known).some((t) => tagKey(t) === tagKey(tag)));
/** An idea for a present. "Karin fick en bok" is about one that has been given. */
export const isGift = (n: Note): boolean => has(n, GIFTS) && !/(?<!\p{L})(?:fick|har fått)(?!\p{L})/iu.test(n.text);

/** "Hon börjar i mars" goes on about whoever the sentence before was about. */
const GOES_ON = /^(?:och |men |sen |sedan )?(?:hon|han|hen|de|dom|henne|honom|dem|hennes|hans|deras)(?!\p{L})/iu;
/** "@Karin, Johan och Lisa." says who was there, and nothing about any of them. */
const ONLY_NAMES = /^(?:(?:@?\p{Lu}[\p{L}-]*|@\p{L}[\p{L}-]*|och|samt|&)[\s,.]*)+$/u;
const BULLET = /^\s*[-*•] /;
/**
 * Notes as they concern one person. An evening told in one go names many; on Karin's page only what is said of her
 * is wanted. A note about her alone, or one that has her tag without naming her, is left whole. Each note is read
 * once, whoever asks.
 */
export function excerpts(people: readonly Pick<Person, "tag" | "also" | "outside">[]): (n: Note, p: Who) => Note {
  const read = new Map<string, { text: string; who: Set<string> }[]>();
  const partsOfNote = (n: Note) => {
    let parts = read.get(n.id);
    if (parts) return parts;
    const known = withNames(n.tags.filter(isPerson), people);
    let who = new Set<string>();
    let row = false;
    parts = withoutStrikes(n.text).split(/\n+/).flatMap(splitSentences).map((text) => {
      const named = findTags(text, known).filter(isPerson).map(tagKey);
      // "Karin fick:" with what she got in rows below.
      if (named.length) who = new Set(named);
      else if (!GOES_ON.test(text) && !(row && BULLET.test(text))) who = new Set();
      row = (named.length > 0 && text.endsWith(":")) || (row && BULLET.test(text));
      return { text, who };
    });
    read.set(n.id, parts);
    return parts;
  };
  return (n, p) => {
    if (!n.text || n.tags.filter(isPerson).length < 2 || parseList(n.text)) return n;
    const keys = tagsFor(p);
    const mine = partsOfNote(n).filter((s) => !ONLY_NAMES.test(s.text) && keys.some((k) => s.who.has(k)));
    return mine.length ? { ...n, text: mine.map((s) => s.text).join("\n") } : n;
  };
}

export interface Family { name: string; tag: string; members: Person[]; /** Same last name, but not one of them. */ outside: Person[] }
/** Last names that two people share, or that have notes of their own. */
export function families(notes: readonly Note[], people: readonly Person[]): Family[] {
  const all = new Map<string, Family>();
  for (const p of allTagged(notes, people)) {
    const { last } = partsOf(tagName(p.tag));
    if (!last) continue;
    const f = all.get(tagKey(last)) ?? { name: last, tag: `@${last}`, members: [], outside: [] };
    (p.outside ? f.outside : f.members).push(p);
    all.set(tagKey(last), f);
  }
  return [...all.values()].filter((f) => f.members.length + f.outside.length > 1 || (f.members.length > 0 && notes.some((n) => has(n, f.tag))));
}

/** Everyone: those with details of their own and those only mentioned in a tag so far. A family is no person. */
export function everyone(notes: readonly Note[], people: readonly Person[]): Person[] {
  const all = allTagged(notes, people);
  const last = new Set(all.flatMap((p) => familyOf(p) ?? []).map(tagKey));
  return all.filter((p) => !last.has(tagKey(p.tag)));
}
function allTagged(notes: readonly Note[], people: readonly Person[]): Person[] {
  const all = new Map(people.map((p) => [tagKey(p.tag), p]));
  for (const n of notes) for (const t of n.tags) {
    if (!isPerson(t)) continue;
    const p = all.get(tagKey(t));
    if (!p) all.set(tagKey(t), newPerson(t, n.createdAt));
    else if (!people.includes(p) && n.createdAt < p.addedAt) all.set(tagKey(t), { ...p, addedAt: n.createdAt });
  }
  return [...all.values()];
}

/** The next time a day comes, and how many years it will be; null for one that has been and does not come back. */
export function nextDay(d: Day, today: string): { on: string; years: number } | null {
  const on = d.yearly && d.date < today ? nextDate(d.date.slice(5), today) : d.date;
  return on < today ? null : { on, years: Number(on.slice(0, 4)) - Number(d.date.slice(0, 4)) };
}

/** The last time they were in touch: when the user said so, or else the last note about them (a gift idea or a list is no talk). */
export function lastContact(p: Person, about: readonly Note[]): number | null {
  const times = [...(p.contactAt ? [p.contactAt] : []), ...about.filter((n) => !isGift(n) && !parseList(n.text)).map(noteTime)];
  return times.length ? Math.max(...times) : null;
}

const cut = (s: string, max = 90) => (s.length <= max ? s : `${s.slice(0, max).replace(/\s+\S*$/, "")}…`);
const tidy = (s: string) => s.replace(/(?:\s+[@#][\p{L}\p{N}_-]+[.,]?)+$/u, "").replace(/@(?=\p{L})/gu, "").replace(/[.\s]+$/, "").trim();

/** What was last talked about: up to `max` short sentences from the latest notes, in the user's own words. */
export function lastTopics(about: readonly Note[], max = 2): string[] {
  const out: string[] = [];
  for (const n of [...about].sort(newestFirst)) {
    if (!n.text || isGift(n) || parseList(n.text)) continue;
    for (const s of splitSentences(plain(n.text.slice(0, 1500))).map(tidy)) {
      // "Det var kul" says nothing next time.
      if (s.split(/\s+/).length < 4) continue;
      out.push(cut(s));
      if (out.length === max) return out;
    }
  }
  return out;
}

export interface Thread { note: Note; day: string }
/** Things said about them that were to happen, by day; only those that have not come yet or came lately. */
export function threads(about: readonly Note[], today: string, timeZone?: string): Thread[] {
  return about.flatMap((note) => {
    if (!note.text || isGift(note) || parseList(note.text)) return [];
    const day = whenIn(note.text, localDay(note.createdAt, timeZone));
    return day && daysBetween(day, today) <= THREAD_DAYS ? [{ note, day }] : [];
  }).sort((a, b) => (a.day < b.day ? -1 : 1));
}

export interface Suggestion {
  tag: string;
  name: string;
  /** birthday: soon. day: another of their days is soon. thread: something they were to do has come. time: it has been a while. */
  reason: "birthday" | "day" | "thread" | "time";
  /** The user's word for the day, and how many years it is (0: the first time). */
  day?: { label: string; years: number };
  /** Days to the birthday or day; days since the last contact for the others (null: never). */
  days: number | null;
  /** What to talk about, in the user's own words. */
  topics: string[];
  gifts: string[];
}

export function suggestions(notes: readonly Note[], people: readonly Person[], { now, timeZone }: { now: number; timeZone?: string }): Suggestion[] {
  const today = localDay(now, timeZone);
  const only = excerpts(people);
  const out: { s: Suggestion; weight: number }[] = [];
  for (const p of everyone(notes, people)) {
    // Only those the user has said they want to keep in touch with; most names are just names.
    const every = p.every ?? 0;
    const dated = p.birthday !== null || p.days.length > 0;
    // Most names in a heap are just names: nothing is suggested for them, so nothing is worked out either.
    if (!every && !dated) continue;
    const about = notesAbout(notes, p).map((n) => only(n, p));
    const last = lastContact(p, about);
    const since = last === null ? null : daysBetween(localDay(last, timeZone), today);
    const base = { tag: p.tag, name: tagName(p.tag), days: since, topics: lastTopics(about), gifts: about.filter(isGift).map((n) => cut(tidy(plain(n.text)))) };
    const snoozed = p.snoozedUntil !== null && p.snoozedUntil > now;
    if (snoozed) continue;

    const birthday = p.birthday && daysBetween(today, nextDate(p.birthday.slice(5), today));
    if (birthday !== null && birthday !== "" && birthday <= BIRTHDAY_AHEAD && !(birthday === 0 && since === 0 && p.contactAt)) {
      out.push({ s: { ...base, reason: "birthday", days: birthday }, weight: 1000 - birthday });
      continue;
    }
    const day = p.days.flatMap((d) => { const next = nextDay(d, today); return next ? [{ label: d.label, years: next.years, in: daysBetween(today, next.on) }] : []; }).sort((a, b) => a.in - b.in)[0];
    if (day && day.in <= BIRTHDAY_AHEAD) {
      out.push({ s: { ...base, reason: "day", days: day.in, day: { label: day.label, years: day.years } }, weight: 990 - day.in });
      continue;
    }
    if (!every) continue;
    const come = threads(about, today, timeZone).filter((t) => t.day <= today && (last === null || localDay(last, timeZone) < t.day)).at(-1);
    if (come) {
      const topic = lastTopics([come.note], 2);
      out.push({ s: { ...base, reason: "thread", topics: topic.length ? topic : base.topics }, weight: 500 - daysBetween(come.day, today) });
      continue;
    }
    const waited = since ?? daysBetween(localDay(p.addedAt, timeZone), today);
    if (waited >= every) out.push({ s: { ...base, reason: "time" }, weight: Math.min(400, (waited / every) * 10) });
  }
  return out.sort((a, b) => b.weight - a.weight || a.s.name.localeCompare(b.s.name, "sv")).map((x) => x.s);
}

/** "Not now": a while, but a birthday or other day comes back on the day itself. */
export function snoozeUntil(s: Pick<Suggestion, "reason" | "days">, now: number, timeZone?: string): number {
  if ((s.reason !== "birthday" && s.reason !== "day") || !s.days) return now + SNOOZE_DAYS * DAY;
  // Midnight as UTC can be a few hours off where the user is, which does not matter for a birthday.
  return new Date(`${addDays(localDay(now, timeZone), s.days)}T00:00:00Z`).getTime() - 2 * 3_600_000;
}

const low = (s: string) => s.trim().toLocaleLowerCase("sv");
/** The towns people live in, the most common first, each spelled one way. */
export function townsOf(people: readonly Pick<Person, "town">[]): string[] {
  const all = new Map<string, { town: string; count: number }>();
  for (const { town } of people) {
    if (!town.trim()) continue;
    const x = all.get(low(town)) ?? { town: town.trim(), count: 0 };
    x.count++;
    all.set(low(town), x);
  }
  return [...all.values()].sort((a, b) => b.count - a.count || a.town.localeCompare(b.town, "sv")).map((x) => x.town);
}
/** What to offer in the town field: those that begin like it, or the usual ones when it is empty. None once it is one of them. */
export const townOffers = (towns: readonly string[], typed: string): string[] =>
  towns.some((x) => low(x) === low(typed)) ? [] : towns.filter((x) => startsWord(x, typed)).slice(0, 3);
/** "göteborg" is saved as the "Göteborg" already there. */
export const sameTown = (towns: readonly string[], typed: string): string => towns.find((x) => low(x) === low(typed)) ?? typed.trim();

export interface Neighbour { p: Person; /** When you last talked; null = never. */ last: number | null }
/** Who lives in a town that begins like the search, the one it has been longest since first. One letter is too little to go by. */
export function whoIn(notes: readonly Note[], people: readonly Person[], search: string): Neighbour[] {
  if (search.trim().length < 2 || /^[@#]/.test(search.trim())) return [];
  return people.filter((p) => p.town && startsWord(p.town, search))
    .map((p) => ({ p, last: lastContact(p, notesAbout(notes, p)) }))
    .sort((a, b) => (a.last ?? 0) - (b.last ?? 0) || a.p.tag.localeCompare(b.p.tag, "sv"));
}
