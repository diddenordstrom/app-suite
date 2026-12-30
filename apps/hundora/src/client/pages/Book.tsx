import { useState, type FormEvent } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { cn, Dialog } from "@homelab/ui";
import { LINE_MAX, PLACARD_MAX, type Average, type BookBrief, type BookPage, type MyReading, type OnPage, type Roughly, type Slip, type Verdict } from "@/shared/api";
import { api, refresh, useAction, useQuery } from "../api";
import { decimal, knownDay, month, nameOf, t, tn, upper, inWords } from "../i18n";
import { AheadLine } from "../ui/today";
import { Ask, Back, Bookmarks, ErrorLine, Face, faceColor, Fold, Screen, Tabs, Waiting } from "../ui/kit";
import { Cover, DrawnCover } from "../ui/Cover";
import { AboutBook, useAbout } from "../ui/about";
import { titleSize } from "../ui/cover";
import { Heart } from "../ui/Heart";
import { InList } from "./Lists";
import { Reviews } from "../ui/reviews";
import { partText, placeIn, SeriesRow, useSeries } from "../ui/series";
import { StampCounts, StampPills } from "../ui/stamps";
import { LongField, ReadAll, ReadOwn, tooLong } from "../ui/longer";
import { useMyLibrary, WhereIsIt } from "../ui/library";
import { useMe } from "../me";

export function BookScreen() {
  const { id = "" } = useParams();
  const { data, error } = useQuery<BookPage>(`/books/${id}`);
  const about = useAbout(Number(id));
  const series = useSeries(Number(id));
  const me = useMe().data!;
  if (!data) return <Waiting error={error} />;
  const { book, mine } = data;
  const place = data.series ?? placeIn(series, book.id);
  const started = mine && mine.status !== "want";
  return (
    <Screen>
      <section className="tone-orange block-tone relative flex flex-col gap-3.5 px-5 pt-[calc(0.75rem+env(safe-area-inset-top))] pb-6">
        <Fold size={92} />
        <Back />
        <h1 lang="sv" className="display beside-fold" style={{ fontSize: titleSize(book.title, 58) }}>{book.title}</h1>
        <p className="text-[1.0625rem]">{book.author}{book.year ? `, ${book.year}` : ""}{(mine?.pages ?? about?.pages) && <span className="text-[0.9375rem]"> · {mine?.pages ? t("pages.own", { n: mine.pages }) : t("pages.about", { n: about!.pages! })}</span>}{about?.original && <span className="block text-[0.9375rem]">{t("about.original", { title: about.original })}</span>}</p>
        <div className="grid grid-cols-[150px_minmax(0,1fr)] items-end gap-4.5">
          <Cover book={book} className="w-[150px]" />
          <Shelve id={book.id} mine={mine} />
        </div>
        <div className="-my-1.5 flex flex-wrap gap-x-5">{place && <Link to={`/serie/${place.id}`} className="quiet text-left">{partText(place)}</Link>}<InList bookId={book.id} /></div>
        {mine?.status === "reading" && <Onwards page={data} mine={mine} pages={mine.pages ?? about?.pages ?? null} />}
        {mine && (mine.status === "finished" || mine.status === "given_up") && <Closed page={data} mine={mine} />}
      </section>
      <AboutBook key={book.id} bookId={book.id} about={about} />
      {data.placard && <section className="tone-blush block-tone relative px-5 pt-5 pb-5.5"><Fold size={46} /><h2 className="text-[0.9375rem] font-bold">{t("pick.placard")}</h2><p lang="sv" className="display mt-1.5 pr-10" style={{ fontSize: titleSize(data.placard, 40) }}>{data.placard}</p></section>}
      <section className="grid grid-cols-2">
        <Score tone="tone-pink" title={t("book.friends")} average={data.friends} color="var(--tone-ink)" empty="light-dark(#e58fb0, #6e3c54)" />
        <Score tone="tone-green" title={t("book.all")} average={data.all} color="var(--pink)" empty="#2f7a62" />
        {data.critics && <Score tone="tone-apricot" title={t("reviews.critics")} average={data.critics} color="var(--tone-ink)" empty="light-dark(#e0b066, #6b4e22)" wide={!data.world} />}
        {data.world && <Score tone="tone-mist" title={t("reviews.world")} average={data.world} color="var(--tone-ink)" empty="var(--empty)" wide={!data.critics} />}
      </section>
      {series && <SeriesRow series={series} bookId={book.id} />}
      <WhereIsIt bookId={book.id} title={book.title} loans={data.loans} />
      <Slips page={data} mayWrite={!!started} />
      {data.verdicts.some((v) => v.friend && v.by.id !== me.me!.id && v.stamps.length > 0) && <section className="tone-pink block-tone relative mt-8 flex flex-col gap-3 px-5 pt-6 pb-6.5">
        <Fold size={64} />
        <h2 className="display pr-14 text-[2.75rem]">{t("stamps.title")}</h2>
        <p className="text-[1.0625rem]">{t("stamps.of", { club: me.clubs.length === 1 ? me.clubs[0].name : t("stamps.clubs"), title: book.title })}</p>
        <StampCounts stamps={data.stamps} />
      </section>}
      {data.verdicts.length > 0 && <section className="px-5 pt-8">
        <h2 className="heading">{t("verdicts.title")}</h2>
        <div className="mt-3.5 flex flex-col gap-3">{data.verdicts.map((v, i) => <VerdictCard key={v.by.id} verdict={v} bookId={book.id} tone={i % 3 === 0 ? "tone-mist" : "tone-blush"} />)}</div>
      </section>}
      {mine?.note && mine.note !== mine.longer && <section className="px-5 pt-8">
        <details className="tone-mist block-tone px-4.5"><summary className="cursor-pointer py-3.5"><b>{t("note.title")}</b><br />{t("note.only")}</summary>
          <p className="pb-2 whitespace-pre-line">{mine.note}</p>
          <div className="flex flex-wrap gap-x-5">{(mine.status === "finished" || mine.status === "given_up") && mine.longer === null && <ShareNote bookId={book.id} note={mine.note} />}
          <Ask label={t("note.remove")} title={t("note.remove")} text={t("note.removeText")} yes={t("note.remove")} onYes={async () => { await api("DELETE", `/books/${book.id}/note`); await refresh(); }} /></div>
        </details>
      </section>}
      <Reviews page={data} />
      <Edges page={{ ...data, series: place }} about={about?.pages ?? null} />
    </Screen>
  );
}

