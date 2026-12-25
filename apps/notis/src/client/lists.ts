import { DIARY, type Listen, type Note, type OwnRule, TELL } from "@/shared/api";
import { type Kind, isAim, type Row, rowsIn, tellIn, tickRow } from "@/shared/rows";
import { findTags, isPerson, tagKey, tagName, uniqueTags } from "@/shared/tags";
import { t } from "./i18n";
import { act, now, offerUndo } from "./store";

/** The lists are ways of looking at the heap: nothing is kept anywhere else. */
export const TELL_PATH = "/prata-om";
export const BUY_PATH = "/inkop";
export const tagPath = (tag: string) => `/tagg/${encodeURIComponent(tagName(tag))}`;

export interface Found { note: Note; row: Row }
const known = new WeakMap<Note, { listen: Listen; rows: Row[] }>();
/** What is to be done in a note. Kept, since a heap is read through at every change. */
export function rowsOf(note: Note, listen: Listen): Row[] {
  let k = known.get(note);
  if (k?.listen !== listen) known.set(note, (k = { listen, rows: rowsIn(note, listen) }));
  return k.rows;
}
const same = (a: Row, b: Row) => a.kind === b.kind && a.text.toLocaleLowerCase("sv") === b.text.toLocaleLowerCase("sv");

/** Everything of a kind, the newest note first. What is on the list to buy twice is there once. */
export function found(notes: readonly Note[], listen: Listen, kind: Kind): Found[] {
  const seen = new Set<string>();
  return notes.flatMap((note) => rowsOf(note, listen).filter((r) => r.kind === kind).map((row) => ({ note, row }))).filter(({ row }) => {
    if (kind !== "buy") return true;
    const key = `${row.done} ${row.text.toLocaleLowerCase("sv")}`;
    return !seen.has(key) && !!seen.add(key);
  });
}

/** What is to be done about a tag: rows whose own words are about it, and all in a note the user put it on. */
export function about(notes: readonly Note[], listen: Listen, own: readonly OwnRule[], tag: string): Found[] {
  const key = tagKey(tag);
  const words = own.filter((r) => r.tags.some((x) => tagKey(x) === key)).flatMap((r) => r.words).map((w) => w.replace(/\*$/, "").toLocaleLowerCase("sv"));
  const says = (text: string) => { const low = text.toLocaleLowerCase("sv"); return words.some((w) => w && low.includes(w)) || findTags(text, [tag]).some((x) => tagKey(x) === key); };
  return notes.filter((n) => n.tags.some((x) => tagKey(x) === key)).flatMap((note) => {
    const byHand = !says(note.text);
    return rowsOf(note, listen).filter((r) => byHand || says(r.about)).map((row) => ({ note, row }));
  });
}

/** The tags worth a row of their own under Listor: those with something left, and those with a rule. */
export function subjects(notes: readonly Note[], listen: Listen, own: readonly OwnRule[]): { tag: string; left: number }[] {
  const tags = uniqueTags([...own.flatMap((r) => r.tags), ...notes.filter((n) => rowsOf(n, listen).some((r) => !r.done)).flatMap((n) => n.tags)]);
  const ruled = new Set(own.flatMap((r) => r.tags.map(tagKey)));
  return tags.filter((x) => !isPerson(x) && !isAim(x) && tagKey(x) !== DIARY)
    .map((tag) => ({ tag, left: about(notes, listen, own, tag).filter((f) => !f.row.done).length })).filter((x) => x.left || ruled.has(tagKey(x.tag)));
}

/** Done, wherever it is written: the same thing to buy in three notes is done in all of them. */
export function tick({ note, row }: Found, done: boolean) {
  const { notes, rules } = now();
  const where = row.kind === "buy" ? notes.filter((n) => rowsOf(n, rules.listen).some((r) => same(r, row) && r.done !== done)) : [note];
  const set = (ids: string[], to: boolean) => {
    for (const id of ids) {
      const n = now().notes.find((x) => x.id === id);
      if (!n) continue;
      const text = rowsOf(n, now().rules.listen).filter((r) => same(r, row) && r.done !== to).reduce((x, r) => tickRow(x, r, to), n.text);
      if (text !== n.text) void act({ kind: "update", id, text, base: n.text });
    }
  };
  const ids = where.map((n) => n.id);
  set(ids, done);
  if (done) offerUndo(t("todo.done", { item: row.text }), () => set(ids, false));
}

const without = (tags: readonly string[]) => tags.filter((x) => tagKey(x) !== TELL);
export const toTell = (n: Note) => n.tags.some((x) => tagKey(x) === TELL);

/** Told: only the tag goes. The note is where it was. */
export function told(id: string) {
  const note = now().notes.find((n) => n.id === id);
  if (!note) return;
  void act({ kind: "update", id, tags: without(note.tags) });
  offerUndo(t("tell.told"), () => { const n = now().notes.find((x) => x.id === id); if (n) void act({ kind: "update", id, tags: uniqueTags([TELL, ...n.tags]) }); });
}

/** What a new note, or an older one, says at its start that it is for telling. Null when it does not. */
export const storyIn = (text: string, tags: readonly string[]): string | null => (tags.some((x) => tagKey(x) === DIARY) ? null : tellIn(text, now().rules.listen, false));
/** An older note that begins with "Prata om: ..." gets the tag, and loses those words. */
export function markToTell(note: Note, story: string) {
  void act({ kind: "update", id: note.id, text: story, base: note.text, tags: uniqueTags([TELL, ...note.tags]) });
}
