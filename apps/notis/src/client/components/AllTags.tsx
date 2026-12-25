import { useState } from "react";
import { startsWord, type TagUse } from "@/shared/search";
import { t, tn } from "../i18n";
import { Dialog } from "../ui";
import { PenIcon } from "./icons";
import { RenameTag } from "./RenameTag";

/** Every subject, to look through, choose, change or remove. The row on the heap only has room for those in use. */
export function AllTags({ tags, onPick, onClose }: { tags: TagUse[]; onPick: (tag: string) => void; onClose: () => void }) {
  const [search, setSearch] = useState("");
  const [changing, setChanging] = useState<string | null>(null);
  if (changing) return <RenameTag tag={changing} onClose={() => setChanging(null)} onDone={() => {}} />;
  const hits = tags.filter((x) => startsWord(x.tag, search)).sort((a, b) => a.tag.localeCompare(b.tag, "sv"));
  return (
    <Dialog open onClose={onClose} className="rounded-none sm:rounded-none" title={<span className="font-display text-2xl font-medium tracking-tight">{t("tags.all")}</span>}>
      <input type="search" value={search} onChange={(e) => setSearch(e.target.value)} aria-label={t("tags.search")} placeholder={t("tags.search")} autoCapitalize="none" autoComplete="off" className="h-12 w-full border-0 border-b border-foreground bg-transparent text-base text-foreground outline-none placeholder:text-muted-foreground" />
      <ul className="min-h-60 divide-y divide-border">
        {hits.map((x) => (
          <li key={x.tag} className="flex items-center">
            <button type="button" onClick={() => onPick(x.tag)} className="flex min-h-12 flex-1 items-center justify-between gap-4 text-left text-base focus-visible:outline-2 focus-visible:outline-ring"><span className="wrap-break-word">{x.tag}</span><span className="shrink-0 text-sm text-muted-foreground">{tn("person.notes", x.count)}</span></button>
            <button type="button" aria-label={t("rename.open", { tag: x.tag })} onClick={() => setChanging(x.tag)} className="-mr-3 inline-flex size-12 shrink-0 items-center justify-center text-muted-foreground focus-visible:outline-2 focus-visible:outline-ring"><PenIcon className="size-4" /></button>
          </li>
        ))}
        {!hits.length && <li className="py-4 text-base text-muted-foreground">{t("tags.none")}</li>}
      </ul>
    </Dialog>
  );
}