/** What came from Goodreads, read through once more and shared as the longer text. */
function ShareNote({ bookId, note }: { bookId: number; note: string }) {
  const [open, setOpen] = useState(false);
  const [text, setText] = useState(note);
  const [spoils, setSpoils] = useState(false);
  const { run, busy, error } = useAction();
  const share = (e: FormEvent) => { e.preventDefault(); void run(async () => { await api("PATCH", `/books/${bookId}/reading`, { longer: text, longerSpoils: spoils }); await refresh(); }).then((ok) => { if (ok) setOpen(false); }); };
  return (
    <>
      <button type="button" className="quiet" onClick={() => setOpen(true)}>{t("note.share")}</button>
      <Dialog open={open} onClose={() => setOpen(false)} title={t("note.share")}>
        <form onSubmit={share} className="tone-page flex flex-col gap-3">
          <p>{t("note.shareText")}</p>
          <LongField text={text} onChange={setText} spoils={spoils} onSpoils={setSpoils} />
          <ErrorLine>{error}</ErrorLine>
          <button className="pill" disabled={busy || !text.trim() || tooLong(text)}>{t("note.shareYes")}</button>
        </form>
      </Dialog>
    </>
  );
}

/** Reading, read or want to: which shelf the book is on. */
function Shelve({ id, mine }: { id: number; mine: MyReading | null }) {
  const navigate = useNavigate();
  const { run, busy, error } = useAction();
  const put = (status: "want" | "reading") => void run(async () => { await api("PUT", `/books/${id}/reading`, { status }); await refresh(); });
  const again = () => void run(async () => { await api("POST", `/books/${id}/again`); await refresh(); });
  const button = (label: string, on: boolean, act: () => void) => (
    <button type="button" aria-pressed={on} disabled={busy} onClick={act} className={cn("pill min-h-12 text-base", !on && "pill-line")}>{label}</button>
  );
  return (
    <div className="flex flex-col gap-2">
      {button(t("book.reading"), mine?.status === "reading", () => { if (mine?.status === "finished") again(); else if (mine?.status !== "reading") put("reading"); })}
      {/* The ritual is for a book one is in the middle of. One that was read some other time, or is closed, has the quick log. */}
      {button(t("book.read"), mine?.status === "finished", () => navigate(`/bok/${id}/${mine?.status === "reading" ? "klar" : "logga"}`))}
      {(!mine || mine.status === "want") && button(t("book.want"), mine?.status === "want", () => { if (mine?.status !== "want") put("want"); })}
      <ErrorLine>{error}</ErrorLine>
    </div>
  );
}

