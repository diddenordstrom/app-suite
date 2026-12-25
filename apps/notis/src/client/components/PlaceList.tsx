import type { Place } from "@/shared/todo";
import { emptied, listAt, saveList, sendToProject, ticked } from "../lists";
import { t } from "../i18n";
import { useStore } from "../store";
import { ListEditor } from "./ListEditor";

/** What there is to do or to tell: the list of one place. */
export function PlaceList({ place }: { place: Place }) {
  const { notes, rules } = useStore();
  const { note, list } = listAt(notes, rules, place);
  return (
    <ListEditor list={list} adding={t(place === "talk" ? "tell.add" : place ? "list.new" : "todo.add")} save={(text) => saveList(place, text)} send={(text) => sendToProject(text, place)}
      onTick={(item) => { if (note) ticked(note.id, item); }} onEmpty={() => emptied(note)} />
  );
}
