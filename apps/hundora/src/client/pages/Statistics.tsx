/** What one's own logging adds up to. Only counting, and only for oneself; a part with nothing to show isn't there. */
import { useState, type ReactNode } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { cn } from "@homelab/ui";
import type { Habit, Period, Statistics } from "@/shared/api";
import { useQuery } from "../api";
import { dayMonth, decimal, fullDay, locale, month, monthOf, t, tn, upper } from "../i18n";
import { Columns, Lanes, Rows, Spines } from "../ui/bars";
import { Back, Fold, Screen, Waiting } from "../ui/kit";
import { DayPage, timeText as time, weekday as weekdayOf } from "../ui/today";
import { stampText } from "../ui/stamps";
import { Count } from "./Diary";

const ALWAYS = "alltid";
const useAlways = () => { const [params, setParams] = useSearchParams(); return [params.get("tid") === ALWAYS, (on: boolean) => setParams(on ? { tid: ALWAYS } : {}, { replace: true })] as const; };
const whole = (n: number) => n.toLocaleString(locale);
const days = (n: number) => tn("stat.nDays", n);
const said = (labels: string[], values: number[]) => labels.map((l, i) => `${l} ${values[i]}`).join(", ");
const letters = (style: "narrow" | "short") => Array.from({ length: 12 }, (_, i) => new Intl.DateTimeFormat(locale, { month: style }).format(new Date(2026, i, 15)).replace(".", ""));
/** The 5th of January 2026 is a Monday. */
const weekday = (i: number, style: "short" | "long") => new Intl.DateTimeFormat(locale, { weekday: style }).format(new Date(2026, 0, 5 + i));
/** A page is about 0.07 mm, and there are two on a leaf. */
const pile = (pages: number) => Math.round(pages * 0.0072);

function Part({ tone, title, big, unit, fold, children }: { tone: string; title: string; big?: string; unit?: string; fold?: number; children?: ReactNode }) {
  return (
    <section className={cn("block-tone relative flex flex-col gap-3.5 px-5 py-6", tone)}>
      {fold && <Fold size={fold} />}
      <h2 className="subheading" style={{ paddingRight: fold }}>{title}</h2>
      {big && <p className="flex flex-wrap items-baseline gap-x-2.25"><b className="text-[3.75rem] leading-[0.9] tracking-[-0.06em]">{big}</b> {unit && <span className="text-xl font-bold tracking-[-0.02em]">{unit}</span>}</p>}
      {children}
    </section>
  );
}
const Small = ({ children }: { children: ReactNode }) => <p className="text-[0.9375rem]">{children}</p>;

export function StatisticsPage() {
  const { data: s, error } = useQuery<Statistics>("/statistics");
  const [always, setAlways] = useAlways();
  if (!s) return <Waiting error={error} />;
  const tab = (on: boolean, name: string) => <button type="button" aria-pressed={always === on} onClick={() => setAlways(on)} className={cn("min-h-11.5 rounded-full font-bold", always === on && "bg-white text-dark")}>{name}</button>;
  const p = always ? s.always : s.now;
  return (
    <Screen>
      <section className="tone-green block-tone flex flex-col gap-4 px-5 pt-[calc(0.625rem+env(safe-area-inset-top))] pb-6.5">
        <Back />
        <h1 className="display text-[2.875rem]">{t("stat.title")}</h1>
        <div role="group" aria-label={t("stat.when")} className="grid grid-cols-2 rounded-full bg-black/25 p-1">{tab(false, t("stat.year"))}{tab(true, t("stat.always"))}</div>
        <Count of={s} />
      </section>
      {!always && s.habit && <HabitParts h={s.habit} />}
      {p.finished + p.putDown === 0 && !p.atOnce ? <p className="px-5 py-6.5">{t(s.total ? "stat.none" : "stat.nothing")}</p> : <Parts s={s} p={p} always={always} />}
    </Screen>
  );
}

