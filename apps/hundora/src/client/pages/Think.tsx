/**
 * Thinking a book through before writing about it: what one recognises, whether the book follows it, what one thinks and
 * why. Then what others have noticed, never before, and a draft in one's own words. All of it can be left at any time.
 */
import { useEffect, useRef, useState, type ReactNode } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { cn } from "@homelab/ui";
import { LONGER_MAX, THOUGHT_MAX, type BookPage, type Fact, type Thinking, type Thoughts, type Trope } from "@/shared/api";
import { api, refresh, useAction, useQuery } from "../api";
import { locale, nameOf, t, tn } from "../i18n";
import { useMe } from "../me";
import { Spoils } from "../ui/closing";
import { useDrag } from "../ui/drag";
import { calm, useGrip } from "../ui/grip";
import { ErrorLine, Face, Moment, Waiting } from "../ui/kit";
import { tooLong } from "../ui/longer";
import { dealFor, draftOf, HAND } from "../ui/think";

const COLORS = ["#ff6a2b", "#ffb5d0", "#8fd0b4", "#ffd9a0", "#c9dcf2"];
const colorOf = (cards: Trope[], trope: Trope) => COLORS[cards.indexOf(trope) % COLORS.length];
type Step = "cards" | "turn" | "say" | "facts" | "draft" | "laid";
const NONE: Thoughts = { seen: [], felt: "", because: "", example: "", text: "", spoils: false };
const H1 = "display text-[2.625rem] text-balance outline-none";
const inOwn = (x: { sv: string; en: string }) => (locale.startsWith("sv") ? x.sv : x.en);

export function ThinkPage() {
  const { id = "" } = useParams();
  const { data: page, error } = useQuery<BookPage>(`/books/${id}`);
  const closed = page?.mine?.status === "finished" || page?.mine?.status === "given_up";
  const { data: thinking, error: failed } = useQuery<Thinking>(closed ? `/books/${id}/thinking` : null);
  if (page && !closed) return <Moment tone="tone-page"><Link to={`/bok/${id}`} className="quiet">{t("log.toBook")}</Link></Moment>;
  if (!page || !thinking) return <Waiting error={error ?? failed} />;
  return <Steps page={page} thinking={thinking} />;
}

