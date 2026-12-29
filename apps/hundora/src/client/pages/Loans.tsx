/** Paper books: "Finns hos mig", a book's loan card, handing it over by hand, and giving it away in the end. */
import { useState, type FormEvent } from "react";
import { Link, Navigate, useNavigate, useParams, useSearchParams } from "react-router-dom";
import { cn } from "@homelab/ui";
import type { BookPage, LoanCard, PaperBooks, Person } from "@/shared/api";
import { api, refresh, useAction, useQuery } from "../api";
import { useMe } from "../me";
import { inWords, list, shortDay, t, tn, todayIso, upper } from "../i18n";
import { Ask, Back, ErrorLine, Face, Fold, Moment, Screen, Switch, Waiting } from "../ui/kit";
import { Card, holderOf, PersonFace, personName } from "../ui/loans";
import { Cover } from "../ui/Cover";
import { titleSize } from "../ui/cover";
import { RoundStamp } from "../ui/stamps";
import { useDrag } from "../ui/drag";
import { BookSearch } from "./Search";

export function PaperPage() {
  const { data, error } = useQuery<PaperBooks>("/loans");
  const { run, busy, error: failed } = useAction();
  if (!data) return <Waiting error={error} />;
  const { here, away, clubs } = data;
  const who = (people: Person[]) => (!people.length ? t("loan.alone") : people.length <= 4 ? list(people.map((p) => p.name)) : tn("loan.friends", people.length));
  return (
    <Screen>
      <section className="tone-green block-tone flex flex-col gap-3.5 px-5 pt-[calc(0.625rem+env(safe-area-inset-top))] pb-6.5">
        <Back />
        <h1 className="display text-[3.375rem]">{t("loan.title")}</h1>
        <p className="text-[1.0625rem]">{t("loan.text")}</p>
      </section>
      <section className="px-5 pt-1">
        {!here.length && !away.length && <p className="pt-4">{t("loan.none")}</p>}
        <ul>{here.map((c) => <Here key={c.id} card={c} />)}</ul>
        <Link to="/hos-mig/ny" className="pill pill-line mt-4.5">{t(here.length || away.length ? "loan.add" : "loan.addFirst")}</Link>
        {away.length > 0 && <><h2 className="heading mt-7">{t("loan.away")}</h2><ul>{away.map((c) => (
          <li key={c.id} className="border-b-2 border-border"><Link to={`/lanekort/${c.id}`} className="grid grid-cols-[56px_minmax(0,1fr)] items-center gap-4 py-3"><Cover book={c.book} className="w-14" /><span><b className="block text-lg leading-tight">{c.book.title}</b><span className="mt-1.5 flex items-center gap-2"><PersonFace person={holderOf(c)} size={26} />{personName(holderOf(c))}</span></span></Link></li>))}</ul></>}
      </section>
      <section className="tone-pink block-tone mt-7 flex flex-col gap-3 px-5 py-5.5">
        <h2 className="text-[1.625rem] leading-[1.05] font-bold tracking-[-0.03em]">{t("loan.who")}</h2>
        <p>{t("loan.whoText")}</p>
        {clubs.map((k) => <Switch key={k.id} label={k.name} text={who(k.people)} on={k.shown} disabled={busy} onFlip={() => void run(async () => { await api("PUT", `/clubs/${k.id}/loans`, { shown: !k.shown }); await refresh(); })} />)}
        <ErrorLine>{failed}</ErrorLine>
      </section>
    </Screen>
  );
}

/** A book at the reader's, with the one thing there is to do about it now. The rest is on its card. */
function Here({ card }: { card: LoanCard }) {
  const { book, mine, queue } = card;
  const small = "pill pill-small min-h-11.5";
  return (
    <li className="grid grid-cols-[76px_minmax(0,1fr)] gap-4 border-b-2 border-border py-4.5">
      <Link to={`/lanekort/${card.id}`} aria-label={`${t("loan.card")}, ${book.title}`}><Cover book={book} className="w-19" /></Link>
      <div className="flex flex-col items-start gap-1">
        <Link to={`/lanekort/${card.id}`} className="text-xl leading-[1.08] font-bold tracking-[-0.025em]">{book.title}</Link>
        <span className="flex items-center gap-2">{queue.length > 0 ? <><Face person={queue[0]} size={26} />{t("loan.next", { name: queue[0].name })}</> : t("loan.noNext")}</span>
        <div className="mt-auto pt-1.5">
          {mine?.status === "reading" ? <span className="text-muted-foreground">{t(book.chapters ? "loan.reading" : "loan.readingPercent", { n: mine.pos })}</span>
            : queue.length > 0 ? <Link to={`/lanekort/${card.id}/lamna`} className={cn(small, "pill-orange")}>{t("loan.hand")}</Link> : <Give card={card} className={cn(small, "pill-line")} />}
        </div>
      </div>
    </li>
  );
}

