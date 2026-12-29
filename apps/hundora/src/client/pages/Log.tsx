import { useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { LINE_MAX, type BookPage, type Ending, type MyReading, type ShelfBook } from "@/shared/api";
import { api, refresh, useAction, useQuery } from "../api";
import { dayMonth, decimal, t, tn, todayIso } from "../i18n";
import { CloseIcon, ErrorLine, Moment, Screen, Waiting } from "../ui/kit";
import { BigSpine, BooksBeside, InTheYear, LineField, openedText, PullBookmarks, ratingWord, Spoils } from "../ui/closing";
import { Cover } from "../ui/Cover";
import { titleSize } from "../ui/cover";
import { useMe } from "../me";
import { placeText } from "./Book";
import { afterwards } from "./Keep";
import { NextPart } from "../ui/series";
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
  const [saved, setSaved] = useState(false);
  if (!data) return <Waiting error={error} />;
  return saved ? <Saved page={data} onChange={() => setSaved(false)} /> : <Form page={data} onSaved={() => setSaved(true)} />;
}

function Form({ page: { book, mine }, onSaved }: { page: BookPage; onSaved: () => void }) {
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
  // Null: finished, but nobody knows when. It stays so unless a day is chosen.
  const [day, setDay] = useState(closed ? closed.endedOn : today);
  const { run, busy, error } = useAction();
  const navigate = useNavigate();
  const save = () => void run(async () => {
    if (!closed) await api("POST", `/books/${book.id}/finish`);
    await api("PATCH", `/books/${book.id}/reading`, { rating: rating || null, line, lineSpoils: spoils && line.trim() !== "", longer, longerSpoils: longerSpoils && longer.trim() !== "",
      ...(!sameStamps(stamps.value, mine?.stamps ?? []) && { stamps: stamps.value }), ...(day && { endedOn: day }) });
    await refresh();
    onSaved();
  });
  return (
    <Moment tone="tone-page" className="gap-5.5">
      <div className="flex min-h-12 items-center justify-between">
        <button type="button" aria-label={t("common.close")} onClick={() => navigate(`/bok/${book.id}`, { replace: true })} className="flex size-11 items-center"><CloseIcon /></button>
        {/* The date reads as a sentence and is a date field: a tap anywhere on it opens the phone's own picker. */}
        <label className="relative flex min-h-11 items-center text-[0.9375rem] text-muted-foreground underline decoration-dotted underline-offset-4 focus-within:outline-3 focus-within:outline-ring">
          {!day ? t("log.noDate") : day === today ? t("log.today", { date: dayMonth(day) }) : `${t("log.date")} ${dayMonth(day)} ${day.slice(0, 4)}`}
          <input type="date" aria-label={t("log.date")} value={day ?? ""} max={today} required={!!day} onChange={(e) => { if (e.target.value) setDay(e.target.value); }} onClick={(e) => { try { e.currentTarget.showPicker(); } catch { /* the field itself opens it */ } }} className="absolute inset-0 size-full cursor-pointer opacity-0" />
        </label>
      </div>
      <div className="grid grid-cols-[104px_minmax(0,1fr)] items-end gap-4.5">
        <Cover book={book} className="w-[104px]" />
        <div><h1 lang="sv" className="display" style={{ fontSize: titleSize(book.title, 40) }}>{book.title}</h1><p className="mt-2.5 text-muted-foreground">{tookText(day && (mine?.startedOn ?? null), day ?? "", book.chapters).join(", ") || book.author}</p></div>
      </div>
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
        <button type="button" className="pill pill-orange" disabled={busy || tooLong(longer) || stamps.draft !== null} onClick={save}>{t("common.save")}</button>
        {!closed && <Link to={`/bok/${book.id}/klar`} replace className="quiet">{t("log.slowly")}</Link>}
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
