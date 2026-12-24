import { useMemo, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import type { Note } from "@/shared/api";
import { tagKey } from "@/shared/tags";
import { GearIcon, MicIcon, PenIcon, SearchIcon } from "../components/icons";
import { IconLink, Page, TagList, textButton, Title } from "../components/Page";
import { dayLabel } from "../format";
import { t } from "../i18n";
import { filterNotes } from "../ops";
import { useStore } from "../store";
import { cn } from "../ui";

const PAGE = 60;

/** The tags in use, the most used first. */
function tagsByUse(notes: readonly Note[]): string[] {
  const count = new Map<string, { label: string; n: number }>();
  for (const label of notes.flatMap((n) => n.tags)) {
    const c = count.get(tagKey(label));
    if (c) c.n++;
    else count.set(tagKey(label), { label, n: 1 });
  }
  return [...count.values()].sort((a, b) => b.n - a.n).map((c) => c.label);
}

export function Heap() {
  const { notes, unsent, loaded } = useStore();
  const [params, setParams] = useSearchParams();
  // Kept here and copied to the address (for going back to it): the address follows in a transition, too late for typing.
  const [{ tag, search }, setView] = useState({ tag: params.get("tagg") ?? "", search: params.get("q") ?? "" });
  const [limit, setLimit] = useState(PAGE);
  const show = (view: { tag: string; search: string }) => {
    setLimit(PAGE);
    setView(view);
    setParams({ ...(view.tag && { tagg: view.tag }), ...(view.search && { q: view.search }) }, { replace: true });
  };
  const tags = useMemo(() => tagsByUse(notes), [notes]);
  const hits = useMemo(() => filterNotes(notes, search, tag ? tagKey(tag) : null, tagKey), [notes, search, tag]);
  // A new note made while looking at a tag gets that tag.
  const onto = tag ? `?tagg=${encodeURIComponent(tag)}` : "";

  return (
    <Page className="pb-32">
      <div className="mt-2 flex items-center justify-between">
        <Title className="text-5xl">{t("heap.title")}</Title>
        <IconLink to="/installningar" label={t("nav.settings")}><GearIcon /></IconLink>
      </div>

      <div className="sticky top-0 z-10 -mx-6 mt-2 bg-background px-6 pt-[env(safe-area-inset-top)]">
        <label className="flex h-13 items-center gap-2.5 border-b border-foreground text-muted-foreground focus-within:border-signature">
          <SearchIcon />
          <span className="sr-only">{t("heap.search")}</span>
          <input type="search" value={search} onChange={(e) => show({ tag, search: e.target.value })} placeholder={t("heap.search")}
            className="h-full min-w-0 flex-1 border-0 bg-transparent font-display text-lg text-foreground outline-none placeholder:text-muted-foreground" />
        </label>
        {tags.length > 0 && (
          <div role="group" aria-label={t("heap.tags")} className="-mx-6 flex gap-5 overflow-x-auto border-b border-border px-6 [scrollbar-width:none]">
            {["", ...tags].map((label) => {
              const on = label ? !!tag && tagKey(tag) === tagKey(label) : !tag;
              return (
                <button key={label || "all"} type="button" aria-pressed={on} onClick={() => show({ tag: label, search })}
                  className={cn("h-12 shrink-0 text-[15px] decoration-2 underline-offset-8 focus-visible:outline-2 focus-visible:outline-ring", on ? "font-semibold text-foreground underline" : "text-muted-foreground")}>
                  {label || t("heap.all")}
                </button>
              );
            })}
          </div>
        )}
      </div>

      {hits.length > 0 && (
        <ol className="divide-y divide-border">
          {hits.slice(0, limit).map((n) => <li key={n.id}><HeapNote note={n} unsent={unsent.has(n.id)} /></li>)}
        </ol>
      )}
      {hits.length > limit && <button type="button" className={textButton} onClick={() => setLimit(limit + PAGE)}>{t("heap.more")}</button>}
      {!hits.length && notes.length > 0 && (
        <div className="py-8">
          <p className="font-display text-lg leading-7 text-muted-foreground">{t("heap.noMatch")}</p>
          <button type="button" className={textButton} onClick={() => show({ tag: "", search: "" })}>{t("heap.clear")}</button>
        </div>
      )}
      {!notes.length && loaded && (
        <div className="py-12">
          <h2 className="font-display text-2xl">{t("heap.empty")}</h2>
          <p className="mt-2 font-display text-lg leading-7 text-muted-foreground text-pretty">{t("heap.emptyText")}</p>
        </div>
      )}

      <nav className="fixed inset-x-0 bottom-0 z-20 bg-background">
        <div className="mx-auto max-w-xl px-6">
          <div className="flex justify-center gap-5 border-t border-foreground pt-3 pb-[calc(1rem+env(safe-area-inset-bottom))]">
            <Link to={`/skriv${onto}`} aria-label={t("new.write")} className="inline-flex size-15 items-center justify-center rounded-full border-[1.5px] border-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring motion-safe:active:scale-95"><PenIcon className="size-7" /></Link>
            <Link to={`/prata${onto}`} aria-label={t("new.talk")} className="inline-flex size-15 items-center justify-center rounded-full bg-primary text-primary-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring motion-safe:active:scale-95"><MicIcon className="size-7" /></Link>
          </div>
        </div>
      </nav>
    </Page>
  );
}

function HeapNote({ note, unsent }: { note: Note; unsent: boolean }) {
  const state = note.status === "failed" ? t("note.failed") : note.status === "waiting" ? t(unsent ? "note.queued" : "note.waiting") : null;
  return (
    <Link to={`/lapp/${note.id}`} className="block py-4 focus-visible:outline-2 focus-visible:outline-ring">
      <p className={cn("line-clamp-6 font-display text-xl leading-7 whitespace-pre-line wrap-break-word", state && "text-muted-foreground italic")}>{state ?? note.text}</p>
      <p className="mt-1.5 flex gap-3 text-sm">
        <span className="min-w-0 flex-1 wrap-break-word whitespace-pre-wrap"><TagList tags={note.tags} /></span>
        <time dateTime={new Date(note.createdAt).toISOString()} className="shrink-0 text-muted-foreground">{dayLabel(note.createdAt)}</time>
      </p>
    </Link>
  );
}
