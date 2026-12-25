import type { Note, Project, Rules } from "@/shared/api";
import { type List, listText, parseList } from "@/shared/list";
import { tagKey, tagName } from "@/shared/tags";
import { t } from "./i18n";
import { act, now, offerUndo } from "./store";

/** Where something to do goes: a project, or the loose ones (null). Both are ordinary notes with a list in them. */
export type Place = Project | null;

export const projectName = (tag: string) => { const s = tagName(tag).replace(/-/g, " "); return s.charAt(0).toLocaleUpperCase("sv") + s.slice(1); };
export const projectPath = (tag: string) => `/projekt/${encodeURIComponent(tagName(tag))}`;
export const placeName = (place: Place) => (place ? projectName(place.tag) : t("todo.title"));
export const projectIn = (rules: Rules, tag: string) => rules.projects.find((p) => tagKey(p.tag) === tagKey(tag));

const listId = (rules: Rules, place: Place) => (place ? projectIn(rules, place.tag)?.list ?? null : rules.todo);
/** The note that holds a place's list, and what is in it; an empty list when there is none yet. */
export function listAt(notes: readonly Note[], rules: Rules, place: Place): { note: Note | undefined; list: List } {
  const id = listId(rules, place);
  const note = id ? notes.find((n) => n.id === id) : undefined;
  return { note, list: (note && parseList(note.text)) ?? { title: placeName(place), items: [] } };
}

/** Lists just made, until the rules know of them: two rows written in a hurry go in the same one. */
const made = new Map<string, string>();
export function saveList(place: Place, text: string) {
  const { notes, rules } = now();
  const { note } = listAt(notes, rules, place);
  const key = place ? tagKey(place.tag) : "";
  const known = listId(rules, place);
  const fresh = made.get(key);
  if (note) return void act({ kind: "update", id: note.id, text, base: note.text });
  if (fresh && fresh !== known) return void act({ kind: "update", id: fresh, text });
  const id = crypto.randomUUID();
  made.set(key, id);
  void act({ kind: "text", id, text, tags: place ? [place.tag] : [], createdAt: Date.now() });
  void act({ kind: "rules", rules: place ? { ...rules, projects: rules.projects.map((p) => (tagKey(p.tag) === key ? { ...p, list: id } : p)) } : { ...rules, todo: id } });
}

/** A list with nothing in it is no list; the note goes, and comes back if that is taken back. */
export function emptied(note: Note | undefined) {
  if (!note) return;
  void act({ kind: "remove", id: note.id });
  offerUndo(t("todo.cleared"), () => void act({ kind: "restore", note }));
}

/** Something ticked can be taken back, whatever has happened to the list since. */
export function ticked(id: string, item: string) {
  offerUndo(t("todo.done", { item }), () => {
    const note = now().notes.find((n) => n.id === id);
    const list = note && parseList(note.text);
    if (!list) return;
    const at = list.items.findIndex((i) => i.done && i.text === item);
    if (at >= 0) void act({ kind: "update", id, text: listText({ ...list, items: list.items.map((i, k) => (k === at ? { ...i, done: false } : i)) }), base: note.text });
  });
}

/** "Köp skruv #altanen" goes to that project, wherever it is written. False when it names none, or the one it is in. */
export function sendToProject(text: string, here: Place): boolean {
  const { notes, rules } = now();
  const project = rules.projects.find((p) => (!here || tagKey(p.tag) !== tagKey(here.tag)) && text.toLocaleLowerCase("sv").split(/\s+/).includes(tagKey(p.tag)));
  if (!project) return false;
  const item = text.split(/\s+/).filter((w) => w.toLocaleLowerCase("sv") !== tagKey(project.tag)).join(" ");
  if (!item) return false;
  const { list } = listAt(notes, rules, project);
  saveList(project, listText({ ...list, items: [{ text: item, done: false }, ...list.items] }));
  offerUndo(t("todo.sent", { project: projectName(project.tag) }), () => {
    const at = listAt(now().notes, now().rules, project);
    const items = at.list.items.filter((i, k) => k !== at.list.items.findIndex((x) => x.text === item) || i.text !== item);
    if (items.length) saveList(project, listText({ ...at.list, items }));
    else if (at.note) void act({ kind: "remove", id: at.note.id });
  });
  return true;
}