function Give({ card, className }: { card: LoanCard; className: string }) {
  const navigate = useNavigate();
  const { run, busy, error } = useAction();
  return <><button type="button" className={className} disabled={busy} onClick={() => void run(async () => { await api("PUT", `/loans/${card.id}/given`, { given: true }); await refresh(); navigate(`/lanekort/${card.id}`); })}>{t("loan.give")}</button><ErrorLine>{error}</ErrorLine></>;
}

/** A book one has: which, whether one bought it, and since when. */
export function AddPaper() {
  const [params, setParams] = useSearchParams();
  const id = params.get("bok");
  if (id) return <NewCard id={id} />;
  return (
    <Screen className="gap-5 px-5 pt-[calc(0.75rem+env(safe-area-inset-top))] pb-8">
      <div><Back /><h1 className="display mt-2 text-[2.875rem]">{t("loan.which")}</h1></div>
      <BookSearch onPick={(n) => setParams({ bok: String(n) }, { replace: true })} />
    </Screen>
  );
}

function NewCard({ id }: { id: string }) {
  const { data, error } = useQuery<BookPage>(`/books/${id}`);
  const [bought, setBought] = useState(true);
  const [since, setSince] = useState(todayIso());
  const navigate = useNavigate();
  const { run, busy, error: failed } = useAction();
  if (!data) return <Waiting error={error} />;
  const save = (e: FormEvent) => { e.preventDefault(); void run(async () => { const { id: card } = await api<{ id: number }>("POST", `/books/${id}/copy`, { bought, since: since || null }); await refresh(); navigate(`/lanekort/${card}`, { replace: true }); }); };
  return (
    <Moment tone="tone-apricot">
      <Back />
      <div className="grid grid-cols-[104px_minmax(0,1fr)] items-end gap-4.5"><Cover book={data.book} className="w-26" /><div><h1 lang="sv" className="display" style={{ fontSize: titleSize(data.book.title, 38) }}>{data.book.title}</h1><p className="mt-2">{data.book.author}</p></div></div>
      <form onSubmit={save} className="flex flex-1 flex-col gap-5">
        <Switch label={t("loan.bought")} text={t(bought ? "loan.boughtText" : "loan.notBoughtText")} on={bought} onFlip={() => setBought(!bought)} />
        <div className="flex flex-col items-start gap-1.5">
          <label className="flex w-full flex-col gap-1.5">{t("loan.since")}<input type="date" className="box" max={todayIso()} value={since} onChange={(e) => setSince(e.target.value)} /></label>
          {/* The iPhone's own "Reset" puts the last day back. */}
          {since && <button type="button" className="quiet" onClick={() => setSince("")}>{t("loan.noDay")}</button>}
        </div>
        <div className="mt-auto flex flex-col gap-2"><ErrorLine>{failed}</ErrorLine><button className="pill" disabled={busy}>{t("loan.make")}</button></div>
      </form>
    </Moment>
  );
}

