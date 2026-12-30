import { useEffect, useRef, useState, type ReactNode } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { cn } from "@homelab/ui";
import { GUESSES, LINE_MAX, type BookPage, type Ending, type Guess } from "@/shared/api";
import { api, refresh, useAction, useQuery } from "../api";
import { dayMonth, decimal, inWords, t, tn, todayIso, upper, type MsgKey } from "../i18n";
import { BackIcon, CloseIcon, ErrorLine, Face, Moment, Waiting } from "../ui/kit";
import { BigSpine, BooksBeside, InTheYear, LineField, openedText, PullBookmarks, ratingWord, Spoils } from "../ui/closing";
import { Cover } from "../ui/Cover";
import { NextPart } from "../ui/series";
import { MakeStamp, RoundStamp, sameStamps, StampChips, StampPills, stampText, useStamps } from "../ui/stamps";
import { tooLong, WriteMore } from "../ui/longer";
import { useDrag } from "../ui/drag";
import { useMe } from "../me";
import { afterwards } from "./Keep";
import { tookText } from "./Log";

type Step = "close" | "back" | "rate" | "stamp" | "line" | "shelf";
const SPRING = "transform 450ms cubic-bezier(0.3, 1.35, 0.5, 1)";

/**
 * Closing a book, by hand. The book is saved the moment it is shut; every step after that saves what it asks for by
 * itself and can be skipped, or left with the cross.
 */
export function Ritual() {
  const { id = "" } = useParams();
  const { data, error } = useQuery<BookPage>(`/books/${id}`);
  const finished = data?.mine?.status === "finished";
  const { data: ending } = useQuery<Ending>(finished ? `/books/${id}/ending` : null);
  if (!data) return <Waiting error={error} />;
  return <Steps page={data} finished={finished} ending={ending} />;
}