export const placeText = (pos: number, chapters: number | null, on: OnPage | null = null) =>
  on ? t("book.pageOf", { page: on.page, total: on.pages }) : chapters ? t("book.chapterOf", { pos, total: chapters }) : t("book.percentOf", { pos });

/** How far, and the one big button: done with the next chapter. */
const EarIcon = () => <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" aria-hidden className="shrink-0"><path d="M4 15v-3a8 8 0 0 1 16 0v3" /><path d="M3 14h4v7H5a2 2 0 0 1-2-2zM21 14h-4v7h2a2 2 0 0 0 2-2z" /></svg>;

function Onwards({ page: { book, heard }, mine, pages }: { page: BookPage; mine: MyReading; pages: number | null }) {
  const navigate = useNavigate();
  const { run, busy, error } = useAction();
  const [fixing, setFixing] = useState(false);
  const full = book.chapters ?? 100;
  const atEnd = mine.pos >= full;
  const next = mine.pos + 1;
  const done = () => void run(async () => {
    await api("POST", `/books/${book.id}/progress`, { pos: next });
    navigate(next >= full ? `/bok/${book.id}/klar` : `/bok/${book.id}/lapp?klar=${next}`);
  });
  return (
    <div className="mt-1 flex flex-col gap-3">
      <div>
        <div className="flex items-baseline justify-between gap-3"><b aria-live="polite">{placeText(mine.pos, book.chapters, mine.byPage && mine.page !== null && pages ? { page: mine.page, pages } : null)}</b><button type="button" className="quiet" onClick={() => setFixing(true)}>{t("book.fix")}</button></div>
        <div aria-hidden className="h-2.5 rounded-full bg-[light-dark(#ffb08a,#7a3a1e)]"><div className="h-2.5 rounded-full bg-tone-ink" style={{ width: `${(mine.pos / full) * 100}%` }} /></div>
        <AheadLine bookId={book.id} className="text-[0.9375rem]" />
      </div>
      {atEnd ? <Link to={`/bok/${book.id}/klar`} className="pill">{t("book.close")}</Link>
        : book.chapters && !mine.byPage ? <button type="button" className="pill" disabled={busy} onClick={done}>{next >= full ? t("book.lastDone") : t("book.doneWith", { n: next })}</button>
          : <button type="button" className="pill" onClick={() => setFixing(true)}>{t("book.setPercent")}</button>}
      {heard && <Link to="/lyssna" className="flex min-h-11 items-center gap-2.5 text-[0.9375rem]"><EarIcon /><span>{t(heard.follow ? "abs.follows" : "abs.followsNot")} <b className="underline underline-offset-3">{t("abs.see")}</b></span></Link>}
      <Times mine={mine} />
      <ErrorLine>{error}</ErrorLine>
      <Dialog open={fixing} onClose={() => setFixing(false)} title={t("book.where")}>{fixing && <Where bookId={book.id} chapters={book.chapters} pos={mine.pos} page={mine.page} pages={pages} byPage={mine.byPage} onDone={() => setFixing(false)} />}</Dialog>
    </div>
  );
}

