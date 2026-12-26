import { useMemo, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { DIARY, type Note } from "@/shared/api";
import { parseList } from "@/shared/list";
import { everyone, newPerson, suggestions, tagsFor, whoIn } from "@/shared/people";
import { filterNotes, startsWord, tagUse } from "@/shared/search";
import { isPerson, tagKey, tagName, tagsNotIn } from "@/shared/tags";
import { noteDay, noteTime } from "@/shared/happened";
import { daysBetween, localDay } from "@/shared/when";
import { AllTags } from "../components/AllTags";
import { BackIcon, BellIcon, CloseIcon, LinkIcon, MicIcon, PenIcon, SearchIcon } from "../components/icons";
import { Lead, personPath } from "../components/Lead";
import { Thumbs } from "../components/Pictures";
import { NewBar } from "../components/NewBar";
import { NoteText, recordingState } from "../components/NoteText";
import { Page, TagList, textButton } from "../components/Page";
import { Due } from "../components/Reminder";
import { useNow } from "../components/useNow";
import { RenameTag } from "../components/RenameTag";
import { Tabs } from "../components/Tabs";
import { agoLabel, dayLabel, momentLabel } from "../format";
import { t, tn } from "../i18n";
import { useStore } from "../store";
import { cn } from "../ui";

const PAGE = 60;

/** What the row has room for before it is a list to read. */
const QUICK = 8;
/** People found by their town, before the rest are left to the People page. */
const LOCAL = 5;
const quick = "h-12 shrink-0 text-[15px] decoration-2 underline-offset-8 focus-visible:outline-2 focus-visible:outline-ring";
const quickOn = "font-semibold text-foreground underline";

export function Heap() {
  const { notes, people, unsent, loaded } = useStore();
  const [params, setParams] = useSearchParams();
  // Kept here and copied to the address (for going back to it): the address follows in a transition, too late for typing.
  const [{ tag, search, coming }, setView] = useState({ tag: params.get("tagg") ?? "", search: params.get("q") ?? "", coming: params.has("paminnelser") });
  const now = useNow();
  const [all, setAll] = useState(false);
  const [limit, setLimit] = useState(PAGE);
  const [renaming, setRenaming] = useState(false);
  const show = (view: { tag?: string; search?: string; coming?: boolean }) => {
    const next = { tag: "", search: "", coming: false, ...view };
    setLimit(PAGE);
    setView(next);
    setParams({ ...(next.tag && { tagg: next.tag }), ...(next.search && { q: next.search }), ...(next.coming && { paminnelser: "" }) }, { replace: true });
  };
  const topics = useMemo(() => tagUse(notes, Date.now(), (x) => !isPerson(x)), [notes]);
  const row = topics.slice(0, QUICK).map((x) => x.tag);
  // People have a page of their own; one is in the row only while the heap is filtered on them.
  const extra = tag && !row.some((x) => tagKey(x) === tagKey(tag)) ? tag : null;
  const reminders = useMemo(() => notes.filter((n) => n.remindAt !== null).sort((a, b) => a.remindAt! - b.remindAt!), [notes]);
  const found = useMemo(() => {
    if (!search.trim() || tag) return { who: [], what: [], local: [] };
    const who = everyone(notes, people).filter((p) => [p.tag, ...p.also].some((n) => startsWord(n, search))).slice(0, 4);
    return { who, local: whoIn(notes, people, search).filter(({ p }) => !who.some((x) => x.tag === p.tag)), what: topics.filter((x) => startsWord(x.tag, search)).slice(0, 4) };
  }, [notes, people, topics, search, tag]);
  const hits = useMemo(() => {
    if (coming) return reminders;
    // What is about someone's family is about them too.
    const person = people.find((p) => tag && tagKey(p.tag) === tagKey(tag)) ?? (tag && isPerson(tag) ? newPerson(tag, 0) : null);
    return filterNotes(notes, search, tag ? (person ? tagsFor(person) : [tagKey(tag)]) : null);
  }, [notes, people, search, tag, coming, reminders]);
  const lead = useMemo(() => suggestions(notes, people, { now: Date.now() })[0], [notes, people]);
  // Gone once something is said, and it never counts the days that were missed.
  const today = localDay(now);
  const toldToday = useMemo(() => notes.some((n) => noteDay(n) === today && n.tags.some((x) => tagKey(x) === tagKey(DIARY))), [notes, today]);
  const plain = !tag && !search && !coming;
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
        {(topics.length > 0 || reminders.length > 0 || extra) && (
          <div role="group" aria-label={t("heap.tags")} className="-mx-6 flex gap-5 overflow-x-auto border-b border-border px-6 [scrollbar-width:none]">
            {extra && <button type="button" aria-label={t("heap.unfilter", { tag: extra })} onClick={() => show({ search })} className={cn(quick, quickOn, "inline-flex items-center gap-2")}>{extra}<CloseIcon className="size-3.5" /></button>}
            <button type="button" aria-pressed={plain || (!!search && !tag)} onClick={() => show({ search })} className={cn(quick, !tag && !coming ? quickOn : "text-muted-foreground")}>{t("heap.all")}</button>
            {reminders.length > 0 && <button type="button" aria-pressed={coming} onClick={() => show({ coming: true })} className={cn(quick, "inline-flex items-center gap-1.5", coming ? quickOn : "text-muted-foreground")}><BellIcon className="size-4" />{reminders.length}<span className="sr-only">{t("remind.title")}</span></button>}
            {row.map((label) => {
              const on = !!tag && tagKey(tag) === tagKey(label);
              return <button key={label} type="button" aria-pressed={on} onClick={() => show({ tag: on ? "" : label, search })} className={cn(quick, on ? quickOn : "text-muted-foreground")}>{label}</button>;
            })}
            {topics.length > 0 && <button type="button" onClick={() => setAll(true)} className={cn(quick, "text-signature")}>{t("tags.all")}</button>}
          </div>
        )}
      </div>

      {all && <AllTags tags={topics} onClose={() => setAll(false)} onPick={(x) => { setAll(false); show({ tag: x }); }} />}
      {(found.who.length > 0 || found.what.length > 0 || found.local.length > 0) && (
        <ul aria-label={t("heap.found")} className="divide-y divide-border border-b border-foreground">
          {found.who.map((p) => <li key={p.tag}><Link to={personPath(p.tag)} className="flex min-h-13 items-center justify-between gap-4 font-display text-xl focus-visible:outline-2 focus-visible:outline-ring">{tagName(p.tag)}<BackIcon className="size-5 rotate-180 text-muted-foreground" /></Link></li>)}
          {found.local.slice(0, LOCAL).map(({ p, last }) => <li key={p.tag}><Link to={personPath(p.tag)} className="flex min-h-13 items-center justify-between gap-4 py-2 font-display text-xl focus-visible:outline-2 focus-visible:outline-ring"><span className="min-w-0 wrap-break-word">{tagName(p.tag)}<span className="text-muted-foreground">, {p.town}</span></span><span className="shrink-0 font-sans text-sm text-muted-foreground">{last === null ? t("people.never") : agoLabel(daysBetween(localDay(last), localDay(now)))}</span></Link></li>)}
          {found.local.length > LOCAL && <li><Link to={`/folk?q=${encodeURIComponent(search.trim())}`} className={cn(textButton, "min-h-13")}>{t("heap.allLocal", { count: found.local.length })}</Link></li>}
          {found.what.map((x) => <li key={x.tag}><button type="button" onClick={() => show({ tag: x.tag })} className="flex min-h-13 w-full items-center justify-between gap-4 text-left text-base font-medium text-signature focus-visible:outline-2 focus-visible:outline-ring">{x.tag}<span className="text-sm font-normal text-muted-foreground">{tn("person.notes", x.count)}</span></button></li>)}
        </ul>
      )}
      {plain && <Due notes={reminders.filter((n) => n.remindAt! <= now)} />}
      {plain && lead && <Lead s={lead} />}
      {plain && loaded && !toldToday && (
        <div className="flex border-b border-border">
          <Link to={`/lapp/ny?rost=1&tagg=${encodeURIComponent(DIARY)}`} className={cn(textButton, "min-h-13 flex-1 justify-between font-semibold")}>{t("diary.start")}<MicIcon className="size-5" /></Link>
          <Link to={`/lapp/ny?tagg=${encodeURIComponent(DIARY)}`} aria-label={t("diary.write")} title={t("diary.write")} className={cn(textButton, "-mr-3 ml-2 min-h-13 w-11 justify-center")}><PenIcon className="size-5" /></Link>
        </div>
      )}
      {tag && isPerson(tag) && <Link to={personPath(tag)} className={cn(textButton, "min-h-13 justify-between border-b border-border font-semibold")}>{t("heap.person", { name: tagName(tag) })}<BackIcon className="size-5 rotate-180" /></Link>}
      {tag && !isPerson(tag) && <button type="button" className={cn(textButton, "min-h-13 w-full border-b border-border text-muted-foreground")} onClick={() => setRenaming(true)}>{t("rename.open", { tag })}</button>}
      {renaming && tag && <RenameTag tag={tag} onClose={() => setRenaming(false)} onDone={(to) => show({ tag: to ?? "", search })} />}
      {pinned.length > 0 && <ol className="divide-y divide-border border-b border-foreground">{pinned.map((n) => <li key={n.id}><HeapNote note={n} unsent={unsent.has(n.id)} /></li>)}</ol>}
      {coming ? <ol className="divide-y divide-border">{rest.map((n) => <li key={n.id}><HeapNote note={n} unsent={unsent.has(n.id)} /></li>)}</ol> : <Days notes={rest.slice(0, limit)} unsent={unsent} />}
      {rest.length > limit && <button type="button" className={textButton} onClick={() => setLimit(limit + PAGE)}>{t("heap.more")}</button>}
      {!hits.length && notes.length > 0 && !found.who.length && !found.what.length && !found.local.length && (
        <div className="py-8">
          <p className="font-display text-lg leading-7 text-muted-foreground">{t("heap.noMatch")}</p>
          <button type="button" className={textButton} onClick={() => show({})}>{t("heap.clear")}</button>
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

/** Notes under the day they were made or are about, so the day is said once. */
export function Days({ notes, unsent }: { notes: Note[]; unsent: ReadonlySet<string> }) {
  const days: { label: string; notes: Note[] }[] = [];
  for (const n of notes) {
    const label = dayLabel(noteTime(n));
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
      {(tags.length > 0 || note.links.length > 0 || note.remindAt !== null) && (
        <p className="mt-1 flex flex-wrap items-center gap-x-3 text-sm">
          {tags.length > 0 && <span className="whitespace-pre-wrap wrap-break-word"><TagList tags={tags} /></span>}
          {note.remindAt !== null && <span className="inline-flex items-center gap-1 text-muted-foreground"><BellIcon className="size-4" />{momentLabel(note.remindAt, Date.now())}</span>}
          {note.links.length > 0 && <span className="inline-flex items-center gap-1 text-muted-foreground"><LinkIcon className="size-4" />{tn("note.links", note.links.length)}</span>}
        </p>
      )}
    </Link>
  );
}