function Parts({ s, p, always }: { s: Statistics; p: Period; always: boolean }) {
  const { atOnce, pages, ratings, decades } = p;
  const few = p.finished < 3;
  const busiest = s.months.indexOf(Math.max(...s.months));
  const reading = p.weekdays && p.weekdays.reduce((a, b) => a + b, 0) >= 7 ? p.weekdays : null;
  const best = reading ? reading.indexOf(Math.max(...reading)) : 0;
  const shareNames = atOnce?.share.map((_, i) => (i ? String(i + 1) : tn("stat.nBooks", 1))) ?? [];
  const reads = atOnce?.share.reduce((a, b) => a + b, 0) ?? 1;
  const ratingNames = Array.from({ length: 10 }, (_, i) => `${i ? Math.floor((i + 1) / 2) : ""}${i % 2 ? "" : "½"}`);
  const decadeNames = decades?.counts.map((_, i) => String((decades.from + i * 10) % 100).padStart(2, "0")) ?? [];
  const each = p.days?.each ?? [];
  const higher = pages && ([200, 75, 30, 10] as const).find((cm) => pile(pages.total) > cm);
  return <>
    {!always && p.finished > 0 && <Part tone="tone-mist" title={t("stat.months")}>
      <Columns values={s.months} labels={letters("narrow")} said={t("stat.monthsSaid", { list: said(letters("short"), s.months) })} />
      {s.months[busiest] > 1 && s.months.filter((n) => n === s.months[busiest]).length === 1 && <Small>{t("stat.mostIn", { month: month(`${s.year}-${String(busiest + 1).padStart(2, "0")}`) })}</Small>}
    </Part>}
    {always && s.years.length > 1 && <Part tone="tone-mist" title={t("stat.years")}><Columns values={s.years.map((y) => y.count)} labels={s.years.map((y) => String(y.year))} gap={12} said={t("stat.yearsSaid", { list: said(s.years.map((y) => `${y.year}:`), s.years.map((y) => y.count)) })} /></Part>}

    {p.days && <Part tone="tone-pink" title={t("stat.days")} fold={56} {...(each.length > 2 && { big: String(p.days.middle), unit: t("stat.daysUnit") })}>
      <Rows hot={each.length > 1 ? 1 : undefined} rows={(each.length > 1 ? [each[0], each.at(-1)!] : each).map((e, i) => ({ key: `${e.book.id}-${e.nth}`, name: e.book.title, value: e.days, text: each.length > 2 ? t(i ? "stat.longest" : "stat.fastest", { days: days(e.days) }) : days(e.days) }))} />
      {each.length > 2 && <Link to={`/statistik/tid${always ? `?tid=${ALWAYS}` : ""}`} className="quiet -mb-3 self-start">{t("stat.allBooks")}</Link>}
    </Part>}

    {atOnce && !few && <Part tone="tone-apricot" title={t("stat.atOnce")} big={decimal(atOnce.mean, 1)} unit={t("stat.mean")}>
      {always
        ? <Columns numbers={false} height={76} gap={14} values={atOnce.share} labels={shareNames} said={t("stat.shareSaid", { list: said(shareNames.map((n) => `${n}:`), atOnce.share) })} />
        : <Lanes year={s.year} spans={atOnce.spans} labels={[0, 3, 6, 9].map((i) => letters("short")[i])} said={t("stat.lineSaid")} />}
      <Small>{always && atOnce.most > 1 && `${t("stat.share", { percent: Math.round((atOnce.share[0] / reads) * 100) })} `}{tn("stat.most", atOnce.most, { month: monthOf(atOnce.on) })}</Small>
    </Part>}

    {p.finished + p.putDown > 2 && p.finished > 0 && <Part tone="tone-green" title={t("stat.done")} big={`${Math.round((p.finished / (p.finished + p.putDown)) * 100)} %`} unit={t("stat.doneOf", { n: p.finished, total: p.finished + p.putDown })}>
      <Spines widths={Array.from({ length: Math.min(60, p.finished) }, () => 1)} down={p.putDown} />
      <Small>{p.putDown ? tn("stat.down", p.putDown) : t("stat.downNone")}</Small>
    </Part>}

    {pages && <Part tone="tone-mist" title={t("stat.pages")} big={whole(pages.total)} unit={t("stat.about")}>
      {pages.each.length > 1 && <Spines widths={pages.each.slice(-60)} />}
      <Small>{pile(pages.total) > 2 && `${t("stat.pile", { cm: pile(pages.total) })} `}{higher && `${t(`stat.than${higher}`)} `}{pages.thin.pages < pages.thick.pages && t("stat.thinThick", { thin: pages.thin.book.title, a: pages.thin.pages, thick: pages.thick.book.title, b: pages.thick.pages })}</Small>
      {pages.known < pages.times && <Small>{t("stat.known", { n: pages.known, total: pages.times })}</Small>}
    </Part>}

    {ratings && !few && <Part tone="tone-blush" title={t("stat.ratings")} big={decimal(ratings.mean / 2, 1)} unit={t("stat.ratingsUnit")}><Columns height={76} values={ratings.counts} labels={ratingNames} said={t("stat.ratingsSaid", { list: said(ratingNames.map((n) => `${n}:`), ratings.counts) })} /></Part>}

    {reading && <Part tone="tone-apricot" title={t("stat.weekday")} big={upper(weekday(best, "long")) + (locale.startsWith("sv") ? "ar" : "s")}>
      <Columns height={66} gap={8} values={reading} labels={reading.map((_, i) => weekday(i, "short"))} said={t("stat.weekdaysSaid", { list: said(reading.map((_, i) => weekday(i, "long")), reading) })} />
      <Small>{t("stat.weekdayText")}</Small>
    </Part>}

    {p.stamps.length > 0 && !few && <Part tone="tone-pink" title={t("stat.stamps")} fold={46}><Tags tags={p.stamps.map((x) => ({ name: stampText(x.stamp), text: String(x.count) }))} /></Part>}

    {always && p.authors.length > 0 && <Part tone="tone-blush" title={t("stat.authors")}><Rows hot={0} rows={p.authors.map((a) => ({ key: a.author, name: a.author, value: a.count, text: tn("stat.nBooks", a.count) }))} /></Part>}
    {always && p.again.length > 0 && <Part tone="tone-green" title={t("stat.again")}><Tags tags={p.again.map((a) => ({ name: a.book.title, text: t("stat.nTimes", { n: a.times }) }))} /></Part>}

    {decades && !few && decades.counts.length > 1 && <Part tone="tone-mist" title={t("stat.times")} big={String(s.year - decades.oldest.year!)} unit={t("stat.timesUnit")}>
      <Columns numbers={false} height={66} gap={decades.counts.length > 16 ? 2 : 4} hot={0} values={decades.counts} labels={decadeNames.map((n, i) => (decades.counts.length < 9 || i === 0 || i === decades.counts.length - 1 || (i % 4 === 0 && i < decades.counts.length - 2) ? n : ""))} said={t("stat.timesSaid", { list: said(decades.counts.map((_, i) => `${decades.from + i * 10}:`), decades.counts) })} />
      <Small>{t("stat.oldNew", { old: decades.oldest.title, a: decades.oldest.year!, new: decades.newest.title, b: decades.newest.year! })}</Small>
    </Part>}
    {few && <section className="px-5 py-6"><div className="border-2 border-dashed border-muted-foreground px-4.5 py-4"><b className="text-lg tracking-[-0.02em]">{t("stat.more")}</b><p className="mt-1">{t("stat.moreText")}</p></div></section>}
  </>;
}

