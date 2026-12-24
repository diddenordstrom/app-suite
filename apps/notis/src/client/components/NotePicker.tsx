import { useMemo, useState } from "react";
import { filterNotes } from "@/shared/search";
import { t } from "../i18n";
import { useStore } from "../store";
import { PlusIcon } from "./icons";
import { lineOf } from "./NoteText";

/** Finds a note to link to. */
export function NotePicker({ not, onPick }: { not: readonly string[]; onPick: (id: string) => void }) {
  const { notes } = useStore();
  const [search, setSearch] = useState("");
  const hits = useMemo(() => (search.trim() ? filterNotes(notes, search, null).filter((n) => n.text && !not.includes(n.id)).slice(0, 5) : []), [notes, search, not]);
  return (
    <div>
      <input type="search" value={search} onChange={(e) => setSearch(e.target.value)} aria-label={t("links.find")} placeholder={t("links.find")} autoComplete="off"
        className="h-12 w-full border-0 border-b border-border bg-transparent text-base text-foreground outline-none placeholder:text-muted-foreground focus:border-foreground" />
      <ul>{hits.map((n) => <li key={n.id}><PickRow text={lineOf(n)} onClick={() => { onPick(n.id); setSearch(""); }} /></li>)}</ul>
      {search.trim() && !hits.length && <p className="py-3 text-base text-muted-foreground">{t("links.none")}</p>}
    </div>
  );
}
/** Something to add with a tap. */
export const PickRow = ({ text, onClick }: { text: string; onClick: () => void }) => (
  <button type="button" onClick={onClick} className="flex min-h-12 w-full items-center gap-3 text-left font-display text-lg leading-6 text-muted-foreground focus-visible:outline-2 focus-visible:outline-ring"><PlusIcon className="size-4 shrink-0" /><span className="line-clamp-2 py-2">{text}</span></button>
);