function Steps({ page, finished, ending }: { page: BookPage; finished: boolean; ending: Ending | undefined }) {
  const { book, mine } = page;
  const [step, setStep] = useState<Step>("close");
  const [rating, setRating] = useState(mine?.rating ?? 0);
  const stamps = useStamps(mine?.stamps ?? []);
  const [guess, setGuess] = useState<Guess | null>(mine?.guess ?? null);
  const [line, setLine] = useState(mine?.line ?? "");
  const [spoils, setSpoils] = useState(mine?.lineSpoils ?? false);
  const [longer, setLonger] = useState(mine?.longer ?? "");
  const [longerSpoils, setLongerSpoils] = useState(mine?.longerSpoils ?? false);
  const { run, busy, error } = useAction();
  const navigate = useNavigate();
  const me = useMe().data!;
  const top = useRef<HTMLHeadingElement>(null);
  useEffect(() => { if (step !== "close") { scrollTo(0, 0); top.current?.focus(); } }, [step]);

  // Nothing to look back on in a book that was never followed here, or that took a day.
  const lookBack = !ending || ending.hidden.length > 0 || (ending.counts.length > 1 && ending.counts.some((n) => n > 0));
  const steps: Step[] = ["close", ...(lookBack ? ["back" as const] : []), "rate", "stamp", "line", "shelf"];
  const at = steps.indexOf(step);
  const next = () => setStep(steps[at + 1]);
  const save = (change: object) => void run(() => api("PATCH", `/books/${book.id}/reading`, change)).then((ok) => { if (ok) { void refresh(); next(); } });
  const shut = () => void run(async () => { await api("POST", `/books/${book.id}/finish`); await refresh(); });

  const head = (
    <div className="grid min-h-12 grid-cols-[44px_minmax(0,1fr)_44px] items-center">
      <div>{at > 0 && <button type="button" aria-label={t("ritual.backStep")} onClick={() => setStep(steps[at - 1])} className="flex size-11 items-center"><BackIcon /></button>}</div>
      <div role="img" aria-label={t("ritual.step", { n: at + 1, total: steps.length })} className="flex justify-center gap-1.5">
        {steps.map((s, i) => <svg key={s} width="13" height="16" viewBox="0 0 10 12" aria-hidden><path d="M0 0h5.4L10 4.6V12H0z" fill="currentColor" opacity={i <= at ? 1 : 0.3} /></svg>)}
      </div>
      <Link to={`/bok/${book.id}`} replace aria-label={t(finished ? "ritual.close" : "common.close")} className="flex size-11 items-center justify-end"><CloseIcon /></Link>
    </div>
  );
  const title = (text: string) => <h1 ref={top} tabIndex={-1} className="display text-[2.875rem] outline-none">{text}</h1>;
  const foot = (label: string, onGo: () => void, skip = true) => (
    <div className="flex flex-col gap-1">
      <ErrorLine>{error}</ErrorLine>
      <button type="button" className="pill" disabled={busy} onClick={onGo}>{label}</button>
      {skip && <button type="button" className="quiet" onClick={next}>{t("slip.skip")}</button>}
    </div>
  );

  if (step === "close") return (
    <Moment tone="tone-night">{head}
      {finished ? <>
        <div className="flex flex-1 flex-col justify-center gap-8">
          <Cover book={book} className="w-[206px] self-center" />
          <div className="flex flex-col gap-3" role="status"><h1 className="display text-[3.625rem]">{t("ritual.shut")}</h1><p className="text-[1.1875rem] leading-snug">{tookText(ending?.from ?? null, ending?.to ?? "", book.chapters).map((s) => `${s}. `).join("")}{t("ritual.shutText")}</p></div>
        </div>
        <button type="button" className="pill pill-pink" onClick={next}>{t(lookBack ? "ritual.lookBack" : "ritual.on")}</button>
      </> : <>
        <div className="flex flex-1 flex-col justify-center gap-10">
          <LastPage onShut={shut} />
          <div className="flex flex-col gap-3"><h1 className="display text-[3.625rem]">{t("ritual.breathe")}</h1><p className="text-[1.1875rem] leading-snug">{t("ritual.lastPage", { title: book.title })}</p></div>
        </div>
        <div>
          <ErrorLine>{error}</ErrorLine>
          <p className="mb-1.5 text-center text-lg">{t("ritual.drag")}</p>
          <div className="flex justify-between gap-3"><button type="button" className="quiet" disabled={busy} onClick={shut}>{t("ritual.shutIt")}</button><Link to={`/bok/${book.id}/logga`} replace className="quiet">{t("ritual.quick")}</Link></div>
        </div>
      </>}
    </Moment>
  );

  if (step === "back") return (
    <Moment tone="tone-page">{head}
      <div className="flex flex-1 flex-col gap-5">
        {ending && <LookBack ending={ending} chapters={book.chapters} title={title} />}
        {!!ending?.hidden.length && <Chips label={t("ritual.guess")}>{GUESSES.map((g) => <button key={g} type="button" className="chip" aria-pressed={guess === g} onClick={() => setGuess(guess === g ? null : g)}>{t(`ritual.guess.${g}` as MsgKey)}</button>)}</Chips>}
      </div>
      {foot(t("ritual.on"), () => { if (guess !== (mine?.guess ?? null)) save({ guess }); else next(); }, false)}
    </Moment>
  );

  if (step === "rate") return (
    <Moment tone="tone-pink">{head}{title(t("ritual.rate"))}
      <div className="flex flex-1 flex-col justify-center">
        <div className="relative flex min-h-[232px] flex-col justify-end gap-1.5 border-b-8 border-orange bg-[light-dark(#fff3ea,#2a121e)] p-5">
          <span aria-live="polite" className="text-[8rem] leading-[0.8] font-bold tracking-[-0.07em]">{rating ? decimal(rating / 2) : "–"}</span>
          <p className="mt-3.5 min-h-[51px] text-[1.375rem] leading-[1.15] font-medium">{ratingWord(rating)}</p>
        </div>
        <PullBookmarks rating={rating} onPick={setRating} height={128} idle="light-dark(#e58fb0, #6e3c54)" />
        <p className="mt-5.5 text-center">{t("ritual.half")}</p>
      </div>
      {foot(t("ritual.putIn"), () => { if (rating) save({ rating }); else next(); })}
    </Moment>
  );

  if (step === "stamp") {
    const { value, draft } = stamps;
    const shown = [...value.map(stampText), ...(draft?.trim() ? [draft.trim()] : [])];
    return (
      <Moment tone="tone-mint" className="gap-3.5">{head}{title(t("ritual.stays"))}
        <div className="relative min-h-[206px] flex-1 overflow-hidden bg-card-paper text-card-ink">
          <svg width="46" height="46" viewBox="0 0 10 10" aria-hidden className="absolute top-0 right-0"><path d="M0 0h10v10z" fill="var(--tone)" /><path d="M0 0v10h10z" fill="light-dark(#ddf3e9, #2f6a53)" /></svg>
          <div aria-hidden className="absolute inset-0 top-11 bg-[repeating-linear-gradient(transparent_0_35px,var(--card-line)_35px_36.5px)] opacity-60" />
          <p className="relative flex items-baseline gap-2.5 pt-3.5 pr-15 pl-4"><b>{book.title}</b><span className="shrink-0 text-[0.9375rem]">{dayMonth(mine?.endedOn ?? ending?.to ?? todayIso())}</span></p>
          {!shown.length && <p className="absolute inset-x-4 top-1/2 text-center text-[1.0625rem]">{t("stamps.lands")}</p>}
          <div role="status">{shown.slice(0, 2).map((text, i) => <span key={i ? "b" : "a"} className={cn("absolute top-[calc(50%-55px)]", i ? "right-4" : "left-3.5")}><RoundStamp key={draft === null ? text : "draft"} text={text} size={148} tilt={i ? 7 : -10} color={i ? "var(--stamp-green)" : "var(--stamp-red)"} landing /></span>)}</div>
        </div>
        {draft === null ? <><StampChips s={stamps} />{foot(t("ritual.on"), () => { if (sameStamps(value, mine?.stamps ?? [])) next(); else save({ stamps: value }); }, false)}</> : <MakeStamp s={stamps} />}
      </Moment>
    );
  }

  if (step === "line") return (
    <Moment tone="tone-orange">{head}{title(t("ritual.line"))}
      <div className="flex flex-1 flex-col gap-4">
        <div className="relative flex flex-col gap-2.5 bg-[light-dark(#fff6ee,#2a120a)] px-5 pt-6.5 pb-3.5">
          <svg width="52" height="52" viewBox="0 0 10 10" aria-hidden className="absolute top-0 right-0"><path d="M0 0h10v10z" fill="var(--tone)" /><path d="M0 0v10h10z" fill="var(--tone-fold)" /></svg>
          <label htmlFor="line" className="pr-10 text-[0.9375rem] font-bold">{book.title}</label>
          <LineField id="line" line={line} onChange={setLine} className="[--field:2.0625rem]" />
          <div className="flex min-h-10 items-end justify-between gap-3">
            <StampPills stamps={stamps.value} />
            <span className="ml-auto shrink-0 text-[0.9375rem]">{t("log.left", { n: LINE_MAX - line.length })}</span>
          </div>
        </div>
        <p>{t("ritual.stuck")}</p>
        <div className="flex flex-wrap gap-2">{([1, 2, 3] as const).map((n) => <button key={n} type="button" className="chip font-medium" onClick={() => { setLine(`${t(`ritual.start.${n}`)} `); document.getElementById("line")?.focus(); }}>{t(`ritual.start.${n}`)} …</button>)}</div>
        <Spoils on={spoils} onFlip={() => setSpoils(!spoils)} />
        <WriteMore text={longer} onChange={setLonger} spoils={longerSpoils} onSpoils={setLongerSpoils} />
      </div>
      {foot(t("ritual.sign"), () => { if (!tooLong(longer)) save({ line, lineSpoils: spoils && line.trim() !== "", longer, longerSpoils: longerSpoils && longer.trim() !== "" }); })}
    </Moment>
  );

  return <Moment tone="tone-green">{head}<Shelf page={page} rating={rating || (mine?.rating ?? 0)} ending={ending} onLeave={(to) => { const next = afterwards(me, to); navigate(next.to, { replace: true, state: next.state }); }} title={title} /></Moment>;
}