/** Days in a row, and how the time went. Every day is a page, and its corner says how it was. */
function HabitParts({ h }: { h: Habit }) {
  const [day, setDay] = useState<string | null>(null);
  const what = (d: Habit["month"][number]) => (d.minutes ? tn("habit.min", d.minutes) : d.mark === "read" || d.mark === "met" ? t("habit.moved") : t(d.mark === "off" ? "habit.off" : "habit.nothing"));
  const shown = h.month.find((d) => d.day === day);
  const weeks = h.weeks.map((w) => w.minutes);
  return <>
    <section className="tone-page block-tone relative flex flex-col gap-4 overflow-hidden px-5 pt-6 pb-6.5">
      <h2 className="flex items-end gap-3"><b className="text-[8rem] leading-[0.8] tracking-[-0.09em] text-[light-dark(#d4487f,#ffb5d0)]">{h.streak}</b><span className="display text-[2.25rem]">{t(h.streak === 1 ? "habit.inRowOne" : "habit.inRow")}</span></h2>
      {h.longest.days > 1 && <p>{t("habit.longest", { n: h.longest.days, day: fullDay(h.longest.until) })}</p>}
      <div className="grid grid-cols-7 gap-x-1 gap-y-2.5">
        {Array.from({ length: 7 }, (_, i) => <span key={i} aria-hidden className="text-center text-[0.8125rem] text-muted-foreground">{weekday(i, "short").slice(0, 2)}</span>)}
        {h.month.map((d, i) => <button key={d.day} type="button" aria-pressed={day === d.day} aria-label={t("habit.day", { day: dayMonth(d.day), what: what(d) })} onClick={() => setDay(d.day)} className={cn("flex flex-col items-center gap-0.75 text-[0.8125rem] font-bold transition-transform", day === d.day && "-translate-y-1.5 -rotate-3")} style={i ? undefined : { gridColumnStart: weekdayOf(d.day) + 1 }}><DayPage mark={d.mark} width={40} behind="var(--background)" />{i + 1}</button>)}
      </div>
      <p aria-live="polite" className="text-lg font-bold tracking-[-0.02em]">{shown ? t("habit.day", { day: dayMonth(shown.day), what: what(shown) }) : t("habit.tap")}</p>
      <Link to={shown ? `/tid?dag=${shown.day}` : "/tid"} className="quiet -my-2 self-start">{t("times.fix")}</Link>
      <ul className="flex flex-wrap gap-x-5.5 text-[0.9375rem]">{(["met", "read"] as const).filter((m) => m === "read" || h.goal).map((m) => <li key={m} className="flex items-center gap-2"><DayPage mark={m} width={20} behind="var(--background)" />{t(`habit.${m}`)}</li>)}</ul>
    </section>
    {weeks.some((n) => n > 0) && <Part tone="tone-apricot" title={t("habit.weeks")} big={time(weeks.at(-1)!)} unit={t("habit.weeksUnit")}><Columns height={76} gap={9} numbers={false} values={weeks} labels={h.weeks.map((w, i) => (i ? String(w.week) : t("habit.week", { n: w.week })))} said={t("habit.weeksSaid", { list: h.weeks.map((w) => `${w.week}: ${w.minutes}`).join(", ") })} /></Part>}
    {h.books.length > 0 && <Part tone="tone-mist" title={t("habit.books")}><Rows hot={h.books.length > 1 ? 0 : undefined} rows={h.books.map((b) => ({ key: String(b.book.id), name: b.book.title, value: b.minutes, text: time(b.minutes) }))} />{h.pace && <Small>{t("habit.pace", { n: h.pace })}</Small>}</Part>}
  </>;
}