export function CardPage() {
  const { id = "" } = useParams();
  const { data: card, error } = useQuery<LoanCard>(`/loans/${id}`);
  const me = useMe().data!.me!;
  const navigate = useNavigate();
  const { run, busy, error: failed } = useAction();
  if (!card) return <Waiting error={error} />;
  if (card.givenOn) return <Given card={card} />;
  const other = card.own ? holderOf(card) : card.owner;
  const { book } = card;
  return (
    <Screen>
      <section className="tone-apricot block-tone relative flex flex-1 flex-col gap-4.5 px-5 pt-[calc(0.625rem+env(safe-area-inset-top))] pb-7 [--tone-fold:light-dark(#fff0d6,#7a5a2a)]">
        <Fold size={76} />
        <Back />
        <div className="grid grid-cols-[104px_minmax(0,1fr)] items-end gap-4.5"><Link to={`/bok/${book.id}`}><Cover book={book} className="w-26" /></Link><div><h1 lang="sv" className="display" style={{ fontSize: titleSize(book.title, 38) }}>{book.title}</h1><p className="mt-2">{book.author}</p></div></div>
        <Card card={card} />
        <p className="text-[0.9375rem]">{card.clubs.length ? t("loan.seenBy", { clubs: list(card.clubs) }) : other && other.id !== me.id ? t("loan.seenByTwo", { name: other.name }) : t("loan.seenByMe")} {card.mayTake && t("loan.inHand")}</p>
        <ErrorLine>{failed}</ErrorLine>
        <div className="flex flex-col gap-2">
          {card.here && <><Link to={`/lanekort/${id}/lamna`} className="pill">{t("loan.hand")}</Link><Give card={card} className="pill pill-line" /></>}
          {card.mayTake && <button type="button" className="pill pill-line" disabled={busy} onClick={() => void run(async () => { await api("POST", `/loans/${id}/hand`, { to: me.id }); await refresh(); })}>{t("loan.come")}</button>}
          <div className="flex flex-wrap justify-center gap-x-5.5">
            {card.undo !== null && <button type="button" className="quiet" disabled={busy} onClick={() => void run(async () => { await api("DELETE", `/loans/${id}/hand/${card.undo}`); await refresh(); })}>{t("loan.wrong")}</button>}
            {card.own && !card.clubs.length && <Link to="/hos-mig" className="quiet">{t("loan.choose")}</Link>}
            {card.own && <Ask label={t("loan.remove")} title={t("loan.remove")} text={t("loan.removeText")} yes={t("loan.remove")} onYes={async () => { await api("DELETE", `/loans/${id}`); navigate("/hos-mig", { replace: true }); await refresh(); }} />}
          </div>
        </div>
      </section>
    </Screen>
  );
}

/** The end of the card: stamped, with what the book has been good for. */
function Given({ card }: { card: LoanCard }) {
  const { run, busy, error } = useAction();
  const did = [card.lines[0]?.bought && t("loan.once"), card.read > 0 && t("loan.readBy", { n: inWords(card.read) })].filter(Boolean).join(", ");
  return (
    <Moment tone="tone-green" className="gap-4.5">
      <Back />
      <h1 className="display text-[3.5rem]">{t("loan.thanks")}</h1>
      <p className="text-[1.1875rem] leading-snug">{did && `${upper(did)}. `}{t("loan.others")}</p>
      <div className="relative mb-6">
        <Card card={card} title><div className="h-26" /></Card>
        <div className="absolute right-6.5 -bottom-5.5"><RoundStamp text={t("loan.gave", { date: shortDay(card.givenOn!) })} size={142} tilt={-11} color="var(--stamp-red)" landing /></div>
      </div>
      {card.year && <div className="mt-auto border-t-2 border-mint pt-3.5"><b className="text-[1.625rem] leading-[1.1] tracking-[-0.03em]">{[tn("loan.yearBooks", card.year.copies), card.year.reads > 0 && tn("loan.yearReads", card.year.reads)].filter(Boolean).join(", ")}</b><p className="mt-0.75">{t("loan.thisYear", { club: card.year.club })}</p></div>}
      <div className={cn("flex flex-col gap-1", !card.year && "mt-auto")}>
        <ErrorLine>{error}</ErrorLine>
        <Link to="/hos-mig" replace className="pill pill-pink">{t("loan.back")}</Link>
        {(card.own || card.here) && <button type="button" className="quiet" disabled={busy} onClick={() => void run(async () => { await api("PUT", `/loans/${card.id}/given`, { given: false }); await refresh(); })}>{t("loan.kept")}</button>}
      </div>
    </Moment>
  );
}

export function HandOver() {
  const { id = "" } = useParams();
  const { data, error } = useQuery<LoanCard>(`/loans/${id}`);
  // Whoever gives a book back to somebody who has left the club doesn't see the card any longer, but should see it land.
  const [first, setFirst] = useState<LoanCard | null>(null);
  const [to, setTo] = useState<Person | null>(null);
  const [picking, setPicking] = useState(false);
  if (data && !first) setFirst(data);
  const start = first ?? data;
  if (!start || (error && !to)) return <Waiting error={error} />;
  // Opened when it is somewhere else already: the card says where.
  if (!start.here) return <Navigate to={`/lanekort/${id}`} replace />;
  const next = to ?? (picking ? null : start.queue[0] ?? null);
  if (next) return <Handing key={next.id} card={data} book={start.book} id={start.id} to={next} onOther={start.circle.length > 1 ? () => { setTo(null); setPicking(true); } : undefined} onGiven={() => setTo(next)} />;
  return (
    <Moment tone="tone-orange">
      <Back />
      <h1 className="display text-[2.875rem]">{t("loan.toWhom")}</h1>
      {start.circle.length ? <ul className="flex flex-col">{start.circle.map((p) => (
        <li key={p.id}><button type="button" onClick={() => setTo(p)} className="flex min-h-16 w-full items-center gap-3.5 border-b-2 border-tone-ink/30 text-left text-lg font-bold"><Face person={p} size={40} />{p.name}</button></li>))}</ul>
        : <><p className="text-lg">{t("loan.nobody")}</p><Link to="/hos-mig" className="pill mt-auto">{t("loan.choose")}</Link></>}
    </Moment>
  );
}