function Where({ bookId, chapters, pos: start, page, pages, byPage, onDone }: { bookId: number; chapters: number | null; pos: number; page: number | null; pages: number | null; byPage: boolean; onDone: () => void }) {
  const [paged, setPaged] = useState(byPage && pages !== null);
  const [total, setTotal] = useState(pages ?? 0);
  const now = paged ? page ?? 0 : start;
  const [pos, setPos] = useState(now);
  const turn = (on: boolean) => { setPaged(on); setPos(on ? page ?? Math.floor((start / (chapters ?? 100)) * total) : start); };
  const navigate = useNavigate();
  const { run, busy, error } = useAction();
  const full = paged ? total : chapters ?? 100;
  const step = (by: number) => setPos((p) => Math.min(full, Math.max(0, p + by)));
  const round = "flex size-12 shrink-0 items-center justify-center rounded-full border-2 border-current text-2xl leading-none font-bold";
  const save = (e: FormEvent) => {
    e.preventDefault();
    void run(async () => {
      let at = pos;
      if (paged) at = (await api<{ pos: number }>("POST", `/books/${bookId}/page`, { page: pos, pages: total })).pos;
      else await api("POST", `/books/${bookId}/progress`, { pos });
      onDone();
      // In percent this is how one moves on, so the same question follows as after a chapter.
      if (pos >= full) navigate(`/bok/${bookId}/klar`);
      else if (!chapters && at > start) navigate(`/bok/${bookId}/lapp?klar=${at}&fran=${start}`);
      else await refresh();
    });
  };
  return (
    <form onSubmit={save} className="tone-page flex flex-col gap-4">
      <Tabs label={t("book.where")} value={paged ? "page" : "other"} onChange={(v) => turn(v === "page")} options={[{ value: "page", label: t("ear.page") }, { value: "other", label: t(chapters ? "ear.chapter" : "ear.percent") }]} />
      {paged && <label className="flex items-center justify-between gap-4">{t("ear.howMany")}<input className="box w-24! text-center" inputMode="numeric" value={total || ""} onChange={(e) => setTotal(Number(e.target.value.replace(/\D/g, "").slice(0, 4)))} /></label>}
      <div className="tone-mist block-tone flex items-center justify-between gap-2 rounded-full p-2">
        <button type="button" aria-label={t("book.less")} className={round} onClick={() => step(-1)}>−</button>
        <label className="flex flex-col items-center text-[0.9375rem]">{t(paged ? "ear.page" : chapters ? "book.whereChapter" : "book.wherePercent")}
          <input type="number" inputMode="numeric" min={0} max={full} value={pos} onChange={(e) => setPos(Math.min(full, Math.max(0, Math.round(Number(e.target.value)))))} onFocus={(e) => e.target.select()} className="field w-24 text-center [--field:1.75rem]" /></label>
        <button type="button" aria-label={t("book.more")} className={round} onClick={() => step(1)}>+</button>
      </div>
      <input type="range" min={0} max={full} value={pos} onChange={(e) => setPos(Number(e.target.value))} aria-label={t("book.where")} className="h-11 w-full accent-orange" />
      <ErrorLine>{error}</ErrorLine>
      <button className="pill" disabled={busy || (paged && !total)}>{t("book.setPercent")}</button>
    </form>
  );
}

function Closed({ page: { book }, mine }: { page: BookPage; mine: MyReading }) {
  const { run, busy, error } = useAction();
  const finished = mine.status === "finished";
  const open = () => void run(async () => { await (finished ? api("POST", `/books/${book.id}/again`) : api("PUT", `/books/${book.id}/reading`, { status: "reading" })); await refresh(); });
  return (
    <div className="mt-1 flex flex-col gap-1">
      <p className="flex flex-wrap items-center gap-3 font-bold">{mine.endedOn ? t(finished ? "book.finished" : "book.gaveUp", { date: knownDay(mine.endedOn, mine.endedAbout) }) : t(finished ? "book.finishedOnce" : "me.givenUp")}{mine.rating !== null && <Bookmarks rating={mine.rating} color="var(--tone-ink)" empty="light-dark(#ffb08a, #7a3a1e)" />}</p>
      {mine.line && <p className="text-xl leading-snug font-medium">{mine.line}</p>}
      <StampPills stamps={mine.stamps} plain />
      {mine.longer && <ReadOwn text={mine.longer} />}
      {mine.thought && mine.thought !== mine.longer && <div><b className="text-[0.9375rem]">{t("think.private")}</b><ReadOwn text={mine.thought} /></div>}
      <Times mine={mine} />
      <div className="flex flex-wrap gap-x-5">
        {finished && <Link to={`/bok/${book.id}/logga`} className="quiet">{t("book.change")}</Link>}
        <Link to={`/bok/${book.id}/tank`} className="quiet">{t(mine.thought ? "think.again" : "think.go")}</Link>
        <button type="button" className="quiet" disabled={busy} onClick={open}>{t(finished ? "book.readAgain" : "book.again")}</button>
      </div>
      <ErrorLine>{error}</ErrorLine>
    </div>
  );
}

