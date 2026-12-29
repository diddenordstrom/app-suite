import { useEffect, useState, type FormEvent, type ReactNode } from "react";
import { useNavigate } from "react-router-dom";
import type { BookBrief, Found, LoanCard, SearchResult } from "@/shared/api";
import { isbnLike } from "@/shared/bookkey";
import { api, useAction, useQuery } from "../api";
import { t } from "../i18n";
import { ErrorLine, Screen } from "../ui/kit";
import { Cover, DrawnCover } from "../ui/Cover";
import { LoanOffer } from "../ui/loans";

/** The question survives going to a book and back. */
const memory = { q: "", result: null as SearchResult | null };

export function SearchPage() {
  const navigate = useNavigate();
  return (
    <Screen className="gap-5 px-5 pt-[calc(1.25rem+env(safe-area-inset-top))] pb-8">
      <h1 className="display text-[3.125rem]">{t("search.title")}</h1>
      <BookSearch loans onPick={(id) => navigate(`/bok/${id}`)} />
    </Screen>
  );
}

/** A book that somebody has on paper: the card is asked for by itself, so that it is right also when one comes back. */
function OnPaper({ id }: { id: number }) {
  const { data } = useQuery<LoanCard>(`/loans/${id}`);
  return data ? <article className="tone-apricot block-tone p-4.5"><LoanOffer card={data} /></article> : null;
}

/** Finds a book, adds it if it is new, and hands over its number. `loans`: says first who has it on paper. */
export function BookSearch({ onPick, loans = false }: { onPick: (id: number) => void; loans?: boolean }) {
  const [q, setQ] = useState(memory.q);
  const [result, setResult] = useState(memory.result);
  const [waiting, setWaiting] = useState(false);
  const [byHand, setByHand] = useState(false);
  const [failed, setFailed] = useState<string | null>(null);
  const { run, busy, error } = useAction();
  const asked = q.trim();

  useEffect(() => {
    if (asked === memory.q && memory.result) return;
    if (asked.length < 2) { setResult(null); setWaiting(false); return; }
    let live = true;
    setWaiting(true);
    const timer = setTimeout(() => {
      api<SearchResult>("GET", `/books/search?q=${encodeURIComponent(asked)}`).then(
        (r) => { if (live) { memory.q = asked; memory.result = r; setResult(r); setFailed(null); setWaiting(false); } },
        (e: Error) => { if (live) { setFailed(e.message); setWaiting(false); } },
      );
    }, 450);
    return () => { live = false; clearTimeout(timer); };
  }, [asked]);

  const add = (book: Found | { title: string; author: string }) => void run(async () => {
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
        {waiting && <p>{t("search.wait")}</p>}
        <ErrorLine>{failed ?? error}</ErrorLine>
        {!waiting && result && <>
          {empty && <p>{t(isbnLike(asked) ? "search.noIsbn" : "search.none")}</p>}
          {paper.map((l) => <OnPaper key={l.copyId} id={l.copyId} />)}
          {rest.length > 0 && <Hits title={t("search.here")}>{rest.map((b) => <li key={b.id}><button type="button" onClick={() => onPick(b.id)} className={ROW}><Cover book={b} className="w-14" /><Words {...b} note={nowhere} /></button></li>)}</Hits>}
          {result.found.length > 0 && <Hits title={t("search.found")}>{result.found.map((f) => (
            <li key={`${f.title}|${f.author}`}><button type="button" disabled={busy} onClick={() => add(f)} className={ROW}><FoundCover found={f} /><Words {...f} note={nowhere} /></button></li>))}</Hits>}
          {result.partial && <p className="text-muted-foreground">{t("search.partial")}</p>}
        </>}
      </div>
      {byHand ? <ByHand title={isbnLike(asked) ? "" : asked} busy={busy} onAdd={add} /> : <button type="button" className="quiet self-center" onClick={() => setByHand(true)}>{t("search.byHand")}</button>}
    </>
  );
}

export const ROW = "grid w-full grid-cols-[56px_minmax(0,1fr)] items-center gap-4 border-b-2 border-border py-3 text-left disabled:opacity-60";
export const Hits = ({ title, children }: { title: string; children: ReactNode }) => <section><h2 className="subheading">{title}</h2><ul>{children}</ul></section>;
export const Words = ({ title, author, year, note }: Pick<BookBrief, "title" | "author" | "year"> & { note?: string }) => (
  <span><b className="block text-lg leading-tight tracking-[-0.02em]">{title}</b><span className="text-muted-foreground">{author}{year ? `, ${year}` : ""}</span>{note && <span className="mt-0.5 block text-[0.9375rem]">{note}</span>}</span>
);

function FoundCover({ found }: { found: Found }) {
  const [broken, setBroken] = useState(false);
  const box = "block aspect-[2/3] w-14 rounded-[2px_5px_5px_2px]";
  if (!found.coverId || broken) return <DrawnCover title={found.title} className={box} />;
  return <img src={`/api/books/found-cover/${found.coverId}`} alt={t("book.cover", { title: found.title })} loading="lazy" onError={() => setBroken(true)} className={`${box} bg-empty object-cover`} />;
}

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