function Steps({ page, thinking }: { page: BookPage; thinking: Thinking }) {
  const { book, mine } = page;
  const navigate = useNavigate();
  const { run, busy, error } = useAction();
  const [facts] = useState(thinking.facts);
  const [cards] = useState(() => dealFor(book.id, facts));
  const [now, setNow] = useState<Thoughts>(thinking.mine ?? NONE);
  const [step, setStep] = useState<Step>(thinking.mine ? "draft" : "cards");
  const [at, setAt] = useState(0);
  // The draft follows what is said until somebody writes in it.
  const [made, setMade] = useState(() => (thinking.mine ? draftOf(book.title, thinking.mine) : ""));
  /** What stood on the book's page before, to be put back. */
  const [before, setBefore] = useState<{ longer: string | null; longerSpoils: boolean } | null>(null);
  const top = useRef<HTMLHeadingElement>(null);
  useEffect(() => { scrollTo(0, 0); top.current?.focus({ preventScroll: true }); }, [step]);
  const back = `/bok/${book.id}`;
  const keep = (what: Thoughts) => api("PUT", `/books/${book.id}/thinking`, what);
  const go = (to: Step, what = now) => { setNow(what); setStep(to); void run(() => keep(what)); };
  const toDraft = () => {
    const fresh = draftOf(book.title, now);
    const own = mine?.longer && !now.text ? `${mine.longer}\n\n${fresh}` : fresh;
    setMade(fresh);
    go("draft", !now.text || now.text === made ? { ...now, text: own.trim() } : now);
  };
  const pick = (trope: Trope, saw: boolean) => {
    const seen = saw ? [...now.seen.filter((s) => s.trope !== trope), { trope, turned: false }] : now.seen.filter((s) => s.trope !== trope);
    const what = { ...now, seen };
    setNow(what);
    setAt(at + 1);
    if (at + 1 >= cards.length || (at + 1) % HAND === 0) go(seen.length ? "turn" : "say", what);
  };
  const lay = () => {
    if (busy || tooLong(now.text) || !now.text.trim()) return;
    const was = { longer: mine?.longer ?? null, longerSpoils: mine?.longerSpoils ?? false };
    setBefore(was);
    setStep("laid");
    void run(async () => { await keep(now); await api("PATCH", `/books/${book.id}/reading`, { longer: now.text, longerSpoils: now.spoils }); await refresh(); }).then((ok) => { if (!ok) setStep("draft"); });
  };
  const takeBack = () => { setStep("draft"); if (before) void run(async () => { await api("PATCH", `/books/${book.id}/reading`, before); await refresh(); }); };
  const leave = () => void run(async () => { if (step !== "laid" && (now.seen.length || now.felt || now.because || now.example || now.text)) await keep(now); await refresh(); navigate(back, { replace: true }); });
  const over = () => void run(async () => { await api("DELETE", `/books/${book.id}/thinking`); setNow(NONE); setMade(""); setAt(0); setStep("cards"); });

  const order: Step[] = ["cards", "turn", "say", ...(facts.length ? ["facts" as const] : [])];
  const head = <div className="flex min-h-12 items-center justify-between gap-3">
    {order.includes(step) ? <span role="img" aria-label={t("think.step", { n: order.indexOf(step) + 1, total: order.length })} className="flex gap-1.5">{order.map((s, i) => <i key={s} className={cn("h-2.5 rounded-full bg-current", s === step ? "w-6.5" : "w-2.5", i > order.indexOf(step) && "opacity-25")} />)}</span> : <span />}
    <button type="button" className="quiet" onClick={leave}>{t("think.leave")}</button></div>;
  const title = (text: string) => <h1 ref={top} tabIndex={-1} className={H1}>{text}</h1>;
  const foot = (children: ReactNode) => <div className="mt-auto pt-4"><ErrorLine>{error}</ErrorLine><div className="flex flex-wrap justify-between gap-x-5">{children}</div></div>;
  const link = (label: string, onGo: () => void, off = false) => <button type="button" className="quiet" disabled={off} onClick={onGo}>{label}</button>;

  if (step === "cards") return (
    <Moment tone="tone-apricot" className="gap-3">{head}{title(t("think.cards"))}
      <p className="text-[1.0625rem] leading-snug">{t("think.cardsText", { title: book.title })}</p>
      <Card key={cards[at]} trope={cards[at]} color={colorOf(cards, cards[at])} count={t("think.of", { n: (at % HAND) + 1, total: Math.min(HAND, cards.length - at + (at % HAND)) })} onPick={(saw) => pick(cards[at], saw)} />
      <div className="mt-auto pt-3">{link(t("think.enough"), () => go(now.seen.length ? "turn" : "say"))}</div>
      <div aria-hidden className="relative -mx-5 -mb-[calc(1.125rem+env(safe-area-inset-bottom))] flex min-h-22 items-center bg-pink px-5 pb-[env(safe-area-inset-bottom)] text-dark">
        {now.seen.slice(0, 9).map((s, i) => <i key={s.trope} className="absolute bottom-[calc(100%-8px)] w-6.5" style={{ left: 20 + i * 38, height: 30 + ((i * 13) % 17), background: colorOf(cards, s.trope) }} />)}
        <b className="truncate text-[2.125rem] tracking-[-0.05em]">{book.title}</b></div>
    </Moment>
  );

  if (step === "turn") return (
    <Moment tone="tone-mist" className="gap-3">{head}{title(t("think.turn"))}
      <p className="text-[1.0625rem]">{t("think.turnText")}</p>
      <ul className="flex flex-col gap-4 pt-1">{now.seen.map((s) => {
        const [name, what] = [t(`trope.${s.trope}`), t(s.turned ? "think.turned" : "think.follows")];
        return <li key={s.trope}><button type="button" aria-label={t("think.turnCard", { name, what })} onClick={() => setNow({ ...now, seen: now.seen.map((x) => (x.trope === s.trope ? { ...x, turned: !x.turned } : x)) })} className="block w-full text-left">
          <span className="flex min-h-21 items-end px-4.5 py-4 text-dark transition-transform duration-500 ease-[cubic-bezier(0.4,0.1,0.2,1)]" style={{ background: colorOf(cards, s.trope), transform: `rotate(${s.turned ? 180 : 0}deg)` }}><b className="text-[1.875rem] leading-[0.95] tracking-[-0.045em]">{name}</b></span>
          <b className="mt-1.5 block text-[1.0625rem]">{what}</b></button></li>;
      })}</ul>
      {foot(<>{link(t("think.on"), () => go("say"))}{at < cards.length && link(t("think.more"), () => go("cards"))}</>)}
    </Moment>
  );

  if (step === "say") {
    const part = (key: "felt" | "because" | "example") => <label className="block"><b className="text-[1.625rem] tracking-[-0.035em]">{t(`think.${key}`)}</b><textarea rows={2} maxLength={THOUGHT_MAX} value={now[key]} onChange={(e) => setNow({ ...now, [key]: e.target.value.replace(/\n/g, " ") })} placeholder={t(`think.${key}Hint`)} className="mt-0.5 block w-full resize-none rounded-none border-0 border-b-3 border-orange bg-transparent py-1.5 text-xl! leading-snug outline-none [field-sizing:content] placeholder:text-current placeholder:opacity-70 focus-visible:border-current" /></label>;
    return (
      <Moment tone="tone-paper" className="gap-4">{head}{title(t("think.say"))}
        <p className="-mt-1 text-[1.0625rem] leading-snug">{t("think.sayText")}</p>
        {part("felt")}{part("because")}{part("example")}
        {foot(<>{facts.length > 0 && link(t("think.seeFacts"), () => go("facts"))}{link(t("think.toDraft"), toDraft)}</>)}
      </Moment>
    );
  }

  if (step === "facts") return (
    <Moment tone="tone-reading" className="gap-4">{head}{title(t("think.facts"))}
      <p className="-mt-1 text-[1.0625rem] leading-snug">{t("think.factsText")}</p>
      {facts.map((f, i) => <FactCard key={i} fact={f} tilt={i % 2 ? 0.7 : -0.8} color={f.trope ? colorOf(cards, f.trope) : "#ffe07a"} said={f.trope ? now.seen.find((s) => s.trope === f.trope) ?? null : undefined} />)}
      {foot(link(t("think.toDraft"), toDraft))}
    </Moment>
  );

  return <Draft page={page} now={now} laid={step === "laid"} head={head} title={title} onText={(text) => setNow({ ...now, text })} onSpoils={(spoils) => setNow({ ...now, spoils })} onLay={lay}
    foot={foot(step === "laid" ? <>{link(t("think.change"), takeBack, busy)}{link(t("think.done"), leave, busy)}</> : <>{link(t("think.layIt"), lay, busy || !now.text.trim() || tooLong(now.text))}{link(t("think.keep"), leave, busy)}{link(t("think.over"), over, busy)}</>)} />;
}