/** How far below its new place the book lies, and how near it has to be let go. */
const DOWN = 270;
const NEAR = 90;
function Handing({ card, book, id, to, onOther, onGiven }: { card: LoanCard | undefined; book: LoanCard["book"]; id: number; to: Person; onOther?: () => void; onGiven: () => void }) {
  const [given, setGiven] = useState(false);
  const [near, setNear] = useState(false);
  const { run, busy, error } = useAction();
  const navigate = useNavigate();
  const give = () => { if (given || busy) return; setGiven(true); onGiven(); void run(async () => { await api("POST", `/loans/${id}/hand`, { to: to.id }); await refresh(); }).then((ok) => { if (!ok) setGiven(false); }); };
  const back = () => void run(async () => { await api("DELETE", `/loans/${id}/hand/${card!.undo}`); await refresh(); }).then((ok) => { if (ok) setGiven(false); });
  const away = (p: { dx: number; dy: number }) => Math.hypot(p.dx, DOWN + p.dy);
  const drag = useDrag((p) => { setNear(false); if (given || away(p) >= NEAR) return false; give(); return true; }, (p) => setNear(away(p) < NEAR));
  const [x, y] = given ? [0, 0] : [drag.dx, DOWN + drag.dy];
  const landed = given && !busy;
  return (
    <Moment tone="tone-orange" className="gap-3">
      <Back />
      <h1 role="status" className="display text-[2.875rem]">{t(given ? "loan.has" : "loan.to", { name: to.name })}</h1>
      <div className={cn("relative flex-1", !given && "min-h-[474px]")}>
        <div className={cn("mx-auto flex h-[201px] w-[134px] flex-col items-center justify-center gap-2 rounded-[3px_6px_6px_3px] border-[2.5px] border-dashed border-current", near && "bg-pink text-dark")}><Face person={to} size={58} /><b>{to.name}</b></div>
        <button type="button" disabled={given} aria-label={t("loan.dragLabel", { title: book.title, name: to.name })} {...drag.handlers} onKeyDown={(e) => { if (e.key === "Enter" || e.key === " " || e.key === "ArrowUp") { e.preventDefault(); give(); } }}
          className={cn("absolute top-[3px] left-1/2 z-10 -ml-[65px] w-[130px] touch-none select-none [&_img]:pointer-events-none", !given && (drag.dragging ? "cursor-grabbing" : "cursor-grab"))}
          style={{ transform: `translate(${x}px, ${y}px) rotate(${given ? 0 : -7 * Math.min(1, Math.hypot(x, y) / DOWN)}deg)`, transition: drag.dragging ? "none" : "transform 450ms cubic-bezier(0.3, 1.35, 0.5, 1)" }}><Cover book={book} className="w-[130px] outline-2 outline-tone-ink" /></button>
        {landed && card && <div className="mt-8 flex flex-col gap-3"><Card card={card} queue={false} />{card.undo !== null && <button type="button" className="quiet self-center" onClick={back}>{t("loan.takeBack")}</button>}</div>}
      </div>
      <ErrorLine>{error}</ErrorLine>
      {given ? <button type="button" className="pill" disabled={busy} onClick={() => navigate("/hos-mig", { replace: true })}>{t("common.done")}</button>
        : <div className="flex flex-col items-center"><p>{t("loan.drag", { name: to.name })}</p><div className="flex flex-wrap justify-center gap-x-5.5"><button type="button" className="quiet" disabled={busy} onClick={give}>{t("loan.do")}</button>{onOther && <button type="button" className="quiet" onClick={onOther}>{t("loan.toOther")}</button>}</div></div>}
    </Moment>
  );
}
