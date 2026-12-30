import { useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { LINE_MAX, type BookPage, type Ending, type MyReading, type ShelfBook } from "@/shared/api";
import { api, refresh, useAction, useQuery } from "../api";
import { decimal, month as monthName, t, tn, todayIso, upper } from "../i18n";
import { CloseIcon, ErrorLine, Moment, Screen, Waiting } from "../ui/kit";
import { BigSpine, BooksBeside, InTheYear, LineField, openedText, PullBookmarks, ratingWord, Spoils } from "../ui/closing";
import { Cover } from "../ui/Cover";
import { titleSize } from "../ui/cover";
import { useMe } from "../me";
import { placeText } from "./Book";
import { afterwards } from "./Keep";
import { NextPart } from "../ui/series";
import { Shelf } from "../ui/shelf";
import { MakeStamp, sameStamps, StampChips, StampPills, useStamps } from "../ui/stamps";
import { tooLong, WriteMore } from "../ui/longer";

/** The orange button: which book is it about? */
export function LogPage() {
  const { data, error } = useQuery<ShelfBook[]>("/shelf");
  if (!data) return <Waiting error={error} />;
  const now = data.filter((b) => b.status === "reading");
  return (
    <Screen className="gap-6 px-5 pt-[calc(1.25rem+env(safe-area-inset-top))] pb-8">
      <h1 className="display text-[3.125rem]">{t("log.title")}</h1>
      {now.length > 0 && <h2 className="subheading">{t("log.now")}</h2>}
      {now.map(({ book, pos, onPage }) => (
        <article key={book.id} className="grid grid-cols-[92px_minmax(0,1fr)] items-end gap-4">
          <Link to={`/bok/${book.id}`}><Cover book={book} className="w-[92px]" /></Link>
          <div className="flex flex-col gap-2">
            <h3 className="text-xl leading-tight font-bold tracking-[-0.03em]">{book.title}</h3>
            <p className="text-[0.9375rem] text-muted-foreground">{placeText(pos, book.chapters, onPage)}</p>
            <Link to={`/bok/${book.id}`} className="pill tone-page min-h-12 text-base">{t("log.onward")}</Link>
            <Link to={`/bok/${book.id}/klar`} className="pill pill-line min-h-12 text-base">{t("log.finished")}</Link>
          </div>
        </article>
      ))}
      <Link to="/sok" className={now.length ? "pill pill-line" : "pill tone-page"}>{t("log.other")}</Link>
      <Link to="/tid" className="quiet self-center">{t("today.write")}</Link>
    </Screen>
  );
}

const daysBetween = (from: string, to: string) => Math.round((Date.parse(to) - Date.parse(from)) / 86_400_000) + 1;
export const tookText = (from: string | null, to: string, chapters: number | null) =>
  [from && from <= to ? tn("log.took", daysBetween(from, to)) : null, chapters ? t("log.chapters", { n: chapters }) : null].filter((x) => x !== null);

/** The shortcut from the ritual, and where one changes what one thought: everything on one page, bookmarks, a line, done. */
export function QuickLog() {
  const { id = "" } = useParams();
  const { data, error } = useQuery<BookPage>(`/books/${id}`);
  // A book that is new on the shelf is put there by hand. One whose line was changed stands there already.
  const [saved, setSaved] = useState<"new" | "changed" | null>(null);
  if (!data) return <Waiting error={error} />;
  if (saved === "new") return <PutIn page={data} />;
  return saved ? <Saved page={data} onChange={() => setSaved(null)} /> : <Form page={data} onSaved={setSaved} />;
}

function PutIn({ page }: { page: BookPage }) {
  const { data: ending, error } = useQuery<Ending>(`/books/${page.book.id}/ending`);
  const navigate = useNavigate();
  const me = useMe().data!;
  const leave = (to: string) => { const next = afterwards(me, to); navigate(next.to, { replace: true, state: next.state }); };
  if (!ending) return <Waiting error={error} />;
  return <Moment tone="tone-green"><Shelf page={page} rating={page.mine?.rating ?? 0} ending={ending} onLeave={leave} title={(text) => <h1 className="display pt-8 text-[2.875rem]">{text}</h1>} more={<button type="button" className="quiet" onClick={() => leave("/sok")}>{t("log.next")}</button>} /></Moment>;
}

type When = { how: "today" | "day" | "about" | "unknown"; day: string; year: number; month: number };
const KEPT = "hundora.when";
/** Whoever fills in last year's books says so once, and not for each of them. */
function whenFirst(closed: MyReading | null, reading: boolean): When {
  const today = todayIso();
  const start: When = { how: "today", day: today, year: Number(today.slice(0, 4)), month: 0 };
  if (closed) return !closed.endedOn ? { ...start, how: "unknown" } : closed.endedAbout ? { ...start, how: "about", year: Number(closed.endedOn.slice(0, 4)), month: closed.endedAbout === "year" ? 0 : Number(closed.endedOn.slice(5, 7)) } : { ...start, how: closed.endedOn === today ? "today" : "day", day: closed.endedOn };
  if (reading) return start;
  try { return { ...start, ...(JSON.parse(sessionStorage.getItem(KEPT) ?? "{}") as Partial<When>) }; } catch { return start; }
}
const endedOf = (w: When) => w.how === "unknown" ? { endedOn: null } : w.how === "about" ? { endedOn: `${w.year}-${String(w.month || 1).padStart(2, "0")}-01`, endedAbout: w.month ? "month" : "year" } : { endedOn: w.how === "today" ? todayIso() : w.day };

function WhenRead({ when: w, onChange }: { when: When; onChange: (w: When) => void }) {
  const today = todayIso();
  const [year, month] = [Number(today.slice(0, 4)), Number(today.slice(5, 7))];
  const months = Array.from({ length: w.year === year ? month : 12 }, (_, i) => i + 1);
  return (
    <div role="group" aria-label={t("log.when")} className="flex flex-col gap-2.5">
      <b className="text-lg">{t("log.when")}</b>
      <div className="flex flex-wrap gap-2">{([["today", "log.isToday"], ["day", "log.isDay"], ["about", "log.isAbout"], ["unknown", "log.isUnknown"]] as const).map(([how, label]) => <button key={how} type="button" className="chip" aria-pressed={w.how === how} onClick={() => onChange({ ...w, how })}>{t(label)}</button>)}</div>
      {w.how === "day" && <input type="date" className="box" aria-label={t("log.date")} max={today} value={w.day} onChange={(e) => { if (e.target.value) onChange({ ...w, day: e.target.value }); }} />}
      {w.how === "about" && <div className="grid grid-cols-2 gap-2">
        <select className="box" aria-label={t("log.month")} value={w.month} onChange={(e) => onChange({ ...w, month: Number(e.target.value) })}><option value={0}>{t("log.anyMonth")}</option>{months.map((m) => <option key={m} value={m}>{upper(monthName(`${year}-${String(m).padStart(2, "0")}`))}</option>)}</select>
        <select className="box" aria-label={t("log.year")} value={w.year} onChange={(e) => { const y = Number(e.target.value); onChange({ ...w, year: y, month: y === year && w.month > month ? 0 : w.month }); }}>{Array.from({ length: Math.max(80, year - w.year + 1) }, (_, i) => <option key={i} value={year - i}>{year - i}</option>)}</select>
      </div>}
    </div>
  );
}

function Form({ page: { book, mine }, onSaved }: { page: BookPage; onSaved: (what: "new" | "changed") => void }) {
  const closed: MyReading | null = mine?.status === "finished" ? mine : null;
  // Read again: what one thought last time is there to be changed.
  const said = closed ?? (mine?.again ? mine : null);
  const [rating, setRating] = useState(said?.rating ?? 0);
  const [line, setLine] = useState(said?.line ?? "");
  const [spoils, setSpoils] = useState(said?.lineSpoils ?? false);
  // Whatever the book has already is here to be seen, so that saving never takes it away.
  const stamps = useStamps(mine?.stamps ?? []);
  const [stamping, setStamping] = useState(false);
  const [longer, setLonger] = useState(mine?.longer ?? "");
  const [longerSpoils, setLongerSpoils] = useState(mine?.longerSpoils ?? false);
  const today = todayIso();
  const [when, setWhen] = useState(() => whenFirst(closed, mine?.status === "reading"));
  const day = when.how === "today" ? today : when.how === "day" ? when.day : null;
  const { run, busy, error } = useAction();
  const navigate = useNavigate();
  const save = () => void run(async () => {
    if (!closed) await api("POST", `/books/${book.id}/finish`);
    await api("PATCH", `/books/${book.id}/reading`, { rating: rating || null, line, lineSpoils: spoils && line.trim() !== "", longer, longerSpoils: longerSpoils && longer.trim() !== "",
      ...(!sameStamps(stamps.value, mine?.stamps ?? []) && { stamps: stamps.value }), ...endedOf(when) });
    if (!closed && mine?.status !== "reading") try { sessionStorage.setItem(KEPT, JSON.stringify(when)); } catch { /* then it is said each time */ }
    await refresh();
    onSaved(closed ? "changed" : "new");
  });
  return (
    <Moment tone="tone-page" className="gap-5.5">
      <div className="flex min-h-12 items-center justify-between">
        <button type="button" aria-label={t("common.close")} onClick={() => navigate(`/bok/${book.id}`, { replace: true })} className="flex size-11 items-center"><CloseIcon /></button>
      </div>
      <div className="grid grid-cols-[104px_minmax(0,1fr)] items-end gap-4.5">
        <Cover book={book} className="w-[104px]" />
        <div><h1 lang="sv" className="display" style={{ fontSize: titleSize(book.title, 40) }}>{book.title}</h1><p className="mt-2.5 text-muted-foreground">{tookText(day && (mine?.startedOn ?? null), day ?? "", book.chapters).join(", ") || book.author}</p></div>
      </div>
      <WhenRead when={when} onChange={setWhen} />
      <div className="flex flex-col gap-3">
        <PullBookmarks rating={rating} onPick={setRating} height={92} idle="var(--empty)" />
        <p aria-live="polite" className="text-xl font-bold tracking-[-0.02em]">{rating > 0 && <>{decimal(rating / 2)}&nbsp; </>}{ratingWord(rating)}</p>
      </div>
      <div className="tone-mist block-tone flex flex-col gap-2 px-4.5 pt-4.5 pb-2.5">
        <label htmlFor="line" className="font-bold">{t("log.line")}</label>
        <LineField id="line" line={line} onChange={setLine} className="[--field:1.5625rem]" />
        <span className="text-right text-[0.9375rem] text-muted-foreground">{t("log.left", { n: LINE_MAX - line.length })}</span>
      </div>
      <Spoils on={spoils} onFlip={() => setSpoils(!spoils)} />
      <div className="flex flex-col gap-3">
        <WriteMore text={longer} onChange={setLonger} spoils={longerSpoils} onSpoils={setLongerSpoils} />
        {stamping ? stamps.draft === null ? <StampChips s={stamps} /> : <MakeStamp s={stamps} />
          : <><StampPills stamps={stamps.value} /><button type="button" className="quiet self-start" onClick={() => setStamping(true)}>{t("stamps.it")}</button></>}
      </div>
      <div className="mt-auto flex flex-col gap-1">
        <ErrorLine>{error}</ErrorLine>
        <button type="button" className="pill pill-orange" disabled={busy || tooLong(longer) || stamps.draft !== null} onClick={save}>{t(closed ? "common.save" : "log.toShelf")}</button>
        {!closed && mine?.status === "reading" && <Link to={`/bok/${book.id}/klar`} replace className="quiet">{t("log.slowly")}</Link>}
      </div>
    </Moment>
  );
}

function Saved({ page: { book, mine }, onChange }: { page: BookPage; onChange: () => void }) {
  const { data: ending } = useQuery<Ending>(`/books/${book.id}/ending`);
  const me = useMe().data!;
  return (
    <Moment tone="tone-green">
      <div className="flex flex-1 flex-col justify-center gap-6">
        {ending?.year ? <InTheYear year={ending.year} /> : <BooksBeside titles={ending?.shelf ?? []}>
          <div className="relative h-[206px] w-[54px] shrink-0"><BigSpine title={book.title} rating={mine?.rating ?? 0} /></div>
        </BooksBeside>}
        <h1 role="status" className="display text-[3.625rem]">{t("log.saved")}</h1>
        {mine?.line && <p className="-mt-2 text-[1.3125rem] leading-snug">{mine.line}</p>}
        {!!ending?.opened.count && <p className="text-lg leading-snug"><b>{t("log.opened")}</b> {openedText(ending.opened)}</p>}
        {ending?.next && <NextPart next={ending.next} />}
      </div>
      <div className="flex flex-col gap-1">
        <Link {...afterwards(me, `/bok/${book.id}`)} replace className="pill pill-pink">{t(ending?.opened.count ? "log.readThem" : "log.toBook")}</Link>
        <button type="button" className="quiet" onClick={onChange}>{t("log.change")}</button>
      </div>
    </Moment>
  );
}
