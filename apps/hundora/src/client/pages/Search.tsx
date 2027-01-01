import { useEffect, useRef, useState, type FormEvent, type ReactNode } from "react";
import { useNavigate } from "react-router-dom";
import type { BookBrief, Found, LoanCard, SearchResult } from "@/shared/api";
import { isbnLike } from "@/shared/bookkey";
import { api, useAction, useQuery } from "../api";
import { t } from "../i18n";
import { ErrorLine, Screen } from "../ui/kit";
import { Cover, FoundCover } from "../ui/Cover";
import { HotBooks } from "../ui/hot";
import { LoanOffer } from "../ui/loans";

/** The question survives going to a book and back. */
const memory = { q: "", result: null as SearchResult | null };

export function SearchPage() {
  const navigate = useNavigate();
  return (
    <Screen className="gap-5 px-5 pt-[calc(1.25rem+env(safe-area-inset-top))] pb-8">
      <h1 className="display text-[3.125rem]">{t("search.title")}</h1>
      <BookSearch loans idle={<HotBooks />} onPick={(id) => navigate(`/bok/${id}`)} />
    </Screen>
  );
}

/** What is on the screen stays where it is, or a tap lands on another book: what the catalogues add goes below. */
function added(here: SearchResult | null, all: SearchResult): SearchResult {
  if (!here) return all;
  const books = [...here.books, ...all.books.filter((b) => !here.books.some((h) => h.id === b.id))];
  const same = (a: Found, b: Found) => a.title === b.title && a.author === b.author;
  return { ...all, books, found: [...here.found, ...all.found.filter((f) => !here.found.some((h) => same(h, f)))] };
}
/** Long enough to find it among what is here already, and then nobody else is asked. */
const PAUSE = 1000;

/** A book that somebody has on paper: the card is asked for by itself, so that it is right also when one comes back. */
function OnPaper({ id }: { id: number }) {
  const { data } = useQuery<LoanCard>(`/loans/${id}`);
  return data ? <article className="tone-apricot block-tone p-4.5"><LoanOffer card={data} /></article> : null;
}

