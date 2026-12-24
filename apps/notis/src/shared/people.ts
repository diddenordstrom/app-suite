import type { Note, Person } from "./api";
import { parseList } from "./list";
import { plain } from "./markdown";
import { isPerson, splitSentences, tagKey, tagName } from "./tags";
import { addDays, daysBetween, localDay, nextDate, whenIn } from "./when";

/**
 * Who to get in touch with and what about, worked out from dates and the user's own words; no language model. One
 * calm suggestion at a time: nothing turns red, and "not now" is always an answer (docs/decisions/notis.md).
 */

/** Days between contacts when nothing is chosen. 0 = never suggest. */
export const DEFAULT_EVERY = 90;
export const RHYTHMS = [7, 30, 60, 90, 182, 365, 0] as const;
/** Presents are tagged with this. */
export const GIFTS = "#klappar";
const BIRTHDAY_AHEAD = 10;
/** How long something that was to happen is still worth asking about. */
const THREAD_DAYS = 45;
const DAY = 86_400_000;
export const SNOOZE_DAYS = 14;

export const newPerson = (tag: string, addedAt: number): Person =>
  ({ tag, every: null, birthday: null, town: "", phone: "", also: [], contactAt: null, snoozedUntil: null, addedAt });

const has = (n: Note, tag: string) => n.tags.some((t) => tagKey(t) === tagKey(tag));
/** Two entries about the same person, made one: what the kept one lacks is filled in from the other. */
export const mergePerson = (kept: Person, other: Person): Person => ({
  ...kept,
  every: kept.every ?? other.every, birthday: kept.birthday ?? other.birthday, town: kept.town || other.town, phone: kept.phone || other.phone,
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

export const notesAbout = (notes: readonly Note[], tag: string): Note[] => notes.filter((n) => has(n, tag));
export const isGift = (n: Note): boolean => has(n, GIFTS);

/** Everyone: those with details of their own and those only mentioned in a tag so far. */
export function everyone(notes: readonly Note[], people: readonly Person[]): Person[] {
  const all = new Map(people.map((p) => [tagKey(p.tag), p]));
  for (const n of notes) for (const t of n.tags) {
    if (!isPerson(t)) continue;
    const p = all.get(tagKey(t));
    if (!p) all.set(tagKey(t), newPerson(t, n.createdAt));
    else if (!people.includes(p) && n.createdAt < p.addedAt) all.set(tagKey(t), { ...p, addedAt: n.createdAt });
  }
  return [...all.values()];
}

/** The last time they were in touch: when the user said so, or else the last note about them (a gift idea or a list is no talk). */
export function lastContact(p: Person, about: readonly Note[]): number | null {
  const times = [...(p.contactAt ? [p.contactAt] : []), ...about.filter((n) => !isGift(n) && !parseList(n.text)).map((n) => n.createdAt)];
  return times.length ? Math.max(...times) : null;
}

const cut = (s: string, max = 90) => (s.length <= max ? s : `${s.slice(0, max).replace(/\s+\S*$/, "")}…`);
const tidy = (s: string) => s.replace(/(?:\s+[@#][\p{L}\p{N}_-]+[.,]?)+$/u, "").replace(/@(?=\p{L})/gu, "").replace(/[.\s]+$/, "").trim();

/** What was last talked about: up to `max` short sentences from the latest notes, in the user's own words. */
export function lastTopics(about: readonly Note[], max = 2): string[] {
  const out: string[] = [];
  for (const n of [...about].sort((a, b) => b.createdAt - a.createdAt)) {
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
  /** birthday: soon. thread: something they were to do has come. time: it has been a while. */
  reason: "birthday" | "thread" | "time";
  /** Days to the birthday; days since the last contact for the others (null: never). */
  days: number | null;
  /** What to talk about, in the user's own words. */
  topics: string[];
  gifts: string[];
}

export function suggestions(notes: readonly Note[], people: readonly Person[], { now, timeZone }: { now: number; timeZone?: string }): Suggestion[] {
  const today = localDay(now, timeZone);
  const out: { s: Suggestion; weight: number }[] = [];
  for (const p of everyone(notes, people)) {
    const every = p.every ?? DEFAULT_EVERY;
    const about = notesAbout(notes, p.tag);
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

/** "Not now": a while, but a birthday comes back on the day itself. */
export function snoozeUntil(s: Pick<Suggestion, "reason" | "days">, now: number, timeZone?: string): number {
  if (s.reason !== "birthday" || !s.days) return now + SNOOZE_DAYS * DAY;
  // Midnight as UTC can be a few hours off where the user is, which does not matter for a birthday.
  return new Date(`${addDays(localDay(now, timeZone), s.days)}T00:00:00Z`).getTime() - 2 * 3_600_000;
}
