/** Time that was read without the clock, and times to put right: any day there has been. */
import { useState, type FormEvent } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { cn } from "@homelab/ui";
import type { ReadDay } from "@/shared/api";
import { api, refresh, useAction, useQuery } from "../api";
import { fullDay, t, todayIso, weekday } from "../i18n";
import { useGrip } from "../ui/grip";
import { Back, ErrorLine, Screen, Waiting } from "../ui/kit";
import { AheadLine, timeText } from "../ui/today";

const next = (day: string, by: number) => new Date(Date.parse(`${day}T00:00:00Z`) + by * 86_400_000).toISOString().slice(0, 10);
const MOST = 24 * 60;

export function TimesPage() {
  const [search, setSearch] = useSearchParams();
  const now = todayIso();
  const asked = search.get("dag");
  const day = asked && asked < now ? asked : now;
  const { data, error } = useQuery<ReadDay>(`/times/${day}`);
  const go = (to: string) => { if (to && to <= now) setSearch(to === now ? {} : { dag: to }, { replace: true }); };
  const arrow = (by: number) => <button type="button" aria-label={t(by < 0 ? "times.before" : "times.after")} disabled={by > 0 && day === now} onClick={() => go(next(day, by))} className="flex size-12 items-center justify-center disabled:opacity-25"><svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" aria-hidden><path d={by < 0 ? "M15 4 7 12l8 8" : "m9 4 8 8-8 8"} /></svg></button>;
  return (
    <Screen className="tone-mist block-tone">
      <div className="flex flex-col gap-5 px-5 pt-5 pb-8">
        <Back />
        <h1 className="display text-[2.875rem]">{t("times.title")}</h1>
        <div className="flex items-center justify-between">
          {arrow(-1)}
          <label className="relative flex min-h-12 flex-col items-center justify-center text-center leading-tight"><b className="text-xl underline underline-offset-4">{fullDay(day)}</b><span>{weekday(day)}</span>
            <input type="date" aria-label={t("times.day")} value={day} min="2000-01-01" max={now} onChange={(e) => go(e.target.value)} onClick={(e) => { try { e.currentTarget.showPicker(); } catch { /* it opens by itself */ } }} className="absolute inset-0 size-full cursor-pointer opacity-0" /></label>
          {arrow(1)}
        </div>
        {data?.day === day ? <Day key={day} data={data} /> : <Waiting error={error} />}
      </div>
    </Screen>
  );
}

