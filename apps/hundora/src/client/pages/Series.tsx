import { useEffect, useState, type FormEvent } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { cn } from "@homelab/ui";
import { SERIES_NAME_MAX, type BookBrief, type BookPage, type SeriesPage, type SeriesPart } from "@/shared/api";
import { api, refresh, useAction, useQuery } from "../api";
import { decimal, inWords, list, t, tn } from "../i18n";
import { Back, ErrorLine, Faces, Screen, Waiting } from "../ui/kit";
import { Cover } from "../ui/Cover";
import { hash, titleSize } from "../ui/cover";
import { isWhole } from "../ui/series";
import { placeText } from "./Book";
import { BookSearch } from "./Search";

export function SeriesScreen() {
  const { id = "" } = useParams();
  const { data: s, error } = useQuery<SeriesPage>(`/series/${id}`);
  if (!s) return <Waiting error={error} />;
  const begun = s.parts.some((p) => p.status === "reading");
  const how = s.complete ? t("series.complete") : s.read ? t("series.read", { n: inWords(s.read) }) : begun ? t("series.start") : "";
  const open = s.parts.filter((p) => p.blurb && p.status !== "finished");
  const folded = s.parts.filter((p) => p.blurbFolded && p.status !== "finished");
  return (
    <Screen>
      <section className="tone-orange block-tone flex flex-col gap-4 px-5 pt-[calc(0.625rem+env(safe-area-inset-top))] pb-6.5">
        <Back />
        <h1 lang="sv" className="display" style={{ fontSize: titleSize(s.name, 52) }}>{s.name}</h1>
        <p className="text-[1.0625rem]">{t("series.is", { n: inWords(s.total) })} {how}</p>
        <Row series={s} />
      </section>
      <ol className="px-5 pt-5">{s.parts.map((p) => <Part key={p.book.id} part={p} />)}</ol>
      {(open.length > 0 || folded.length > 0) && <section className="flex flex-col gap-3 px-5 pt-6">
        {open.map((p) => <div key={p.book.id} className="tone-mist block-tone px-4.5 py-4"><b>{t("series.back", { n: decimal(p.num) })}</b><p className="mt-1 whitespace-pre-line">{p.blurb}</p></div>)}
        {folded.length > 0 && <Folded id={s.id} parts={folded} />}
      </section>}
      {s.mayEdit && <section className="flex justify-center px-5 pt-5 pb-7"><Link to={`/serie/${s.id}/ratta`} className="quiet text-center">{t("series.wrong")}</Link></section>}
    </Screen>
  );
}

/** The series as books side by side, filled as far as one has come. */
function Row({ series: s }: { series: SeriesPage }) {
  const per = Math.min(10, Math.max(5, s.parts.length));
  return (
    <div role="img" aria-label={t("series.bars", { n: s.total, read: s.read })} className="flex flex-col gap-3">
      {Array.from({ length: Math.ceil(s.parts.length / per) }, (_, row) => (
        <div key={row} className="grid items-end gap-1.25 border-b-9 border-tone-ink px-1" style={{ gridTemplateColumns: `repeat(${per}, minmax(0, 1fr))` }}>
          {s.parts.slice(row * per, (row + 1) * per).map((p) => {
            const share = p.status === "finished" ? 1 : p.status === "reading" || p.status === "given_up" ? p.pos / (p.book.chapters ?? 100) : 0;
            const number = "absolute inset-0 flex items-center justify-center font-bold";
            const size = isWhole(p.num) ? "text-[1.1875rem]" : "text-[0.8125rem]";
            // In between is a thinner and lower book. The number is drawn twice, so that it reads on both grounds.
            return (
              <span key={p.book.id} className={cn("relative block rounded-t-[3px] border-2 border-b-0 border-dashed border-tone-ink", size)} style={{ height: isWhole(p.num) ? 126 + (hash(p.book.title) % 25) : 92 }}>
                <span className={number}>{decimal(p.num)}</span>
                <span className="absolute -inset-x-0.5 -top-0.5 bottom-0 rounded-t-[3px] bg-tone-ink text-[var(--tone)]" style={{ clipPath: `inset(${100 - share * 100}% 0 0 0)` }}><span className={number}>{decimal(p.num)}</span></span>
              </span>
            );
          })}
        </div>
      ))}
    </div>
  );
}

