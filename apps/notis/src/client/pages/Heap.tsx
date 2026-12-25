import { useMemo, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import type { Note } from "@/shared/api";
import { parseList } from "@/shared/list";
import { newPerson, suggestions, tagsFor } from "@/shared/people";
import { filterNotes } from "@/shared/search";
import { isPerson, tagKey, tagName, tagsNotIn } from "@/shared/tags";
import { BackIcon, LinkIcon, SearchIcon } from "../components/icons";
import { Lead, personPath } from "../components/Lead";
import { Thumbs } from "../components/Pictures";
import { NewBar } from "../components/NewBar";
import { NoteText, recordingState } from "../components/NoteText";
import { Page, TagList, textButton } from "../components/Page";
import { RenameTag } from "../components/RenameTag";
import { Tabs } from "../components/Tabs";
import { dayLabel } from "../format";
import { t, tn } from "../i18n";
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
  const { notes, people, unsent, loaded } = useStore();
  const [params, setParams] = useSearchParams();
  // Kept here and copied to the address (for going back to it): the address follows in a transition, too late for typing.
  const [{ tag, search }, setView] = useState({ tag: params.get("tagg") ?? "", search: params.get("q") ?? "" });
  const [limit, setLimit] = useState(PAGE);
  const [renaming, setRenaming] = useState(false);
  const show = (view: { tag: string; search: string }) => {
    setLimit(PAGE);
    setView(view);
    setParams({ ...(view.tag && { tagg: view.tag }), ...(view.search && { q: view.search }) }, { replace: true });
  };
  const tags = useMemo(() => tagsByUse(notes), [notes]);
  const hits = useMemo(() => {
    // What is about someone's family is about them too.
    const person = people.find((p) => tag && tagKey(p.tag) === tagKey(tag)) ?? (tag && isPerson(tag) ? newPerson(tag, 0) : null);
    return filterNotes(notes, search, tag ? (person ? tagsFor(person) : [tagKey(tag)]) : null);
  }, [notes, people, search, tag]);
  const lead = useMemo(() => suggestions(notes, people, { now: Date.now() })[0], [notes, people]);
  const plain = !tag && !search;
  // Looking at a tag, its lists come first: they are what one comes back to.
  const pinned = tag && !search ? hits.filter((n) => parseList(n.text)) : [];
  const rest = pinned.length ? hits.filter((n) => !pinned.includes(n)) : hits;

  return (
    <Page className="pb-32">
      <Tabs />
      <h1 className="sr-only">{t("heap.title")}</h1>
      <div className="sticky top-0 z-10 -mx-6 bg-background px-6 pt-[env(safe-area-inset-top)]">
        <label className="flex h-14 items-center gap-2.5 border-b border-foreground text-muted-foreground focus-within:border-signature">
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

      {plain && lead && <Lead s={lead} />}
      {tag && isPerson(tag) && <Link to={personPath(tag)} className={cn(textButton, "min-h-13 justify-between border-b border-border font-semibold")}>{t("heap.person", { name: tagName(tag) })}<BackIcon className="size-5 rotate-180" /></Link>}
      {tag && !isPerson(tag) && <button type="button" className={cn(textButton, "min-h-13 w-full border-b border-border text-muted-foreground")} onClick={() => setRenaming(true)}>{t("rename.open", { tag })}</button>}
      {renaming && tag && <RenameTag tag={tag} onClose={() => setRenaming(false)} onDone={(to) => show({ tag: to ?? "", search })} />}
      {pinned.length > 0 && <ol className="divide-y divide-border border-b border-foreground">{pinned.map((n) => <li key={n.id}><HeapNote note={n} unsent={unsent.has(n.id)} /></li>)}</ol>}
      <Days notes={rest.slice(0, limit)} unsent={unsent} />
      {rest.length > limit && <button type="button" className={textButton} onClick={() => setLimit(limit + PAGE)}>{t("heap.more")}</button>}
      {!hits.length && notes.length > 0 && (
        <div className="py-8">
          <p className="font-display text-lg leading-7 text-muted-foreground">{t("heap.noMatch")}</p>
          <button type="button" className={textButton} onClick={() => show({ tag: "", search: "" })}>{t("heap.clear")}</button>
        </div>
      )}
      {!notes.length && loaded && (
        <div className="py-12">
          <h2 className="font-display text-3xl font-medium tracking-tight">{t("heap.empty")}</h2>
          <p className="mt-3 font-display text-xl leading-8 text-muted-foreground text-pretty">{t("heap.emptyText")}</p>
          <Link to="/folk" className={cn(textButton, "mt-2")}>{t("heap.emptyPeople")}</Link>
        </div>
      )}
      <NewBar tag={tag || undefined} />
    </Page>
  );
}

/** Notes under the day they were made, so the day is said once. */
export function Days({ notes, unsent }: { notes: Note[]; unsent: ReadonlySet<string> }) {
  const days: { label: string; notes: Note[] }[] = [];
  for (const n of notes) {
    const label = dayLabel(n.createdAt);
    if (days.at(-1)?.label === label) days.at(-1)!.notes.push(n);
    else days.push({ label, notes: [n] });
  }
  return days.map((d) => (
    <section key={d.label}>
      <h2 className="pt-5 text-sm font-semibold text-muted-foreground">{d.label}</h2>
      <ol className="divide-y divide-border border-b border-border">{d.notes.map((n) => <li key={n.id}><HeapNote note={n} unsent={unsent.has(n.id)} /></li>)}</ol>
    </section>
  ));
}

function HeapNote({ note, unsent }: { note: Note; unsent: boolean }) {
  const state = recordingState(note, unsent);
  const tags = tagsNotIn(note.text, note.tags);
  return (
    <Link to={`/lapp/${note.id}`} className="block py-3.5 focus-visible:outline-2 focus-visible:outline-ring">
      {note.text && <NoteText note={note} />}
      {note.pictures.length > 0 && <Thumbs note={note} className={note.text ? "mt-2" : ""} />}
      {state && <p className={cn("font-display text-muted-foreground italic", note.text ? "text-base" : "text-xl leading-7")}>{state}</p>}
      {(tags.length > 0 || note.links.length > 0) && (
        <p className="mt-1 flex flex-wrap items-center gap-x-3 text-sm">
          <span className="whitespace-pre-wrap wrap-break-word"><TagList tags={tags} /></span>
          {note.links.length > 0 && <span className="inline-flex items-center gap-1 text-muted-foreground"><LinkIcon className="size-4" />{tn("note.links", note.links.length)}</span>}
        </p>
      )}
    </Link>
  );
}
