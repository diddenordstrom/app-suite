/** Pieces of the day's reading: the clock's numbers, the banner on the front page, and a day as a page with its corner folded. */
import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { cn } from "@homelab/ui";
import { daysAhead } from "@/shared/ahead";
import type { DayMark, Place, Today } from "@/shared/api";
import { api, refresh, useAction, useQuery } from "../api";
import { dayMonth, t, tn } from "../i18n";
import { Cover } from "./Cover";

export const useToday = () => useQuery<Today>("/today");
/** 0 is Monday. */
export const weekday = (day: string) => (new Date(`${day}T12:00:00Z`).getUTCDay() + 6) % 7;

/** Seconds on the clock that is open, counted here between the answers. The phone's own clock may be wrong, but not its pace. */
export function useClock(today: Today | undefined): number {
  const open = today?.open;
  const [got, setGot] = useState(() => ({ today, at: Date.now() }));
  const [now, setNow] = useState(() => Date.now());
  if (got.today !== today) { const at = Date.now(); setGot({ today, at }); setNow(at); }
  const running = open?.since != null;
  useEffect(() => {
    if (!running) return;
    const tick = () => setNow(Date.now());
    const timer = setInterval(tick, 500);
    document.addEventListener("visibilitychange", tick);
    return () => { clearInterval(timer); document.removeEventListener("visibilitychange", tick); };
  }, [running]);
  if (!open || !today) return 0;
  return open.seconds + (open.since === null ? 0 : Math.max(0, Math.floor((today.now - open.since + now - got.at) / 1000)));
}

export const timeText = (m: number) => (m < 60 ? t("habit.timeShort", { m }) : m % 60 ? t("habit.time", { h: Math.floor(m / 60), m: m % 60 }) : t("habit.hours", { h: m / 60 }));
export const clockText = (s: number) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
export const RIBBON = (depth: number) => `polygon(0 0, 100% 0, 100% 100%, 50% calc(100% - ${depth}px), 0 100%)`;
export const Corner = ({ size, behind, flap = "var(--orange)", className }: { size: number | string; behind: string; flap?: string; className?: string }) => (
  <svg viewBox="0 0 10 10" aria-hidden className={cn("absolute -top-px -right-px block", className)} style={{ width: size, height: size }}><path d="M0 0h10v10z" fill={behind} /><path d="M0 0v10h10z" fill={flap} /></svg>
);

/** A day as a small page: a big orange corner when the goal was reached, a small dark one when something was read. */
export function DayPage({ mark, width, paper = "var(--paper-line)", behind }: { mark: DayMark; width: number; paper?: string; behind: string }) {
  const box = { width, height: Math.round(width * 1.36) };
  if (mark === "none" || mark === "off") return <span className={cn("block border-2 border-paper-line", mark === "none" ? "border-dashed" : "opacity-50")} style={box} />;
  return <span className="relative block overflow-hidden" style={{ ...box, background: paper }}><Corner size={width * (mark === "met" ? 0.58 : 0.38)} behind={behind} flap={mark === "met" ? undefined : "var(--paper-ink)"} /></span>;
}

export const dayIn = (today: Today, by: number) => new Date(Date.parse(`${today.week.at(-1)!.day}T00:00:00Z`) + by * 86_400_000).toISOString().slice(0, 10);
/** Days until the book is finished with so many minutes a day. Null without a goal, or before there is a pace. */
export const daysWith = (today: Today, place: Place | undefined | null, minutes = today.goal?.minutes ?? 0) =>
  (today.goal && place?.ahead ? daysAhead(place.ahead, { minutes, days: today.goal.days }, today.seconds / 60, weekday(today.week.at(-1)!.day)) : null);
export const aheadText = (today: Today, days: number) => (days ? t("ahead.line", { day: dayMonth(dayIn(today, days)) }) : t("ahead.lineToday"));
/** For a book's own page. */
export function AheadLine({ bookId, className }: { bookId: number; className?: string }) {
  const { data } = useToday();
  const days = data ? daysWith(data, data.reading.find((p) => p.book.id === bookId)) : null;
  return data && days !== null ? <p className={className}>{aheadText(data, days)}</p> : null;
}

/** On top of the front page. The whole of it is the book: a tap leads to it. */
export function TodayBanner() {
  const { data } = useToday();
  const clock = useClock(data);
  const { run, busy } = useAction();
  if (!data || (!data.goal && !data.open)) return null;
  const { goal, open, last } = data;
  const minutes = Math.floor((data.seconds + clock) / 60);
  const place = open?.place ?? data.reading[0];
  const met = goal !== null && minutes >= goal.minutes;
  const off = goal !== null && !goal.days.includes(weekday(data.week.at(-1)!.day));
  const first = open ? t(open.since === null ? "today.paused" : "today.running") : !place ? t("today.noBook") : met ? t("today.met") : minutes ? t("today.more", { n: goal!.minutes - minutes }) : off ? t("today.off") : t("today.start");
  const ear = last?.place?.byPage && last.place.page !== null ? t("today.ear", { n: last.place.page }) : null;
  return (
    <section className="tone-orange block-tone relative overflow-hidden">
      <Link to={place ? "/las" : "/sok"} className="block min-h-44 py-4.5 pr-40 pl-5 hover:no-underline focus-visible:-outline-offset-4">
        <h2 className="text-[1.0625rem] font-bold">{t("today.goal")}</h2>
        <b className="mt-1.5 block text-[4.375rem] leading-[0.95] tracking-[-0.06em]">{minutes}{goal && <span className="text-[1.75rem] tracking-[-0.03em]">{t("today.of", { n: goal.minutes })}</span>}</b>
        <span className="mt-2 block leading-tight"><b>{first}</b>{(data.streak > 0 || ear) && <span className="block">{ear ?? tn("today.row", data.streak)}</span>}</span>
        {place && <span aria-hidden className="absolute top-4.5 right-6 block w-26 rotate-5">
          <span className="absolute top-[88%] left-[74%] h-11 w-5 bg-tone-ink" style={{ clipPath: RIBBON(9) }} />
          <span className="absolute inset-0 translate-x-1 translate-y-0.75 rounded-[2px_6px_6px_2px] bg-white" />
          <span className="relative block"><Cover book={place.book} className="w-full" />{met && <Corner size={30} behind="var(--tone)" flap="var(--sun)" />}</span>
        </span>}
      </Link>
      <div className="-mt-3 flex flex-wrap gap-x-4 px-5 pb-1">
        {!open && goal && !met && <button type="button" className="quiet" disabled={busy} onClick={() => void run(async () => { await api("POST", "/times", { day: data.week.at(-1)!.day, minutes: goal.minutes - minutes, bookId: place?.book.id ?? null }); await refresh(); })}>{t("today.already", { n: goal.minutes })}</button>}
        {!open && <Link to="/tid" className="quiet">{t("today.write")}</Link>}
        {last && <button type="button" className="quiet" disabled={busy} onClick={() => void run(async () => { await api("POST", `/sitting/${last.id}/undo`); await refresh(); })}>{t("today.undo")}</button>}
      </div>
    </section>
  );
}
/** For somebody without a goal, where the banner would be missed. */
export function GoalLink() {
  const { data } = useToday();
  return data && !data.goal ? <Link to="/lasmal" className="quiet">{t("today.setGoal")}</Link> : null;
}