const SAYS = { reading: "series.reading", finished: "series.finished", want: "series.want", given_up: "series.gaveUp" } as const;
function Part({ part: p }: { part: SeriesPart }) {
  return (
    <li className="border-b-2 border-border">
      <Link to={`/bok/${p.book.id}`} className="grid min-h-14.5 grid-cols-[36px_minmax(0,1fr)_auto] items-center gap-2.5 py-2">
        <b className={cn("tracking-[-0.04em]", isWhole(p.num) ? "text-[1.625rem]" : "text-lg")}>{decimal(p.num)}</b>
        <span>
          <b lang="sv" className="block text-[1.0625rem] leading-[1.15]">{p.book.title}</b>
          {p.status === "reading" ? <span className="text-muted-foreground">{placeText(p.pos, p.book.chapters)}</span> : !isWhole(p.num) && !p.status && <span className="text-[0.9375rem] text-muted-foreground">{t("series.inBetween")}</span>}
          {p.here.length > 0 && <span className="mt-1.5 flex items-center gap-2 text-[0.9375rem] text-muted-foreground"><Faces people={p.here} size={24} />{tn("series.here", p.here.length, { names: list(p.here.map((x) => x.name)) })}</span>}
        </span>
        {p.status && <b className={cn("rounded-full px-3 py-1 text-[0.9375rem]", p.status === "reading" ? "bg-orange text-dark" : "text-muted-foreground")}>{t(SAYS[p.status])}</b>}
      </Link>
    </li>
  );
}

/** The backs that may give something away. Each is fetched when its own button is pressed, and not before. */
function Folded({ id, parts }: { id: number; parts: SeriesPart[] }) {
  const [shown, setShown] = useState<Record<number, string>>({});
  const { run, busy, error } = useAction();
  const unfold = (book: number) => void run(async () => { const { blurb } = await api<{ blurb: string }>("GET", `/series/${id}/blurb/${book}`); setShown((s) => ({ ...s, [book]: blurb })); });
  return (
    <div className="border-2 border-dashed border-muted-foreground px-4.5 py-4">
      <b>{t("series.folded")}</b>
      <p className="mt-0.5">{t("series.foldedText")}</p>
      <ErrorLine>{error}</ErrorLine>
      {parts.map((p) => shown[p.book.id]
        ? <div key={p.book.id} role="status" className="py-2"><b>{t("series.back", { n: decimal(p.num) })}</b><p className="mt-0.5 whitespace-pre-line">{shown[p.book.id]}</p></div>
        : <button key={p.book.id} type="button" className="quiet mr-5" disabled={busy} onClick={() => unfold(p.book.id)}>{t("series.unfold", { n: decimal(p.num) })}</button>)}
    </div>
  );
}

export function EditSeries() {
  const { id = "" } = useParams();
  const navigate = useNavigate();
  const { data: s, error } = useQuery<SeriesPage>(`/series/${id}`);
  if (!s) return <Waiting error={error} />;
  return <Form title={t("series.edit")} name={s.name} parts={s.parts.map((p) => ({ book: p.book, num: decimal(p.num) }))}
    save={async (body) => { await api("PUT", `/series/${id}`, body); if (body.parts.length) navigate(-1); else navigate("/", { replace: true }); await refresh(); }} />;
}

