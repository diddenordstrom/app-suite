import type { Note, Project, Rules } from "@/shared/api";
import { type Item, type List, listText, parseList } from "@/shared/list";
import { tagKey, tagName } from "@/shared/tags";
import { projectName, todoIn, withRows } from "@/shared/todo";
import { t } from "./i18n";
import { act, now, offerUndo } from "./store";

/** Where something to do goes: a project, or the loose ones (null). Both are ordinary notes with a list in them. */
export type Place = Project | null;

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
  const { rules } = now();
  const project = rules.projects.find((p) => (!here || tagKey(p.tag) !== tagKey(here.tag)) && text.toLocaleLowerCase("sv").split(/\s+/).includes(tagKey(p.tag)));
  if (!project) return false;
  const item = text.split(/\s+/).filter((w) => w.toLocaleLowerCase("sv") !== tagKey(project.tag)).join(" ");
  if (!item) return false;
  addRows(project, [{ text: item, done: false }]);
  return true;
}

/** Puts rows in a list from somewhere else, says where they went and can take them out again. */
function addRows(place: Place, items: Item[]) {
  saveList(place, withRows(listAt(now().notes, now().rules, place).list, items));
  offerUndo(t("todo.sent", { project: placeName(place) }), () => {
    const { note, list } = listAt(now().notes, now().rules, place);
    const left = [...list.items];
    for (const i of items) { const at = left.findIndex((x) => x.text === i.text); if (at >= 0) left.splice(at, 1); }
    if (left.length) saveList(place, listText({ ...list, items: left }));
    else if (note) void act({ kind: "remove", id: note.id });
  });
}

/** "Att göra: ring Karin", written as a new note, is rows for a list. False when it is a note like any other. */
export function takeTodo(text: string, tags: readonly string[]): boolean {
  const todo = todoIn(text, now().rules, tags, false);
  if (todo) addRows(todo.project, todo.items);
  return !!todo;
}