/** "Läst 2 gånger. 2026: 4 bokmärken, 2027: 5." Only the reader gets this, the ratings included. */
function Times({ mine }: { mine: MyReading }) {
  if (!mine.earlier.length) return null;
  const now = mine.status === "finished" ? [{ endedOn: mine.endedOn, endedAbout: mine.endedAbout, rating: mine.rating }] : [];
  const all = [...now, ...mine.earlier].reverse();
  const year = (d: string) => d.slice(0, 4);
  // Two in the same year need their months to be told apart.
  const when = (d: string, about: Roughly) => (about !== "year" && all.filter((x) => x.endedOn && year(x.endedOn) === year(d)).length > 1 ? `${month(d.slice(0, 7))} ${year(d)}` : year(d));
  const dated = all.filter((x) => x.endedOn !== null);
  const first = dated.findIndex((x) => x.rating !== null);
  const each = dated.map((x, i) => (x.rating === null ? when(x.endedOn!, x.endedAbout) : `${when(x.endedOn!, x.endedAbout)}: ${i === first ? tn("book.marks", x.rating / 2, { count: decimal(x.rating / 2) }) : decimal(x.rating / 2)}`));
  return <p className="text-[0.9375rem]">{upper(tn(now.length ? "book.times" : "book.timesBefore", all.length, { count: inWords(all.length) }))}{each.length > 0 && ` ${upper(each.join(", "))}.`}</p>;
}

function Score({ tone, title, average, color, empty, wide }: { tone: string; title: string; average: Average | null; color: string; empty: string; wide?: boolean }) {
  return (
    <div className={cn("block-tone flex flex-col gap-2 p-5", tone, wide && "col-span-2")}>
      <b>{title}</b>
      <span className="text-[4.25rem] leading-[0.9] font-bold tracking-[-0.05em]">{average ? decimal(average.rating / 2, 1) : "–"}</span>
      <Bookmarks rating={average?.rating ?? 0} color={color} empty={empty} />
      <span className="text-[0.9375rem]">{average ? tn("book.ratings", average.count) : t("book.noRatings")}</span>
    </div>
  );
}

function Slips({ page, mayWrite }: { page: BookPage; mayWrite: boolean }) {
  const places = [...new Set(page.slips.map((s) => s.pos))];
  const { chapters } = page.book;
  return (
    <section className="flex flex-col gap-4 px-5 pt-8">
      <div><h2 className="heading">{t("slips.title")}</h2><p className="mt-1 text-[0.9375rem]">{t(page.slips.length ? "slips.text" : "slips.none")}</p></div>
      {places.map((pos) => {
        const here = page.slips.filter((s) => s.pos === pos);
        const open = here.filter((s) => s.text !== null);
        const folded = here.filter((s) => s.text === null && s.folded);
        const ahead = here.filter((s) => s.text === null && !s.folded);
        return (
          <div key={pos} className="grid grid-cols-[44px_minmax(0,1fr)] items-start gap-3">
            <div className="text-center"><span className="text-sm text-muted-foreground">{chapters ? t("slips.chapter") : "%"}</span><div className="text-3xl leading-[0.95] font-bold tracking-[-0.04em]">{pos}</div></div>
            <div className="flex flex-col gap-2">
              {open.map((s) => <OpenSlip key={s.id} slip={s} />)}
              {folded.map((s) => (
                <div key={s.id} className="flex items-center gap-3 border-2 border-dashed border-muted-foreground px-4 py-3">
                  <svg width="26" height="26" viewBox="0 0 10 10" aria-hidden className="shrink-0"><path d="M0 0h10v10H0z" fill={s.mine ? "var(--pink)" : faceColor(s.by)} /><path d="M0 0l5 5.4L10 0z" fill="var(--dark)" opacity=".25" /></svg>
                  <span className="flex-1"><b>{s.mine ? t("slips.hidden") : t("slips.folded", { name: nameOf(s.by) })}</b><br />{t("slips.hiddenText")}</span>
                  {s.mine && <TakeAway id={s.id} />}
                </div>))}
              {ahead.length > 0 && <div className="tone-mist block-tone px-4 py-3.5"><b>{upper(tn("slips.waiting", ahead.length, { count: inWords(ahead.length) }))}</b><br />{chapters ? t("slips.waitingChapter", { n: pos }) : t("slips.waitingPercent", { n: pos })}</div>}
            </div>
          </div>
        );
      })}
      {mayWrite && <Link to={`/bok/${page.book.id}/lapp`} className="pill pill-line">{t("slips.write")}</Link>}
    </section>
  );
}