const Chips = ({ label, children }: { label: string; children: ReactNode }) => <div role="group" aria-label={label}><h2 className="subheading mt-1 mb-2.5">{label}</h2><div className="flex flex-wrap gap-2">{children}</div></div>;

/** The last page, turned with a finger from right to left. */
function LastPage({ onShut }: { onShut: () => void }) {
  const [shutting, setShutting] = useState(false);
  const turn = (dx: number) => Math.min(1, Math.max(0, -dx / 240));
  const shut = () => { if (shutting) return; setShutting(true); setTimeout(onShut, matchMedia("(prefers-reduced-motion: reduce)").matches ? 0 : 430); };
  const drag = useDrag(({ dx }) => { if (turn(dx) <= 0.35) return false; shut(); return true; });
  const turned = shutting ? 1 : turn(drag.dx);
  const side = "absolute inset-0 block size-full backface-hidden";
  return (
    <div className="relative aspect-[330/240] w-full [perspective:1100px]">
      <svg viewBox="0 0 330 240" role="img" aria-label={t("ritual.open")} className="absolute inset-0 size-full">
        <path d="M8 26h314v202H8z" fill="var(--orange)" /><path d="M16 18c50-10 110-8 149 10v190c-39-18-99-20-149-10z" fill="#fff6ee" /><path d="M314 18c-50-10-110-8-149 10v190c39-18 99-20 149-10z" fill="var(--pink)" />
        <path fill="#b9a79c" d="M36 48h106v5H36zM36 64h98v5H36zM36 80h110v5H36zM36 96h84v5H36zM36 120h108v5H36zM36 136h92v5H36zM36 152h104v5H36zM36 168h60v5H36z" />
      </svg>
      <button type="button" aria-label={t("ritual.pageLabel")} {...drag.handlers} onKeyDown={(e) => { if (e.key === "Enter" || e.key === " " || e.key === "ArrowLeft") { e.preventDefault(); shut(); } }}
        className={cn("absolute top-0 left-1/2 h-full w-1/2 touch-pan-y select-none transform-3d", drag.dragging ? "cursor-grabbing" : "cursor-grab")}
        style={{ transformOrigin: "0 50%", transform: `rotateY(${-7 - 173 * turned}deg)`, transition: drag.dragging ? "none" : "transform 420ms cubic-bezier(0.35, 0.1, 0.3, 1)" }}>
        <svg viewBox="165 0 165 240" aria-hidden className={side}>
          <path d="M314 18c-50-10-110-8-149 10v190c33-15 78-19 117-14l32-32z" fill="#ffe9dc" /><path d="M314 172l-32 32v-32z" fill="var(--mint)" /><path d="M165 28v190" stroke="#d9b9a6" strokeWidth="3" />
          <path fill="#b9a79c" d="M188 48h106v5H188zM188 64h90v5H188zM188 80h44v5H188z" /><text x="238" y="142" textAnchor="middle" fontSize="25" fontWeight="700" fill="var(--dark)" style={{ fontFamily: "var(--font-sans)" }}>{t("ritual.end")}</text>
        </svg>
        <svg viewBox="165 0 165 240" aria-hidden className={side} style={{ transform: "rotateY(180deg)" }}><path transform="translate(495 0) scale(-1 1)" d="M314 18c-50-10-110-8-149 10v190c39-18 99-20 149-10z" fill="#f3d9c9" /></svg>
      </button>
    </div>
  );
}