const TILTS = [-2, 1.5, -1, 2, -1.5, 1];
const Tags = ({ tags }: { tags: { name: string; text: string }[] }) => (
  <ul className="flex flex-wrap gap-2.25 py-0.5">{tags.map((x, i) => <li key={x.name} lang="sv" className="rounded-[7px] border-[2.5px] border-tone-ink px-3 py-1.75 leading-tight font-bold" style={{ fontSize: Math.max(15, 21 - i * 2), transform: `rotate(${TILTS[i % 6]}deg)` }}>{x.name} <span className="font-medium">{x.text}</span></li>)}</ul>
);

/** Every book by how long it took, the fastest first. */
export function DaysPage() {
  const { data: s, error } = useQuery<Statistics>("/statistics");
  const [always] = useAlways();
  if (!s) return <Waiting error={error} />;
  const d = (always ? s.always : s.now).days;
  return (
    <Screen>
      <section className="tone-green block-tone flex flex-col gap-4 px-5 pt-[calc(0.625rem+env(safe-area-inset-top))] pb-6.5">
        <Back />
        <h1 className="display text-[2.875rem]">{t("stat.days")}</h1>
        <p className="text-[1.0625rem]">{t("stat.daysText")} {d && t("stat.daysMiddle", { days: days(d.middle) })}</p>
      </section>
      <section className="tone-page flex flex-col gap-5 px-5 py-6">
        {d && <Rows hot={d.each.length - 1} rows={d.each.map((e) => ({ key: `${e.book.id}-${e.nth}`, name: <Link to={`/bok/${e.book.id}`}>{e.book.title}</Link>, value: e.days, text: days(e.days) }))} />}
        <p className="text-[0.9375rem] text-muted-foreground">{t("stat.daysMissing")}</p>
      </section>
    </Screen>
  );
}
