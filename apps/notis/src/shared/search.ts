import type { Note } from "./api";
import { noteTime } from "./happened";
import { tagKey } from "./tags";

const DATE = new Intl.DateTimeFormat("sv", { weekday: "long", day: "numeric", month: "long", year: "numeric" });

/** Notes that match every word of the search, in their text, tags or date ("24 december", "torsdag"), and one of the tags (their keys) if any are chosen. */
export function filterNotes(notes: readonly Note[], search: string, keys: readonly string[] | null): Note[] {
  const words = search.toLocaleLowerCase("sv").split(/\s+/).filter(Boolean);
  return notes.filter((n) => {
    if (keys && !n.tags.some((t) => keys.includes(tagKey(t)))) return false;
    const hay = `${n.text} ${n.tags.join(" ")} ${DATE.format(noteTime(n))}`.toLocaleLowerCase("sv");
    return words.every((w) => hay.includes(w));
  });
}

/** Whether a name or tag has a word that begins like the search: "ev" and "and" both find Eva Andersson. */
export function startsWord(name: string, search: string): boolean {
  const q = search.trim().toLocaleLowerCase("sv").replace(/^[@#]/, "");
  const n = name.toLocaleLowerCase("sv").replace(/^[@#]/, "");
  return n.startsWith(q) || n.split(/[\s-]+/).some((w) => w.startsWith(q));
}

export interface TagUse { tag: string; count: number; /** What counts is what is used now: a recent note weighs more. */ weight: number }
const RECENT = 60 * 86_400_000;
/** The tags `which` lets through, the most in use first. */
export function tagUse(notes: readonly Note[], now: number, which: (tag: string) => boolean): TagUse[] {
  const all = new Map<string, TagUse>();
  for (const n of notes) for (const tag of n.tags) {
    if (!which(tag)) continue;
    const u = all.get(tagKey(tag)) ?? { tag, count: 0, weight: 0 };
    u.count++;
    u.weight += now - n.createdAt < RECENT ? 4 : 1;
    all.set(tagKey(tag), u);
  }
  return [...all.values()].sort((a, b) => b.weight - a.weight || a.tag.localeCompare(b.tag, "sv"));
}