/** How long it took, in the words one would use. */
export function timeTogether(days: number): string {
  if (days <= 1) return t("ritual.time.today");
  if (days < 7) return t("ritual.time.days", { n: upper(inWords(days)) });
  const weeks = Math.round(days / 7);
  if (weeks === 1) return t("ritual.time.week");
  if (weeks < 9) return t("ritual.time.weeks", { n: upper(inWords(weeks)) });
  return t("ritual.time.months", { n: upper(inWords(Math.round(days / 30.4))) });
}

function LookBack({ ending, chapters, title }: { ending: Ending; chapters: number | null; title: (s: string) => ReactNode }) {
  const { from, to, unit, counts, hidden } = ending;
  const days = from ? Math.round((Date.parse(to) - Date.parse(from)) / 86_400_000) + 1 : 0;
  const most = Math.max(1, ...counts);
  const last = counts.at(-1) ?? 0;
  return (
    <>
      {title(from ? t("ritual.together", { time: timeTogether(days) }) : t("ritual.hidden"))}
      {from && counts.length > 1 && <div>
        <div role="img" aria-label={t(unit === "day" ? "ritual.bars.day" : "ritual.bars.week", { n: counts.length })} className="flex h-26 items-end gap-1 border-b-3 border-foreground">
          {counts.map((n, i) => <div key={i} className="flex-1 rounded-t-[2px]" style={{ height: `${n ? Math.max(8, (n / most) * 100) : 4}%`, background: !n ? "var(--empty)" : i === counts.length - 1 ? "var(--orange)" : "var(--bars)" }} />)}
        </div>
        <div className="mt-1.5 flex justify-between gap-3 text-[0.9375rem]"><span>{dayMonth(from)}</span>{last > 0 && unit === "day" && <b>{t("ritual.lastDay", { n: chapters ? tn("ritual.chapters", last, { count: inWords(last) }) : `${last} %` })}</b>}</div>
      </div>}
      {hidden.length > 0 && <div className="flex flex-col gap-2.5">
        {from && <h2 className="subheading mt-1">{t("ritual.hidden")}</h2>}
        {hidden.map((h, i) => <div key={i} className="grid grid-cols-[62px_minmax(0,1fr)] items-start gap-2.5 bg-pink px-3.5 py-3 text-dark"><b className="pt-0.5 text-[0.9375rem]">{chapters ? upper(`${t("slips.chapter")} ${h.pos}`) : `${h.pos} %`}</b><span className="text-lg leading-tight">{h.text}</span></div>)}
      </div>}
    </>
  );
}