const OpenSlip = ({ slip }: { slip: Slip }) => (
  <div className="px-4 pt-3 pb-3 text-dark [--ring:var(--dark)]" style={{ background: slip.mine ? "var(--pink)" : faceColor(slip.by) }}>
    <p className="text-[1.1875rem] leading-tight font-medium tracking-[-0.01em]">{slip.text}</p>
    <div className="mt-1.5 flex items-center justify-between gap-3 text-sm"><b>{slip.mine ? t("club.you") : nameOf(slip.by)}</b>{slip.mine && <TakeAway id={slip.id} />}</div>
  </div>
);

const TakeAway = ({ id }: { id: number }) => (
  <Ask className="-my-2 min-h-11 text-sm underline underline-offset-3" label={t("slips.takeAway")} title={t("slips.takeAway")} text={t("slips.takeAwayText")} yes={t("slips.takeAway")} onYes={async () => { await api("DELETE", `/slips/${id}`); await refresh(); }} />
);

/** `book`: where it isn't about the book of the page. The whole card then leads there, with the heart and the name on top. */
export function VerdictCard({ verdict: v, tone, bookId, book }: { verdict: Verdict; tone: string; bookId: number; book?: BookBrief }) {
  return (
    <article className={cn("block-tone relative flex flex-col gap-1 pt-4.5 pr-11 pb-2 pl-4.5", tone)}>
      <Fold size={30} />
      {v.lineHeld ? <p className="text-muted-foreground">{t("verdicts.held")}</p> : v.line && <p className="text-[1.375rem] leading-[1.15] font-medium tracking-[-0.015em]">{v.line}</p>}
      <ReadAll longer={v.longer} by={v.by.id} bookId={bookId} className="relative z-10" />
      <StampPills stamps={v.stamps} />
      <div className="flex flex-wrap items-center gap-x-2 text-[0.9375rem]">
        {v.by.gone ? <span className="flex min-h-11 items-center gap-2 font-bold"><Face person={v.by} size={28} />{nameOf(v.by)}</span>
          : <Link to={`/lasare/${v.by.id}`} className="relative z-10 flex min-h-11 items-center gap-2 font-bold"><Face person={v.by} size={28} />{v.by.name}</Link>}
        {v.status === "given_up" && <span>{t("verdicts.gaveUp")}</span>}
        {book && <Link to={`/bok/${bookId}`} className="after:absolute after:inset-0">{book.title}</Link>}
        {v.rating !== null && <Bookmarks rating={v.rating} />}
        {v.line && <Heart by={v.by} bookId={bookId} hearts={v.hearts} hearted={v.hearted} className="relative z-10 -my-1 ml-auto -mr-7" />}
      </div>
    </article>
  );
}