/** One device on a card, dragged to one side or the other. */
function Card({ trope, color, count, onPick }: { trope: Trope; color: string; count: string; onPick: (saw: boolean) => void }) {
  const [gone, setGone] = useState<boolean | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  useEffect(() => () => clearTimeout(timer.current), []);
  const send = (saw: boolean) => { if (gone !== null) return; setGone(saw); timer.current = setTimeout(() => onPick(saw), calm() ? 0 : 300); };
  const grip = useGrip({ onDrop: ({ dx }) => { if (Math.abs(dx) > 85) send(dx > 0); }, onTap: () => {} });
  const x = gone !== null ? (gone ? 460 : -460) : grip.held ? grip.dx : 0;
  const y = grip.held ? grip.dy : 0;
  const [name, what] = [t(`trope.${trope}`), t(`trope.${trope}.what`)];
  const mark = "absolute top-5 border-3 border-dark px-2.5 py-0.5 text-xl font-bold transition-opacity";
  return <>
    <div className="relative mx-3 mt-3 h-66 shrink-0">
      <span aria-hidden className="absolute inset-0 rotate-3 bg-[#fff6ee]" /><span aria-hidden className="absolute inset-0 -rotate-2 bg-[#e8d5c8]" />
      <button type="button" aria-label={t("think.card", { name, what })} {...grip.props} onKeyDown={(e) => { const saw = { ArrowRight: true, ArrowLeft: false }[e.key]; if (saw !== undefined) { e.preventDefault(); send(saw); } }}
        className="absolute inset-0 flex cursor-grab touch-none flex-col justify-end p-5.5 text-left text-dark select-none [--ring:var(--dark)]" style={{ background: color, transform: `translate(${x}px, ${y}px) rotate(${x / 18}deg)`, transition: grip.held ? "none" : "transform 300ms cubic-bezier(0.3, 0.9, 0.4, 1)" }}>
        <span aria-hidden className={cn(mark, "left-5", x > 40 ? "opacity-100" : "opacity-0")}>{t("think.saw")}</span><span aria-hidden className={cn(mark, "right-5", x < -40 ? "opacity-100" : "opacity-0")}>{t("think.sawNot")}</span>
        <b className="text-[2.5rem] leading-[0.93] tracking-[-0.05em] [overflow-wrap:anywhere] hyphens-auto">{name}</b><span className="mt-3 text-lg leading-snug">{what}</span></button>
    </div>
    <div className="flex items-center justify-between pt-2"><button type="button" className="quiet" onClick={() => send(false)}>{t("think.sawNot")}</button><span aria-live="polite">{count}</span><button type="button" className="quiet" onClick={() => send(true)}>{t("think.saw")}</button></div>
  </>;
}

