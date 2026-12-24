import type { Note } from "./api";
import { tagKey } from "./tags";

const DATE = new Intl.DateTimeFormat("sv", { weekday: "long", day: "numeric", month: "long", year: "numeric" });

/** Notes that match every word of the search, in their text, tags or date ("24 december", "torsdag"), and the tag (its key) if one is chosen. */
export function filterNotes(notes: readonly Note[], search: string, key: string | null): Note[] {
  const words = search.toLocaleLowerCase("sv").split(/\s+/).filter(Boolean);
  return notes.filter((n) => {
    if (key && !n.tags.some((t) => tagKey(t) === key)) return false;
    const hay = `${n.text} ${n.tags.join(" ")} ${DATE.format(n.createdAt)}`.toLocaleLowerCase("sv");
    return words.every((w) => hay.includes(w));
  });
}