function Day({ data }: { data: ReadDay }) {
  const first = data.books[0]?.id ?? null;
  const [editing, setEditing] = useState<number | null>(null);
  const [minutes, setMinutes] = useState(30);
  const [bookId, setBookId] = useState<number | null>(first);
  const [page, setPage] = useState("");
  const navigate = useNavigate();
  const [saved, setSaved] = useState<number | null | undefined>();
  const { run, busy, error } = useAction();
  const fresh = () => { setEditing(null); setMinutes(30); setBookId(first); setPage(""); };
  const known = editing === null ? undefined : data.times.find((x) => x.id === editing);
  const choices = known && known.bookId !== null && !data.books.some((b) => b.id === known.bookId) ? [...data.books, { id: known.bookId, title: known.title ?? "" }] : data.books;
  const chosen = data.books.find((b) => b.id === bookId);
  // Only for today: the bookmark is where one is now.
  const paged = editing === null && data.day === todayIso() && chosen?.reading && chosen.pages ? chosen : undefined;
  const [turned, setTurned] = useState(false);
  const save = (e: FormEvent) => {
    e.preventDefault();
    void run(async () => {
      if (editing !== null) await api("PATCH", `/times/${editing}`, { minutes, bookId });
      else if ((await api<{ over: boolean }>("POST", "/times", { day: data.day, minutes, bookId, ...(paged && page && { page: Number(page) }) })).over) navigate(`/bok/${bookId}/klar`);
      await refresh();
    }).then((ok) => { if (ok) { setSaved(bookId); setTurned(!!paged && !!page); fresh(); } });
  };
  const remove = () => void run(async () => { await api("DELETE", `/times/${editing}`); await refresh(); }).then((ok) => { if (ok) { setSaved(undefined); fresh(); } });
  const moved = data.books.find((b) => b.id === saved);
  return <>
    {data.times.length + data.heard.length === 0 ? <p>{t("times.none")}</p> : <ul>
      {data.times.map((x) => { const name = x.title ?? t("times.noBook"); return <li key={x.id} className="border-t-2 border-tone-ink/25"><button type="button" aria-pressed={editing === x.id} aria-label={t("times.edit", { what: `${name}, ${timeText(x.minutes)}` })} onClick={() => { setSaved(undefined); setEditing(x.id); setMinutes(Math.max(1, x.minutes)); setBookId(x.bookId); }} className={cn("flex min-h-13 w-full items-center justify-between gap-3 text-left text-lg", editing === x.id && "font-bold")}><span className="min-w-0 truncate">{name}</span><b className="shrink-0 underline underline-offset-4">{timeText(x.minutes)}</b></button></li>; })}
      {data.heard.map((x, i) => <li key={`h${i}`} className="flex min-h-13 items-center justify-between gap-3 border-t-2 border-tone-ink/25 text-lg"><span className="min-w-0 truncate">{t("times.heard", { title: x.title ?? t("times.noBook") })}</span><b className="shrink-0">{timeText(x.minutes)}</b></li>)}
    </ul>}
    <div aria-live="polite">{saved !== undefined && <p><b>{t("times.saved")}</b> {moved && turned ? <AheadLine bookId={moved.id} className="inline" /> : moved?.reading && <Link to={`/bok/${moved.id}`} className="font-bold underline underline-offset-4">{t("times.move", { title: moved.title })}</Link>}</p>}</div>
    <form onSubmit={save} className="flex flex-col gap-4">
      <HowLong minutes={minutes} onChange={setMinutes} />
      {choices.length > 0 && <label className="flex flex-col gap-1 font-bold">{t("times.book")}<select className="box" value={bookId ?? ""} onChange={(e) => setBookId(e.target.value ? Number(e.target.value) : null)}>{choices.map((b) => <option key={b.id} value={b.id}>{b.title}</option>)}<option value="">{t("times.noBook")}</option></select></label>}
      {paged && <label className="flex items-center justify-between gap-4 font-bold">{t("times.page")}<input className="box w-24! shrink-0 text-center" inputMode="numeric" placeholder={String(paged.page ?? "")} value={page} onChange={(e) => { const n = e.target.value.replace(/\D/g, "").slice(0, 4); setPage(n && String(Math.min(Number(n), paged.pages!))); }} /></label>}
      <ErrorLine>{error}</ErrorLine>
      <button className="pill" disabled={busy || !minutes}>{t(editing === null ? "times.add" : "times.change")}</button>
      {editing !== null && <div className="flex flex-wrap justify-between gap-x-5"><button type="button" className="quiet" disabled={busy} onClick={remove}>{t("times.remove")}</button><button type="button" className="quiet" onClick={fresh}>{t("times.new")}</button></div>}
    </form>
  </>;
}

/** The time itself is what one drags, five minutes at a time. */
function HowLong({ minutes, onChange }: { minutes: number; onChange: (n: number) => void }) {
  const [typing, setTyping] = useState(false);
  const [from, setFrom] = useState(minutes);
  const put = (n: number) => onChange(Math.max(5, Math.min(MOST, Math.round(n / 5) * 5)));
  const grip = useGrip({ onHold: () => setFrom(minutes), onMove: ({ dy }) => put(from - Math.round(dy / 9) * 5), onDrop: () => {}, onTap: () => setTyping(true) });
  const big = "text-[4.25rem] leading-none font-bold tracking-[-0.06em] tabular-nums underline decoration-orange decoration-5 underline-offset-10";
  return (
    <div className="flex flex-col items-center gap-2 text-center">
      <div className="flex min-h-28 items-center">{typing
        ? <input autoFocus inputMode="numeric" aria-label={t("times.type")} value={minutes || ""} onFocus={(e) => e.target.select()} onChange={(e) => onChange(Math.min(MOST, Number(e.target.value.replace(/\D/g, "").slice(0, 4))))} onBlur={() => { if (!minutes) onChange(30); setTyping(false); }} onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); e.currentTarget.blur(); } }} className={cn(big, "w-full border-0 bg-transparent text-center text-[4.25rem]! outline-none selection:bg-orange/30 selection:text-inherit")} />
        : <button type="button" aria-label={`${t("times.howLong")}: ${timeText(minutes)}. ${t("times.type")}`} {...grip.props} onKeyDown={(e) => { const by = { ArrowUp: 5, ArrowDown: -5 }[e.key]; if (by) { e.preventDefault(); put(minutes + by); } }} className={cn(big, "cursor-ns-resize touch-none py-5 select-none")}>{timeText(minutes)}</button>}</div>
      <p className="text-[0.9375rem]">{t("times.scrub")}</p>
      <div className="flex gap-x-6">{[15, 30, 60].map((n) => <button key={n} type="button" className="quiet" onClick={() => onChange(Math.min(MOST, minutes + n))}>{t("times.more", { n })}</button>)}</div>
    </div>
  );
}