/** `said` is what the reader answered, null when they left the card, undefined when there was none. */
function FactCard({ fact: f, said, color, tilt }: { fact: Fact; said: Thoughts["seen"][number] | null | undefined; color: string; tilt: number }) {
  return (
    <article className="px-4.5 pt-4 pb-3 text-dark [--ring:var(--dark)]" style={{ background: color, transform: `rotate(${tilt}deg)` }}>
      <div className="flex items-baseline justify-between gap-2.5"><h2 className="text-[1.625rem] leading-none font-bold tracking-[-0.045em]">{f.title ? inOwn(f.title) : f.trope && t(`trope.${f.trope}`)}</h2><b className="shrink-0 border-2 border-dark px-2 text-sm">{t(`think.${f.sure}`)}</b></div>
      {said !== undefined && <p className="mt-1.5 text-[0.9375rem]">{t(said === null ? "think.youNot" : said.turned ? "think.youTurned" : "think.youFollows")}</p>}
      <p className="mt-2 text-[1.0625rem] leading-snug">{inOwn(f.text)}</p>
      {f.source && <a href={f.source.url} target="_blank" rel="noopener noreferrer" className="inline-flex min-h-11 items-center gap-1.5 font-bold underline underline-offset-3">{inOwn(f.source.name)}<span className="sr-only">, {t("reviews.newTab")}</span><svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.8" aria-hidden><path d="M9 5h10v10M19 5 6 18" /></svg></a>}
    </article>
  );
}

interface Other { key: string; name: string; face: ReactNode; text: string }
/** Friends first, then the others, then what critics wrote. Only what the reader may read on the book's page anyway. */
function othersOf(page: BookPage, me: number): Other[] {
  const said = page.verdicts.filter((v) => v.by.id !== me && v.line).map((v): Other => ({ key: `r${v.by.id}`, name: nameOf(v.by), face: <Face person={v.by} size={38} />, text: v.line! }));
  const critics = page.reviews.filter((r) => r.quote).map((r): Other => ({ key: `c${r.id}`, name: r.outlet, face: <span aria-hidden className="flex size-9.5 items-center justify-center rounded-full bg-green font-bold text-white">{r.outlet[0].toUpperCase()}</span>, text: r.quote! }));
  return [...said, ...critics].slice(0, 3);
}

/** The review and its empty place. What the others thought lies blurred until one's own is there. */
function Draft({ page, now, laid, head, title, foot, onText, onSpoils, onLay }: { page: BookPage; now: Thoughts; laid: boolean; head: ReactNode; title: (s: string) => ReactNode; foot: ReactNode; onText: (s: string) => void; onSpoils: (on: boolean) => void; onLay: () => void }) {
  const me = useMe().data!;
  const others = othersOf(page, me.me!.id);
  const place = useRef<HTMLLIElement>(null);
  const [over, setOver] = useState(false);
  const has = now.text.trim().length > 0 && !tooLong(now.text);
  /** Over its place, or pulled well down: on a small phone the place can be below the screen. */
  const there = (at: { y: number; dy: number }) => { const r = place.current?.getBoundingClientRect(); return has && (at.dy > 200 || (!!r && at.y > r.top - 40 && at.y < r.bottom + 40 && at.dy > 20)); };
  const drag = useDrag((at) => { setOver(false); if (!there(at)) return false; onLay(); return true; }, (at) => setOver(there(at)));
  const row = (o: Other) => <li key={o.key} aria-hidden={!laid} className={cn("grid grid-cols-[38px_minmax(0,1fr)] items-start gap-3 bg-[light-dark(#ffd3e3,#5e2e45)] px-3.5 py-3 transition-[filter] duration-600", !laid && "blur-[7px] select-none")}>{o.face}<span className="min-w-0"><b>{o.name}</b><span className="block leading-snug [overflow-wrap:anywhere]">{o.text}</span></span></li>;
  const mine = laid
    ? <li key="mine" className="-rotate-1 bg-paper px-4 py-3.5 text-paper-ink"><b>{t("think.you")}</b><span className="block text-lg leading-snug font-medium whitespace-pre-line [overflow-wrap:anywhere]">{now.text}</span></li>
    : <li key="place" ref={place} aria-hidden className={cn("flex min-h-23 items-center justify-center border-[2.5px] border-dashed border-current font-bold", over && "bg-mint text-dark")}>{t(over ? "think.drop" : "think.place")}</li>;
  return (
    <Moment tone="tone-pink" className="gap-3">{head}{title(t(!laid ? "think.draft" : others.length ? "think.now" : "think.lies"))}
      {!laid && <>
        <p className="text-[1.0625rem] leading-snug">{t(others.length ? "think.first" : "think.alone")}</p>
        <div className="relative z-10 mt-1 bg-paper text-paper-ink" style={{ transform: `translate(${drag.dx}px, ${drag.dy}px) rotate(-1deg)`, transition: drag.dragging ? "none" : "transform 350ms cubic-bezier(0.3, 1.3, 0.5, 1)" }}>
          <button type="button" aria-label={t("think.dragLabel")} {...drag.handlers} onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); onLay(); } }} className={cn("flex min-h-11.5 w-full touch-none items-center justify-between bg-orange px-4 font-bold text-dark select-none", drag.dragging ? "cursor-grabbing" : "cursor-grab")}><span>{t("think.drag")}</span><svg width="26" height="12" viewBox="0 0 26 12" aria-hidden><path d="M0 2h26M0 10h26" stroke="currentColor" strokeWidth="2.4" /></svg></button>
          <textarea aria-label={t("think.review")} value={now.text} rows={4} onChange={(e) => onText(e.target.value)} className="block max-h-[38vh] w-full resize-none border-0 bg-transparent px-4 pt-3.5 pb-4 text-[1.1875rem]! leading-snug font-medium outline-none [field-sizing:content]" />
        </div>
        {tooLong(now.text) && <p role="alert" className="font-bold">{t("longer.over", { n: now.text.trim().length - LONGER_MAX })}</p>}
        <Spoils on={now.spoils} onFlip={() => onSpoils(!now.spoils)} />
        {others.length > 0 && <p className="sr-only">{tn("think.blurred", others.length)}</p>}
      </>}
      <ul className="flex flex-col gap-2.25">{others.slice(0, 1).map(row)}{mine}{others.slice(1).map(row)}</ul>
      {laid && <div className="pt-2"><h2 className="text-xl font-bold tracking-[-0.02em]">{t(others.length ? "think.against" : "think.aloneAsk")}</h2><p className="mt-1 text-[1.0625rem] leading-snug">{t(others.length ? "think.againstText" : "think.aloneAskText")}</p></div>}
      {foot}
    </Moment>
  );
}
