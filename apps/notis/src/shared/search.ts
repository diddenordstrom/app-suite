import type { Note } from "./api";
import { tagKey } from "./tags";

const DATE = new Intl.DateTimeFormat("sv", { weekday: "long", day: "numeric", month: "long", year: "numeric" });

/** Notes that match every word of the search, in their text, tags or date ("24 december", "torsdag"), and one of the tags (their keys) if any are chosen. */
export function filterNotes(notes: readonly Note[], search: string, keys: readonly string[] | null): Note[] {
  const words = search.toLocaleLowerCase("sv").split(/\s+/).filter(Boolean);
  return notes.filter((n) => {
    if (keys && !n.tags.some((t) => keys.includes(tagKey(t)))) return false;
    const hay = `${n.text} ${n.tags.join(" ")} ${DATE.format(n.createdAt)}`.toLocaleLowerCase("sv");
    return words.every((w) => hay.includes(w));
  });
}