/** What one seldom needs: chapters, giving up, taking away, the title. */
function Edges({ page: { book, mine, series, loans, mayEdit, admin, placard: placardNow }, about }: { page: BookPage; about: number | null }) {
  const library = useMyLibrary();
  const [open, setOpen] = useState<"chapters" | "down" | "title" | "cover" | "placard" | "pages" | null>(null);
  const [pages, setPages] = useState(mine?.pages ? String(mine.pages) : "");
  const shut = () => setOpen(null);
  const { run, busy, error } = useAction();
  const save = (fn: () => Promise<unknown>) => (e: FormEvent) => { e.preventDefault(); void run(async () => { await fn(); await refresh(); }).then((ok) => { if (ok) shut(); }); };
  const [chapters, setChapters] = useState(book.chapters ? String(book.chapters) : "");
  const [line, setLine] = useState("");
  const [placard, setPlacard] = useState(placardNow ?? "");
  const [title, setTitle] = useState(book.title);
  const [author, setAuthor] = useState(book.author);
  return (
    <section className="flex flex-col gap-4 px-5 pt-8 pb-8">
      {!book.chapters && mine && mine.status !== "want" && (
        <form onSubmit={save(() => api("PATCH", `/books/${book.id}`, { chapters: Number(chapters) }))} className="tone-apricot block-tone flex flex-col gap-3 p-4.5">
          <h2 className="subheading">{t("book.howMany")}</h2>
          <p>{t("book.howManyText")}</p>
          <div className="flex gap-2"><input className="box" inputMode="numeric" aria-label={t("book.chapters")} value={chapters} onChange={(e) => setChapters(e.target.value.replace(/\D/g, "").slice(0, 3))} /><button className="pill pill-small" disabled={busy || !Number(chapters)}>{t("common.save")}</button></div>
          {!open && <ErrorLine>{error}</ErrorLine>}
        </form>)}
      <div className="flex flex-wrap justify-center gap-x-5.5 gap-y-1">
        {mine?.status === "reading" && <button type="button" className="quiet" onClick={() => setOpen("down")}>{t("book.giveUp")}</button>}
        {mine?.status === "finished" && !mine.again && <Ask label={t("book.notDone")} title={t("book.notDone")} text={t("book.notDoneText")} yes={t("book.again")} onYes={async () => { await api("PUT", `/books/${book.id}/reading`, { status: "reading" }); await refresh(); }} />}
        {mine?.again && (mine.status === "reading" || mine.earlier[0]?.endedOn) && <Ask label={t("book.undoAgain")} title={t("book.undoAgain")} text={t("book.undoAgainText")} yes={t("book.undoAgain")} onYes={async () => { await api("DELETE", `/books/${book.id}/again`); await refresh(); }} />}
        {book.chapters && <button type="button" className="quiet" onClick={() => setOpen("chapters")}>{t("book.howManyFix", { n: book.chapters })}</button>}
        {mine && <button type="button" className="quiet" onClick={() => setOpen("pages")}>{t("pages.title")}</button>}
        {library === null && <Link to="/bibliotek" className="quiet">{t("lib.isIn")}</Link>}
        {!loans.some((l) => l.own || l.here) && (loans.length > 0 || library === null) && <Link to={`/hos-mig/ny?bok=${book.id}`} className="quiet">{t("loan.have")}</Link>}
        <button type="button" className="quiet" onClick={() => setOpen("cover")}>{t("book.changeCover")}</button>
        {!series && <Link to={`/bok/${book.id}/serie`} className="quiet">{t("series.isIn")}</Link>}
        {admin && <button type="button" className="quiet" onClick={() => setOpen("placard")}>{t(placardNow ? "book.placardChange" : "book.placardWrite")}</button>}
        {mayEdit && <button type="button" className="quiet" onClick={() => setOpen("title")}>{t("book.edit")}</button>}
        {mine && <Ask label={t("book.remove")} title={t("book.remove")} text={t("book.removeText")} yes={t("book.remove")} onYes={async () => { await api("DELETE", `/books/${book.id}/reading`); await refresh(); }} />}
      </div>
      <Dialog open={open === "cover"} onClose={shut} title={t("book.changeCover")}>{open === "cover" && <Covers book={book} onDone={shut} />}</Dialog>
      <Dialog open={open === "down"} onClose={shut} title={t("book.giveUpTitle")}>
        <form className="tone-page flex flex-col gap-3" onSubmit={save(() => api("PUT", `/books/${book.id}/reading`, { status: "given_up", line }))}>
          <p>{t(mine?.again ? "book.giveUpAgain" : "book.giveUpText")}</p>
          {!mine?.again && <input className="box" aria-label={t("book.giveUpLine")} placeholder={t("book.giveUpLine")} value={line} maxLength={LINE_MAX} onChange={(e) => setLine(e.target.value)} />}
          <ErrorLine>{error}</ErrorLine>
          <button className="pill" disabled={busy}>{t("book.giveUp")}</button>
        </form>
      </Dialog>
      <Dialog open={open === "chapters"} onClose={shut} title={t("book.howMany")}>
        <form className="tone-page flex flex-col gap-3" onSubmit={save(() => api("PATCH", `/books/${book.id}`, { chapters: Number(chapters) }))}>
          <input className="box" inputMode="numeric" aria-label={t("book.chapters")} value={chapters} onChange={(e) => setChapters(e.target.value.replace(/\D/g, "").slice(0, 3))} />
          <ErrorLine>{error}</ErrorLine>
          <button className="pill" disabled={busy || !Number(chapters)}>{t("common.save")}</button>
        </form>
      </Dialog>
      <Dialog open={open === "pages"} onClose={shut} title={t("pages.title")}>
        <form className="tone-page flex flex-col gap-3" onSubmit={save(() => api("PUT", `/books/${book.id}/pages`, { pages: Number(pages) }))}>
          <p>{t("pages.text")}</p>
          <input className="box" inputMode="numeric" aria-label={t("pages.title")} placeholder={about ? String(about) : undefined} value={pages} onChange={(e) => setPages(e.target.value.replace(/\D/g, "").slice(0, 4))} />
          <ErrorLine>{error}</ErrorLine>
          <button className="pill" disabled={busy || !Number(pages)}>{t("common.save")}</button>
          {mine?.pages && about && <button type="button" className="quiet" disabled={busy} onClick={() => void run(async () => { await api("PUT", `/books/${book.id}/pages`, { pages: null }); await refresh(); setPages(""); }).then((ok) => { if (ok) shut(); })}>{t("pages.middle", { n: about })}</button>}
        </form>
      </Dialog>
      <Dialog open={open === "placard"} onClose={shut} title={t("pick.placard")}>
        <form className="tone-page flex flex-col gap-3" onSubmit={save(() => api("PATCH", `/books/${book.id}`, { placard }))}>
          <p>{t("book.placardText")}</p>
          <textarea className="box" rows={2} aria-label={t("pick.placard")} placeholder={t("pick.placardExample")} value={placard} maxLength={PLACARD_MAX} onChange={(e) => setPlacard(e.target.value.replace(/\n/g, " "))} />
          <ErrorLine>{error}</ErrorLine>
          <button className="pill" disabled={busy}>{t("common.save")}</button>
        </form>
      </Dialog>
      <Dialog open={open === "title"} onClose={shut} title={t("book.edit")}>
        <form className="tone-page flex flex-col gap-3" onSubmit={save(() => api("PATCH", `/books/${book.id}`, { title, author }))}>
          <label className="flex flex-col gap-1 font-bold">{t("search.bookTitle")}<input className="box" value={title} maxLength={200} onChange={(e) => setTitle(e.target.value)} /></label>
          <label className="flex flex-col gap-1 font-bold">{t("search.author")}<input className="box" value={author} maxLength={120} onChange={(e) => setAuthor(e.target.value)} /></label>
          <ErrorLine>{error}</ErrorLine>
          <button className="pill" disabled={busy || !title.trim() || !author.trim()}>{t("common.save")}</button>
        </form>
      </Dialog>
    </section>
  );
}

