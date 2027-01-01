/**
 * Reading by the clock. Nothing here is a big button: one opens the book, pulls the bookmark and folds the corner. A tap
 * does the same as a drag, and a line of text says how.
 */
import { useEffect, useRef, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { cn } from "@homelab/ui";
import { DAY_GOAL_MAX, type Place, type Today } from "@/shared/api";
import { api, refresh, useAction } from "../api";
import { dayMonth, locale, t, tn } from "../i18n";
import { BackIcon, ErrorLine, Switch, Waiting } from "../ui/kit";
import { Cover } from "../ui/Cover";
import { BellDialog, bellLine } from "../ui/bell";
import { calm, useGrip } from "../ui/grip";
import { closeKeyboard, keyboardGone } from "../ui/keyboard";
import { AskNumber } from "../ui/number";
import { aheadText, clockText, Corner, dayIn, DayPage, daysWith, RIBBON, useClock, useToday } from "../ui/today";

const FULL = "relative mx-auto flex min-h-dvh w-full max-w-[430px] flex-col overflow-hidden";
const TOP = "pt-[calc(0.75rem+env(safe-area-inset-top))]";
const BOTTOM = "pb-[calc(0.75rem+env(safe-area-inset-bottom))]";
const clamp = (n: number, least: number, most: number) => Math.max(least, Math.min(most, n));
const wait = (ms: number) => new Promise((r) => { setTimeout(r, calm() ? 0 : ms); });

export function ReadPage() {
  const { data, error } = useToday();
  const [folding, setFolding] = useState(false);
  const [minutes, setMinutes] = useState<number | null>(null);
  const [folded, setFolded] = useState<number | null>(null);
  if (!data) return <Waiting error={error} />;
  const ahead = folded === null ? undefined : data.reading.find((p) => p.book.id === folded);
  if (ahead?.ahead && !data.open) return <Ahead today={data} place={ahead} />;
  if (!data.open) return <Closed today={data} />;
  if (folding) return <Fold today={data} minutes={minutes} onMinutes={setMinutes} onFolded={setFolded} />;
  if (data.open.long) return <Asleep today={data} onDone={(m) => { setMinutes(m); setFolding(true); }} />;
  return <Clock today={data} onDone={() => setFolding(true)} />;
}

/** Where the ribbon ends for so many minutes. */
const LONGER = 2.6;
/** The book, shut, with its bookmark as long as the goal. */
function Closed({ today }: { today: Today }) {
  const navigate = useNavigate();
  const [at, setAt] = useState(0);
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState<number | null>(null);
  const { run, busy, error } = useAction();
  const goal = today.goal ?? { minutes: 30, days: [0, 1, 2, 3, 4, 5, 6], listens: true };
  const minutes = draft ?? goal.minutes;
  const place = today.reading[at % Math.max(1, today.reading.length)] as Place | undefined;
  const done = Math.floor(today.seconds / 60);
  const ahead = daysWith(today, place, minutes);
  const begin = () => {
    if (!place || open || busy) return;
    setOpen(true);
    void run(async () => { await Promise.all([api("POST", "/sitting", { bookId: place.book.id }), wait(720)]); await refresh(); }).then((ok) => { if (!ok) setOpen(false); });
  };
  const put = (n: number) => void run(async () => { await api("PUT", "/today/goal", { ...goal, minutes: n }); await refresh(); }).then(() => setDraft(null));
  const longer = (dy: number) => clamp(Math.round((goal.minutes + dy / LONGER) / 5) * 5, 5, 90);
  const ribbon = useGrip({ onMove: ({ dy }) => setDraft(longer(dy)), onDrop: ({ dy }) => { const n = longer(dy); setDraft(n); put(n); }, onTap: () => { const n = goal.minutes >= 60 ? 15 : goal.minutes + 15; setDraft(n); put(n); } });
  const cover = useGrip({ onDrop: ({ dx }) => { if (dx < -45) begin(); }, onTap: begin });
  const turned = open ? -165 : cover.held ? clamp(cover.dx * 0.9, -165, 0) : 0;
  return (
    <main className={cn(FULL, "tone-page block-tone", BOTTOM)}>
      <div className={cn("relative z-10 px-5", TOP)}><button type="button" aria-label={t("nav.back")} onClick={() => navigate("/")} className="-ml-1.5 flex size-11 items-center"><BackIcon /></button></div>
      {!place ? <div className="flex flex-1 flex-col items-start justify-center gap-3 px-5"><h1 className="display text-[2.875rem]">{t("today.none")}</h1><Link to="/sok" className="quiet">{t("home.find")}</Link><Link to="/dra" className="quiet">{t("draw.title")}</Link></div> : <>
        <div className="relative h-[34rem] shrink-0">
          <b aria-hidden className={cn("absolute -top-8 left-1 text-[20rem] leading-none tracking-[-0.09em]", done ? "text-big-pink" : "text-big-green")}>{done || minutes}</b>
          <button type="button" aria-label={t("today.openBook", { title: place.book.title })} {...cover.props} className="absolute top-24 left-[23%] z-10 w-[53%] -rotate-4 cursor-grab touch-none select-none [perspective:1100px] [&_img]:pointer-events-none">
            <span className="absolute inset-0 translate-x-1.25 translate-y-1 rounded-[3px_9px_9px_3px] bg-paper shadow-[inset_-3px_-3px_0_var(--paper-line)]" />
            <span className="relative block origin-left" style={{ transform: `rotateY(${turned}deg)`, transition: cover.held ? "none" : "transform 720ms cubic-bezier(0.4, 0.1, 0.3, 1)" }}><Cover book={place.book} className="w-full" /></span>
          </button>
          <button type="button" aria-label={`${t("today.ribbon")}: ${minutes}`} {...ribbon.props} className="absolute left-[56%] w-18 cursor-ns-resize touch-none select-none" style={{ top: "calc(6rem + min(53vw, 14.25rem) * 1.5 - 1rem)", height: 24 + minutes * LONGER, transition: ribbon.held ? "none" : "height 320ms cubic-bezier(0.3, 1.4, 0.5, 1)" }}><span className="absolute inset-y-0 left-3 w-12 bg-orange" style={{ clipPath: RIBBON(17) }} /></button>
          <div aria-live="polite" className="absolute left-5 w-[46%] leading-tight" style={{ top: "calc(6rem + min(53vw, 14.25rem) * 1.5 + 1.25rem)" }}>
            <b className="text-[1.375rem] tracking-[-0.03em]">{draft !== null ? t("today.aDay", { n: minutes }) : t("today.today", { n: done ? done : minutes })}</b>
            <p className="mt-1">{ahead !== null ? aheadText(today, ahead) : draft !== null ? t("today.letGo") : today.streak > 0 && tn("today.row", today.streak)}</p>
          </div>
        </div>
        <div className="mt-auto flex flex-col gap-1 px-5">
          <p className="text-[0.9375rem] text-muted-foreground">{t("today.pull")}</p>
          <ErrorLine>{error}</ErrorLine>
          <div className="flex flex-wrap gap-x-5"><button type="button" className="quiet" onClick={begin}>{t("today.open")}</button>{today.reading.length > 1 && <button type="button" className="quiet" onClick={() => setAt(at + 1)}>{t("today.other")}</button>}<Link to="/lasmal" className="quiet">{t("today.settings")}</Link></div>
        </div></>}
    </main>
  );
}

/** The bookmark comes down as time goes. The whole screen is what one taps, as one's eyes are in the book. */
function Clock({ today, onDone }: { today: Today; onDone: () => void }) {
  const open = today.open!;
  const clock = useClock(today);
  const seconds = today.seconds + clock;
  const [asking, setAsking] = useState(false);
  const bell = bellLine(today, clock, seconds);
  const goal = (today.goal?.minutes ?? 30) * 60;
  const running = open.since !== null;
  const [down, setDown] = useState(false);
  const { run, busy, error } = useAction();
  const flip = () => { if (!busy && !down) void run(async () => { await (running ? api("POST", "/sitting/pause") : api("POST", "/sitting", { bookId: open.place!.book.id })); await refresh(); }); };
  const finish = () => { if (down) return; setDown(true); void run(async () => { if (running) await api("POST", "/sitting/pause"); await Promise.all([refresh(), wait(520)]); }).then((ok) => { if (ok) onDone(); else setDown(false); }); };
  const grip = useGrip({ onDrop: ({ dy }) => { if (dy > 130) finish(); }, onTap: flip });
  const left = Math.ceil((goal - seconds) / 60);
  return (
    <main className={cn(FULL, "tone-reading block-tone")}>
      <button type="button" aria-label={t("today.clock", { time: clockText(seconds) })} {...grip.props} className="absolute inset-0 touch-none select-none focus-visible:-outline-offset-8">
        <span className={cn("absolute inset-x-0 bottom-0 h-40 bg-reading-end transition-opacity", grip.held ? "opacity-100" : "opacity-60")} />
        <span className="absolute top-0 left-1/2 w-50 -translate-x-1/2 bg-orange text-dark" style={{ clipPath: RIBBON(52), height: down ? "100%" : `calc(24% + ${Math.min(1, seconds / goal) * 46}% + ${grip.held ? Math.max(0, grip.dy) : 0}px)`, transition: grip.held ? "none" : "height 500ms cubic-bezier(0.3, 0.9, 0.4, 1)" }}>
          <b className="absolute inset-x-0 bottom-18 text-center text-[4rem] leading-none tracking-[-0.05em] tabular-nums">{clockText(seconds)}</b></span>
        {open.ring?.what === "timer" && clock < open.ring.at && !down && <span aria-hidden className="absolute left-[calc(50%+6.25rem)] flex h-7 w-19 -translate-y-1/2 items-center justify-center bg-pink pl-2.5 text-[0.9375rem] font-bold text-dark" style={{ top: `${24 + Math.min(1, (today.seconds + open.ring.at) / goal) * 46}%`, clipPath: "polygon(0 50%, 14px 0, 100% 0, 100% 100%, 14px 100%)" }}>{t("bell.flag")}</span>}
      </button>
      <div className={cn("pointer-events-none relative z-10 mt-auto flex flex-col items-center px-5 text-center leading-snug", BOTTOM)}>
        <p className="text-lg font-bold">{t(running ? "today.pauseHow" : "today.pausedHow")}</p>
        <p>{running ? bell ? <b>{bell}</b> : left > 0 ? tn("today.left", left) : t("today.reached") : t("today.pullDown")}</p>
        <ErrorLine>{error}</ErrorLine>
        <div className="pointer-events-auto flex flex-wrap justify-center gap-x-5.5">
          {open.place && <Link to={`/bok/${open.place.book.id}/lapp?las=1`} className="quiet">{t("today.slip")}</Link>}
          <button type="button" className="quiet" onClick={() => setAsking(true)}>{t(bell ? "bell.change" : "bell.go")}</button>
          <button type="button" className="quiet" onClick={finish}>{t("today.done")}</button>
        </div>
      </div>
      <BellDialog today={today} seconds={clock} total={seconds} open={asking} onClose={() => setAsking(false)} />
    </main>
  );
}

/** How long until the book is finished, and the bookmark to play with. A look ahead, and never something to be behind. */
function Ahead({ today, place }: { today: Today; place: Place }) {
  const navigate = useNavigate();
  const { run, busy, error } = useAction();
  const goal = today.goal!;
  const now = daysWith(today, place) ?? 0;
  const more = goal.minutes + 15;
  const [minutes, setMinutes] = useState(goal.minutes);
  const days = daysWith(today, place, minutes) ?? now;
  const faster = more <= 90 ? daysWith(today, place, more) : null;
  const longer = (dy: number) => clamp(Math.round((from.current + dy / LONGER) / 5) * 5, 5, 90);
  const from = useRef(minutes);
  const ribbon = useGrip({ onHold: () => { from.current = minutes; }, onMove: ({ dy }) => setMinutes(longer(dy)), onDrop: () => {}, onTap: () => setMinutes(minutes >= 90 ? 15 : Math.min(90, minutes + 15)) });
  const go = () => navigate("/", { replace: true });
  const set = () => void run(async () => { await api("PUT", "/today/goal", { ...goal, minutes }); await refresh(); go(); });
  return (
    <main className={cn(FULL, "tone-pink block-tone", BOTTOM)}>
      <button type="button" aria-label={`${t("today.ribbon")}: ${minutes}`} {...ribbon.props} className="absolute top-0 right-6 z-10 w-24 cursor-ns-resize touch-none select-none" style={{ height: `calc(env(safe-area-inset-top) + ${70 + minutes * LONGER}px)`, transition: ribbon.held ? "none" : "height 320ms cubic-bezier(0.3, 1.4, 0.5, 1)" }}>
        <span className="absolute inset-0 bg-orange text-dark" style={{ clipPath: RIBBON(24) }}><b className="absolute inset-x-0 bottom-8 text-center text-3xl leading-none tracking-[-0.04em]">{minutes}<span className="block text-sm tracking-normal">min</span></b></span>
      </button>
      <div className={cn("flex flex-1 flex-col px-5", TOP)}>
        <div aria-live="polite" className="mt-44">
          <h1 className="font-bold">{days ? <><span className="block text-[9rem] leading-[0.8] tracking-[-0.08em]">{days}</span><span className="display mt-4 block pr-28 text-[2.5rem]">{tn("ahead.days", days).replace(/^\S+ /, "")} {t("ahead.left", { title: place.book.title })}</span></>
            : <><span className="display block text-[4.5rem] first-letter:uppercase">{t("ahead.today")}</span><span className="display mt-3 block text-[2.5rem]">{t("ahead.leftToday", { title: place.book.title })}</span></>}</h1>
          <p className="mt-4 text-lg leading-snug">{days ? t("ahead.how", { n: minutes, day: dayMonth(dayIn(today, days)) }) : t("ahead.howToday", { n: minutes })}</p>
          {minutes === goal.minutes && faster !== null && faster > 0 && faster < now && <p className="mt-3 text-lg leading-snug font-bold">{tn("ahead.more", faster, { n: more })}</p>}
        </div>
        <div className="mt-auto flex flex-col gap-1 pt-6"><p className="text-[0.9375rem]">{t("ahead.pull")}</p><ErrorLine>{error}</ErrorLine>
          <div className="flex flex-wrap justify-between gap-x-5"><button type="button" className="quiet" onClick={go}>{t("ahead.on")}</button>{minutes !== goal.minutes && <button type="button" className="quiet" disabled={busy} onClick={set}>{t("ahead.set", { n: minutes })}</button>}</div></div>
      </div>
    </main>
  );
}

type Unit = "page" | "chapter" | "percent";
/** The page one stopped on, as big as the screen. Folding its corner is what saves it. */
function Fold({ today, minutes, onMinutes, onFolded }: { today: Today; minutes: number | null; onMinutes: (m: number) => void; onFolded: (bookId: number) => void }) {
  const open = today.open!;
  const { place } = open;
  const navigate = useNavigate();
  const { run, busy, error } = useAction();
  const pace: Unit = place?.book.chapters ? "chapter" : "percent";
  const [unit, setUnit] = useState<Unit>(place && place.pages !== null && (place.byPage || !place.book.chapters) ? "page" : pace);
  const [page, setPage] = useState(place?.page ?? 0);
  const [pos, setPos] = useState(place?.pos ?? 0);
  const [pages, setPages] = useState(place?.pages ?? 0);
  const [typing, setTyping] = useState(false);
  const [asking, setAsking] = useState<"time" | "pages" | null>(null);
  const [folded, setFolded] = useState(false);
  const read = minutes ?? Math.max(1, Math.floor(open.seconds / 60));
  const most = unit === "page" ? pages : place?.book.chapters ?? 100;
  const [value, setValue] = unit === "page" ? [page, setPage] : [pos, setPos];
  const from = useRef(value);
  const step = unit === "page" ? 16 : 34;
  const end = (at: object) => run(async () => {
    const keyboard = closeKeyboard();
    const { over, bookId } = await api<{ over: boolean; bookId: number | null }>("POST", "/sitting/end", { ...at, minutes });
    await Promise.all([keyboard, wait("skip" in at ? 0 : 560)]);
    if (!over && !("skip" in at)) {
      const next = await api<Today>("GET", "/today");
      const now = next.reading.find((p) => p.book.id === bookId);
      if (now && daysWith(next, now) !== null) { onFolded(now.book.id); await refresh(); return; }
    }
    navigate(over ? `/bok/${bookId}/klar` : "/", { replace: true });
    await refresh();
  });
  const fold = () => { if (folded || busy) return; setFolded(true); void end(unit === "page" ? { page, pages } : { pos }).then((ok) => { if (!ok) setFolded(false); }); };
  const roll = useGrip({ onHold: () => { from.current = value; }, onMove: ({ dy }) => setValue(clamp(from.current - Math.round(dy / step), 0, most)), onDrop: () => {}, onTap: () => setTyping(true) });
  const corner = useGrip({ onDrop: ({ dx, dy }) => { if (dy - dx > 120) fold(); }, onTap: fold });
  const size = folded ? "240vmax" : corner.held ? clamp(72 + (corner.dy - corner.dx) * 0.62, 50, 520) : 72;
  const change = (to: Unit) => { setTyping(false); if (to === "page" && !pages) setAsking("pages"); else setUnit(to); };
  const name = t(`ear.${unit}`);
  const near = "h-16 text-[3.625rem] leading-tight font-bold opacity-25";
  return (
    <main className={cn(FULL, "bg-paper text-paper-ink", TOP, BOTTOM)}>
      <div className="px-5 pr-24 leading-tight"><div className="flex items-baseline gap-3"><h1 className="text-[1.6875rem] font-bold tracking-[-0.035em]">{tn("ear.minutes", read)}</h1><button type="button" className="quiet -my-2" onClick={() => setAsking("time")}>{t("ear.fix")}</button></div><p className="mt-1.5 text-[1.0625rem]">{t(unit === "page" ? "ear.how" : "ear.howOther")}</p></div>
      {place && <div className="flex flex-1 flex-col items-center justify-center py-3 tracking-[-0.07em] tabular-nums">
        <b className="text-lg tracking-normal">{name}</b>
        {typing
          ? <input autoFocus inputMode="numeric" aria-label={name} value={value || ""} onFocus={(e) => e.target.select()} onChange={(e) => setValue(clamp(Number(e.target.value.replace(/\D/g, "").slice(0, 4)), 0, most))} onBlur={() => void keyboardGone().then(() => setTyping(false))} onKeyDown={(e) => { if (e.key === "Enter") e.currentTarget.blur(); }}
              className="my-16 w-full border-0 bg-transparent text-center text-[length:clamp(7rem,44vw,11rem)]! leading-none font-bold text-paper-strong underline decoration-orange decoration-6 underline-offset-12 outline-none selection:bg-orange/30 selection:text-inherit" />
          : <button type="button" aria-label={`${t("ear.now", { unit: name, n: value })}. ${t("ear.type")}`} {...roll.props} onKeyDown={(e) => { const by = { ArrowUp: -1, ArrowDown: 1 }[e.key]; if (by) { e.preventDefault(); setValue(clamp(value + by, 0, most)); } }} className="flex w-full cursor-ns-resize touch-none flex-col items-center select-none">
              <span className={near}>{value > 0 && value - 1}</span>
              <b className="text-[length:clamp(7rem,44vw,11rem)] leading-none text-paper-strong underline decoration-orange decoration-6 underline-offset-12">{value}</b>
              <span className={cn(near, "mt-5")}>{value < most && value + 1}</span></button>}
        <span className="mt-1.5 tracking-normal">{t("ear.of", { n: most })}</span>
        <p className="mt-2 text-[0.9375rem] tracking-normal opacity-80">{t("ear.scrub")}</p>
      </div>}
      <Week today={today} />
      <div className="px-5"><ErrorLine>{error}</ErrorLine>
        <div className="flex flex-wrap justify-between gap-x-4"><button type="button" className="quiet" disabled={busy} onClick={place ? fold : () => void end({ skip: true })}>{t("ear.forMe")}</button>
          {place && <button type="button" className="quiet" onClick={() => change(unit === "page" ? pace : "page")}>{t(unit === "page" ? pace === "chapter" ? "ear.toChapter" : "ear.toPercent" : "ear.toPage")}</button>}
          <button type="button" className="quiet" disabled={busy} onClick={() => void end({ skip: true })}>{t("ear.skip")}</button></div></div>
      <Corner size={size} behind="var(--background)" className={cn("pointer-events-none z-10", !corner.held && "transition-[width,height] duration-600 ease-[cubic-bezier(0.4,0,0.3,1)]")} />
      <button type="button" aria-label={t("ear.fold")} {...corner.props} className="absolute top-0 right-0 z-20 size-32 cursor-grab touch-none" />
      <AskNumber open={asking === "time"} title={t("ear.fixText")} start={read} most={1440} onClose={() => setAsking(null)} onSave={onMinutes} />
      <AskNumber open={asking === "pages"} title={t("ear.howMany")} start={pages} most={9999} onClose={() => setAsking(null)} onSave={(n) => { setPages(n); setPage(Math.min(n, Math.floor((pos / (place?.book.chapters ?? 100)) * n))); setUnit("page"); }} />
    </main>
  );
}

const dayName = (day: string, weekday: "short" | "long") => new Intl.DateTimeFormat(locale, { weekday }).format(new Date(`${day}T12:00:00`)).replace(".", "");
const Week = ({ today }: { today: Today }) => (
  <ul className="flex justify-between px-5 pb-3">{today.week.map((d, i) => <li key={d.day} className={cn("flex flex-col items-center gap-1 text-[0.8125rem]", i === 6 && "font-bold")}><DayPage mark={d.mark} width={32} behind="var(--paper)" /><span>{dayName(d.day, "short")}</span>{(d.mark === "met" || d.mark === "read") && <span className="sr-only">{t(`habit.${d.mark}`)}</span>}</li>)}</ul>
);

/** The clock was forgotten. The night from top to bottom, and the bookmark to pull back to when one stopped. */
function Asleep({ today, onDone }: { today: Today; onDone: (minutes: number | null) => void }) {
  const open = today.open!;
  const navigate = useNavigate();
  const { run, busy, error } = useAction();
  // As it was when the page came up: the night doesn't grow while one looks at it.
  const [all] = useState(() => Math.max(1, Math.round((open.seconds + (today.now - open.since!) / 1000) / 60)));
  const [read, setRead] = useState(all);
  const track = useRef<HTMLDivElement>(null);
  const from = useRef(all);
  const start = new Date(today.now - all * 60_000);
  const clock = (m: number) => new Date(start.getTime() + m * 60_000).toLocaleTimeString("sv-SE", { hour: "2-digit", minute: "2-digit" });
  const moved = (dy: number) => clamp(Math.round(from.current + (dy / (track.current?.clientHeight ?? 500)) * all), 1, all);
  const grip = useGrip({ onMove: ({ dy }) => setRead(moved(dy)), onDrop: ({ dy }) => { from.current = moved(dy); setRead(from.current); }, onTap: () => {} });
  const done = (m: number | null) => void run(async () => { await api("POST", "/sitting/pause"); await refresh(); }).then((ok) => { if (ok) onDone(m); });
  const every = Math.max(1, Math.ceil(all / 60 / 8));
  const hours = Array.from({ length: 60 }, (_, i) => (i + 1) * 60 * every - start.getMinutes()).filter((m) => m < all - 8 && m > 8);
  const at = (m: number) => `${(m / all) * 100}%`;
  return (
    <main className={cn(FULL, "tone-night block-tone px-5", TOP, BOTTOM)}>
      <h1 className="display text-[2.875rem]">{t("asleep.title")}</h1><p className="mt-2">{t("asleep.text")}</p>
      <div ref={track} className="relative mt-8 mb-14 min-h-80 flex-1">
        <b className="absolute -top-3 left-0 text-[0.9375rem]">{clock(0)}</b>
        {hours.map((m) => <span key={m} aria-hidden className="absolute inset-x-0 border-t-[1.5px] border-white/30 text-[0.9375rem]" style={{ top: at(m) }}><span className="absolute bottom-0">{clock(m)}</span></span>)}
        <button type="button" role="slider" aria-label={t("asleep.ribbon")} aria-valuemin={1} aria-valuemax={all} aria-valuenow={read} {...grip.props} onKeyDown={(e) => { const by = { ArrowUp: -5, ArrowDown: 5 }[e.key]; if (by) { e.preventDefault(); from.current = clamp(read + by, 1, all); setRead(from.current); } }} className="absolute top-0 left-20 w-36 cursor-ns-resize touch-none select-none" style={{ height: `calc(${at(read)} + 3rem)` }}>
          <span className="absolute inset-x-3 top-0 bottom-12 min-h-11 bg-orange" style={{ clipPath: RIBBON(26) }} /></button>
        <p aria-live="polite" className="pointer-events-none absolute left-56 -translate-y-full leading-tight" style={{ top: `max(4rem, ${at(read)})` }}><b className="block text-3xl tracking-[-0.04em]">{clock(read)}</b>{read < 60 ? t("habit.timeShort", { m: read }) : t("habit.time", { h: Math.floor(read / 60), m: read % 60 })}</p>
      </div>
      <ErrorLine>{error}</ErrorLine>
      <div className="flex flex-wrap justify-between gap-x-4"><button type="button" className="quiet" disabled={busy} onClick={() => done(read === all ? null : read)}>{t(read === all ? "asleep.all" : "asleep.done")}</button><button type="button" className="quiet" disabled={busy} onClick={() => void run(async () => { await api("DELETE", "/sitting"); navigate("/", { replace: true }); await refresh(); })}>{t("asleep.none")}</button></div>
    </main>
  );
}

/** A plain form, for what there is nothing to take hold of: which days, and whether listening counts. */
export function DayGoalPage({ listens: connected }: { listens: boolean }) {
  const { data, error: failed } = useToday();
  return data ? <GoalForm key={String(!!data.goal)} today={data} connected={connected} /> : <Waiting error={failed} />;
}
function GoalForm({ today, connected }: { today: Today; connected: boolean }) {
  const navigate = useNavigate();
  const [goal, setGoal] = useState(today.goal ?? { minutes: 30, days: [0, 1, 2, 3, 4, 5, 6], listens: true });
  const { run, busy, error } = useAction();
  const top = useRef<HTMLHeadingElement>(null);
  useEffect(() => { top.current?.focus({ preventScroll: true }); }, []);
  const chosen = (on: boolean) => cn("border-2 border-tone-ink font-bold", on && "bg-tone-ink text-[var(--tone-on)]");
  const done = (fn: () => Promise<unknown>) => void run(async () => { await fn(); navigate("/", { replace: true }); await refresh(); });
  return (
    <main className={cn(FULL, "tone-pink block-tone gap-6 px-5", TOP, BOTTOM)}>
      <button type="button" aria-label={t("nav.back")} onClick={() => navigate(-1)} className="-ml-1.5 flex size-11 items-center"><BackIcon /></button>
      <h1 ref={top} tabIndex={-1} className="display text-[2.875rem] outline-none">{t("goalDay.title")}</h1>
      <div className="flex flex-col gap-3"><div role="group" aria-label={t("goalDay.minutes")} className="grid grid-cols-4 gap-2.25">{[15, 30, 45, 60].map((n) => <button key={n} type="button" aria-pressed={goal.minutes === n} onClick={() => setGoal({ ...goal, minutes: n })} className={cn("min-h-20 rounded-[20px] text-3xl leading-none tracking-[-0.04em]", chosen(goal.minutes === n))}>{n}</button>)}</div>
        <label className="flex items-center justify-between gap-4">{t("goalDay.other")}<input className="box w-24! text-center" inputMode="numeric" value={goal.minutes || ""} onFocus={(e) => e.target.select()} onChange={(e) => setGoal({ ...goal, minutes: Math.min(DAY_GOAL_MAX, Number(e.target.value.replace(/\D/g, ""))) })} /></label></div>
      <div className="flex flex-col gap-2.5"><b className="text-lg">{t("goalDay.days")}</b><div className="grid grid-cols-7 gap-1.5">{Array.from({ length: 7 }, (_, d) => { const on = goal.days.includes(d); const day = `2026-01-${String(5 + d).padStart(2, "0")}`; return <button key={d} type="button" aria-pressed={on} aria-label={dayName(day, "long")} onClick={() => setGoal({ ...goal, days: on ? goal.days.filter((x) => x !== d) : [...goal.days, d] })} className={cn("min-h-11.5 rounded-full text-[0.9375rem]", chosen(on))}>{dayName(day, "short").slice(0, 2)}</button>; })}</div><p className="text-[0.9375rem]">{t("goalDay.daysText")}</p></div>
      {connected && <Switch label={t("goalDay.listens")} text={t("goalDay.listensText")} on={goal.listens} onFlip={() => setGoal({ ...goal, listens: !goal.listens })} />}
      <div className="mt-auto flex flex-col gap-1"><ErrorLine>{error}</ErrorLine>
        <button type="button" className="pill" disabled={busy || !goal.minutes || !goal.days.length} onClick={() => done(() => api("PUT", "/today/goal", goal))}>{t("goalDay.save")}</button>
        {today.goal && <><button type="button" className="quiet" disabled={busy} onClick={() => done(() => api("DELETE", "/today/goal"))}>{t("goalDay.stop")}</button><p className="text-center text-[0.9375rem]">{t("goalDay.stopText")}</p></>}</div>
    </main>
  );
}