/** The book lies below the shelf until it is dragged, or helped, to its place. */
function Shelf({ page, rating, ending, onLeave, title }: { page: BookPage; rating: number; ending: Ending | undefined; onLeave: (to: string) => void; title: (s: string) => ReactNode }) {
  const { book } = page;
  const DOWN = 252;
  const [placed, setPlaced] = useState(false);
  const [near, setNear] = useState(false);
  // The book is seen landing on the shelf before the whole year's takes its place.
  const [landed, setLanded] = useState(false);
  useEffect(() => { if (!placed) return; const timer = setTimeout(() => setLanded(true), matchMedia("(prefers-reduced-motion: reduce)").matches ? 0 : 1100); return () => clearTimeout(timer); }, [placed]);
  const away = (p: { dx: number; dy: number }) => Math.hypot(p.dx, DOWN + p.dy);
  const drag = useDrag((p) => { setNear(false); if (placed || away(p) >= 70) return false; setPlaced(true); return true; }, (p) => setNear(away(p) < 70));
  const x = placed ? 0 : drag.dx;
  const y = placed ? 0 : DOWN + drag.dy;
  const tilt = placed ? 0 : -9 * Math.min(1, Math.hypot(x, y) / DOWN);
  const people = ending?.opened.people ?? [];
  return (
    <>
      <div className="flex flex-1 flex-col gap-4.5">
        <div role="status">{title(t(placed ? "ritual.there" : "ritual.shelve"))}</div>
        {landed && ending?.year ? <InTheYear year={ending.year} /> : <div className="flex min-h-[266px] flex-col justify-end pt-6.5">
          <BooksBeside titles={ending?.shelf ?? []}>
            <div className="relative z-10 h-[206px] w-[54px] shrink-0">
              {!placed && <span aria-hidden className={cn("absolute inset-0 rounded-t-[3px] border-2 border-b-0 border-dashed border-mint", near && "bg-pink")} />}
              <button type="button" aria-label={t("ritual.bookLabel", { title: book.title })} disabled={placed} {...drag.handlers} onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); setPlaced(true); } }}
                className={cn("absolute inset-0 touch-none select-none", !placed && (drag.dragging ? "cursor-grabbing" : "cursor-grab"))}
                style={{ transform: `translate(${x}px, ${y}px) rotate(${tilt}deg)`, transition: drag.dragging ? "none" : SPRING }}><BigSpine title={book.title} rating={rating} /></button>
            </div>
          </BooksBeside>
        </div>}
        {placed && ending?.next && <NextPart next={ending.next} />}
        {placed && !!ending?.opened.count && <div className="flex items-center gap-3"><span className="flex">{people.slice(0, 3).map((p) => <span key={p.id} className="-mr-2 flex"><Face person={p} size={38} /></span>)}</span><p className="ml-2 text-lg leading-tight"><b>{t("log.opened")}</b> {openedText(ending.opened)}</p></div>}
      </div>
      <div className="flex flex-col gap-1">
        {placed ? <>
          <button type="button" className="pill pill-pink" onClick={() => onLeave(`/bok/${book.id}`)}>{t(ending?.opened.count ? "ritual.readEnd" : "log.toBook")}</button>
          <button type="button" className="quiet" onClick={() => onLeave(`/bok/${book.id}/tank`)}>{t("think.practise")}</button>
          <button type="button" className="quiet" onClick={() => onLeave("/")}>{t("ritual.stay")}</button>
        </> : <>
          <p className="mb-1.5 text-center text-lg">{t("ritual.dragBook")}</p>
          <button type="button" className="quiet" onClick={() => setPlaced(true)}>{t("ritual.shelveIt")}</button>
        </>}
      </div>
    </>
  );
}