function Covers({ book, onDone }: { book: BookBrief; onDone: () => void }) {
  const { data, error: failed } = useQuery<number[]>(`/books/${book.id}/covers`);
  const { run, busy, error } = useAction();
  const pick = (coverId: number | null) => void run(async () => { await api("PUT", `/books/${book.id}/cover`, { coverId }); onDone(); await refresh(); });
  return (
    <div className="flex flex-col gap-3">
      <p>{data && !data.length ? t("book.noCovers") : t("book.changeCoverText")}</p>
      <ErrorLine>{failed?.message ?? error}</ErrorLine>
      <ul className="grid grid-cols-3 gap-3">
        <li><button type="button" disabled={busy} onClick={() => pick(null)} aria-label={t("book.drawn")} className="w-full"><DrawnCover title={book.title} className="block aspect-[2/3] w-full rounded-[2px_5px_5px_2px]" /></button></li>
        {data?.map((id, i) => <li key={id}><button type="button" disabled={busy} onClick={() => pick(id)} aria-label={`${t("book.changeCover")} ${i + 1}`} className="w-full"><img src={`/api/books/found-cover/${id}`} alt="" loading="lazy" className="block aspect-[2/3] w-full rounded-[2px_5px_5px_2px] bg-empty object-cover" /></button></li>)}
      </ul>
    </div>
  );
}