/** Asks the catalogues for the book's series. When they know nothing, it is put together by hand. */
export function FindSeries() {
  const { id = "" } = useParams();
  const navigate = useNavigate();
  const { data, error } = useQuery<BookPage>(`/books/${id}`);
  const [found, setFound] = useState<number | null>();
  const { run, error: failed } = useAction();
  useEffect(() => { void run(async () => { setFound((await api<{ id: number | null }>("POST", "/series/find", { bookId: Number(id) })).id); }).then((ok) => { if (!ok) setFound(null); }); }, [id, run]);
  useEffect(() => { if (found) { void refresh(); navigate(`/serie/${found}`, { replace: true }); } }, [found, navigate]);
  if (!data) return <Waiting error={error} />;
  if (found !== null) return <Screen className="gap-4 px-5 pt-[calc(0.75rem+env(safe-area-inset-top))]"><Back /><p role="status" className="text-lg font-bold">{t("series.looking")}</p></Screen>;
  return <Form title={t("series.new")} text={failed ?? t("series.notFound")} name="" parts={[{ book: data.book, num: "1" }]}
    save={async (body) => { const made = await api<{ id: number }>("POST", "/series", body); navigate(`/serie/${made.id}`, { replace: true }); await refresh(); }} />;
}

interface Line { book: BookBrief; num: string }
const parse = (s: string) => (/^\d{1,3}([.,]\d{1,2})?$/.test(s.trim()) ? Number(s.trim().replace(",", ".")) : null);

function Form({ title, text, name: name0, parts: parts0, save }: { title: string; text?: string; name: string; parts: Line[]; save: (body: { name: string; parts: { bookId: number; num: number }[] }) => Promise<void> }) {
  const [name, setName] = useState(name0);
  const [parts, setParts] = useState(parts0);
  const [adding, setAdding] = useState(false);
  const { run, busy, error } = useAction();
  const nums = parts.map((p) => parse(p.num));
  const wrong = nums.some((n) => n === null) ? "series.bad" : new Set(nums).size < nums.length ? "series.same" : null;
  const add = (id: number) => void run(async () => {
    const { book } = await api<BookPage>("GET", `/books/${id}`);
    setParts((now) => (now.some((p) => p.book.id === id) ? now : [...now, { book, num: String(Math.floor(Math.max(0, ...now.map((p) => parse(p.num) ?? 0))) + 1) }]));
    setAdding(false);
  });
  const submit = (e: FormEvent) => { e.preventDefault(); void run(() => save({ name: name.trim(), parts: parts.map((p, i) => ({ bookId: p.book.id, num: nums[i]! })) })); };
  return (
    <Screen className="gap-5 px-5 pt-[calc(0.75rem+env(safe-area-inset-top))] pb-8">
      <div><Back /><h1 className="display mt-2 text-[2.875rem]">{title}</h1><p className="mt-3">{text ?? t("series.everyone")}</p></div>
      <form id="serie" onSubmit={submit} className="flex flex-col gap-5">
        <label className="flex flex-col gap-1 font-bold">{t("series.name")}<input className="box" value={name} maxLength={SERIES_NAME_MAX} onChange={(e) => setName(e.target.value)} /></label>
        <div>
          <h2 className="subheading">{t("series.parts")}</h2><p className="text-[0.9375rem] text-muted-foreground">{t("series.partsText")}</p>
          <ul className="mt-1">{parts.map((p) => (
            <li key={p.book.id} className="grid grid-cols-[64px_40px_minmax(0,1fr)_44px] items-center gap-3 border-b-2 border-border py-2">
              <input className="box min-h-11 px-1 text-center" inputMode="decimal" aria-label={t("series.number", { title: p.book.title })} value={p.num} onChange={(e) => setParts(parts.map((x) => (x === p ? { ...x, num: e.target.value.slice(0, 6) } : x)))} />
              <Cover book={p.book} className="w-10" /><b className="leading-tight">{p.book.title}</b>
              <button type="button" aria-label={t("series.out", { title: p.book.title })} onClick={() => setParts(parts.filter((x) => x !== p))} className="flex size-11 items-center justify-center"><svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" aria-hidden><path d="M5 5l14 14M19 5 5 19" /></svg></button>
            </li>))}</ul>
        </div>
      </form>
      {adding ? <BookSearch onPick={add} /> : <button type="button" className="pill pill-line" onClick={() => setAdding(true)}>{t("series.add")}</button>}
      <ErrorLine>{wrong ? t(wrong) : error}</ErrorLine>
      <button form="serie" className="pill pill-orange" disabled={busy || !!wrong || !name.trim()}>{t("common.save")}</button>
    </Screen>
  );
}