/** Finds a book, adds it if it is new, and hands over its number. `loans`: says first who has it on paper. `idle`: shown until something is asked for. */
export function BookSearch({ onPick, loans = false, idle }: { onPick: (id: number) => void; loans?: boolean; idle?: ReactNode }) {
  const [q, setQ] = useState(memory.q);
  const [result, setResult] = useState(memory.result);
  const [waiting, setWaiting] = useState(false);
  const [byHand, setByHand] = useState(false);
  const [failed, setFailed] = useState<string | null>(null);
  const { run, busy, error } = useAction();
  const asked = q.trim();
  /** Calls off the question to the catalogues, once a book is chosen. */
  const callOff = useRef(() => {});

  useEffect(() => {
    if (asked === memory.q && memory.result) return;
    if (asked.length < 2) { setResult(null); setWaiting(false); return; }
    let live = true;
    setWaiting(true);
    const url = `/books/search?q=${encodeURIComponent(asked)}`;
    let here: SearchResult | null = null;
    let done = false;
    const first = setTimeout(() => {
      // Without an answer from here there is still the other one.
      api<SearchResult>("GET", `${url}&here=1`).then((r) => { if (live && !done) { here = r; setResult(r); setFailed(null); } }, () => {});
    }, 120);
    const then = setTimeout(() => {
      api<SearchResult>("GET", url).then(
        (r) => { done = true; if (live) { memory.q = asked; memory.result = added(here, r); setResult(memory.result); setFailed(null); setWaiting(false); } },
        (e: Error) => { done = true; if (live) { setFailed(e.message); setWaiting(false); } },
      );
    }, PAUSE);
    callOff.current = () => { clearTimeout(then); setWaiting(false); };
    return () => { live = false; clearTimeout(first); clearTimeout(then); };
  }, [asked]);

  const add = (book: Found | { title: string; author: string }) => void run(async () => {
    callOff.current();
    const { id } = await api<{ id: number }>("POST", "/books", book);
    onPick(id);
  });
  const empty = result && !result.books.length && !result.found.length;

  const paper = (loans && result?.loans) || [];
  const rest = result?.books.filter((b) => !paper.some((l) => l.bookId === b.id)) ?? [];
  const nowhere = loans && result?.lends ? t("loan.nowhere") : undefined;

  return (
    <>
      <div className="tone-mist block-tone px-4 py-3">
        <label htmlFor="q" className="text-[0.9375rem] font-bold">{t("search.field")}</label>
        <input id="q" type="search" className="field min-h-10 [--field:1.5rem]" value={q} onChange={(e) => setQ(e.target.value)} enterKeyHint="search" autoComplete="off" autoCorrect="off" />
      </div>
      <div aria-live="polite" className="flex flex-col gap-6">
        {!asked && <p className="text-muted-foreground">{t("search.hint")}</p>}
        <ErrorLine>{failed ?? error}</ErrorLine>
        {result && <>
          {!waiting && empty && <p>{t(isbnLike(asked) ? "search.noIsbn" : "search.none")}</p>}
          {paper.map((l) => <OnPaper key={l.copyId} id={l.copyId} />)}
          {rest.length > 0 && <Hits title={t("search.here")}>{rest.map((b) => <li key={b.id}><button type="button" onClick={() => onPick(b.id)} className={ROW}><Cover book={b} className="w-14" /><Words {...b} note={nowhere} /></button></li>)}</Hits>}
          {result.found.length > 0 && <Hits title={t("search.found")}>{result.found.map((f) => (
            <li key={`${f.title}|${f.author}`}><button type="button" disabled={busy} onClick={() => add(f)} className={ROW}><FoundCover found={f} className="w-14" /><Words {...f} note={f.translated ? t("search.swedish") : nowhere} /></button></li>))}</Hits>}
          {!waiting && result.partial && <p className="text-muted-foreground">{t("search.partial")}</p>}
        </>}
        {waiting && <p>{t("search.wait")}</p>}
      </div>
      {!asked && idle}
      {byHand ? <ByHand title={isbnLike(asked) ? "" : asked} busy={busy} onAdd={add} /> : <button type="button" className="quiet self-center" onClick={() => setByHand(true)}>{t("search.byHand")}</button>}
    </>
  );
}

export const ROW = "grid w-full grid-cols-[56px_minmax(0,1fr)] items-center gap-4 border-b-2 border-border py-3 text-left disabled:opacity-60";
export const Hits = ({ title, children }: { title: string; children: ReactNode }) => <section><h2 className="subheading">{title}</h2><ul>{children}</ul></section>;
export const Words = ({ title, author, year, note }: Pick<BookBrief, "title" | "author" | "year"> & { note?: string }) => (
  <span><b className="block text-lg leading-tight tracking-[-0.02em]">{title}</b><span className="text-muted-foreground">{author}{year ? `, ${year}` : ""}</span>{note && <span className="mt-0.5 block text-[0.9375rem]">{note}</span>}</span>
);

function ByHand({ title: asked, busy, onAdd }: { title: string; busy: boolean; onAdd: (b: { title: string; author: string }) => void }) {
  const [title, setTitle] = useState(asked);
  const [author, setAuthor] = useState("");
  const submit = (e: FormEvent) => { e.preventDefault(); onAdd({ title: title.trim(), author: author.trim() }); };
  return (
    <form onSubmit={submit} className="flex flex-col gap-3">
      <h2 className="subheading">{t("search.byHand")}</h2>
      <label className="flex flex-col gap-1 font-bold">{t("search.bookTitle")}<input className="box" value={title} maxLength={200} onChange={(e) => setTitle(e.target.value)} /></label>
      <label className="flex flex-col gap-1 font-bold">{t("search.author")}<input className="box" value={author} maxLength={120} onChange={(e) => setAuthor(e.target.value)} /></label>
      <button className="pill tone-page" disabled={busy || !title.trim() || !author.trim()}>{t("search.add")}</button>
    </form>
  );
}
