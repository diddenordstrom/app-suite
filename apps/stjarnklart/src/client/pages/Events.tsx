import { useEffect, useState } from "react";
import { ahead, EVENT_KINDS, type EventKind, moonOn, onDay, type SkyEvent } from "@/shared/events";
import { eventWords } from "@/shared/eventTexts";
import type { CalendarResponse } from "@/shared/api";
import { addDays } from "@/shared/night";
import { TextButton } from "../components/bits";
import { EventRow } from "../components/EventRow";
import { Moon } from "../components/Moon";
import { calendarLink } from "../api";
import { clock, dayName, dayOnly } from "../format";
import { lang, locale, type MsgKey, t } from "../i18n";
import { go, goFeed, FEED_ID } from "../nav";
import { local } from "@/shared/night";
import { setPrefs } from "../store";
import { Button, BusyButton, buttonClass, ErrorText, Input } from "../ui";

const utc = (d: string) => new Date(`${d}T00:00:00Z`), say = (d: string, o: Intl.DateTimeFormatOptions) => utc(d).toLocaleDateString(locale, { ...o, timeZone: "UTC" }), MONDAY = "2027-01-04";
const next = (m: string, by: 1 | -1) => addDays(`${m}-01`, by > 0 ? 31 : -1).slice(0, 7);

/** A month at a time: the moon each night, a ring where something is on, and a band over the dark week. */
function Month({ month, today, last, events, chosen, onMonth, onDay: pick }: { month: string; today: string; last: string; events: SkyEvent[]; chosen: string | null; onMonth: (m: string) => void; onDay: (d: string) => void }) {
  const first = `${month}-01`, days = Array.from({ length: Number(addDays(`${next(month, 1)}-01`, -1).slice(8)) }, (_, i) => addDays(first, i)), lead = (utc(first).getUTCDay() + 6) % 7;
  const arrow = "size-11 rounded-full text-2xl leading-none disabled:opacity-30 focus-visible:outline-2 focus-visible:outline-ring";
  return (
    <div className="mt-4 rounded-card bg-card p-3">
      <div className="flex items-center justify-between">
        <button type="button" className={arrow} aria-label={t("form.before")} disabled={month <= today.slice(0, 7)} onClick={() => onMonth(next(month, -1))}>‹</button>
        <h2 aria-live="polite" className="text-xl first-letter:uppercase">{say(first, { month: "long", year: "numeric" })}</h2>
        <button type="button" className={arrow} aria-label={t("form.after")} disabled={month >= last.slice(0, 7)} onClick={() => onMonth(next(month, 1))}>›</button>
      </div>
      <div className="grid grid-cols-7 gap-y-1 text-center tabular-nums">
        {Array.from({ length: 7 }, (_, i) => <span key={i} className="text-sm text-muted-foreground">{say(addDays(MONDAY, i), { weekday: "short" }).slice(0, 2)}</span>)}
        {days.map((d, i) => {
          const on = events.filter((e) => onDay(e, d)), mark = on.find((e) => e.kind !== "dark" ? e.best === d && e.kind !== "aurora" : e.name !== "newMoon" && e.best === d), dark = on.find((e) => e.name === "newMoon"), m = moonOn(d);
          return (
            <button key={d} type="button" aria-pressed={chosen === d} aria-label={`${say(d, { day: "numeric", month: "long" })}${on.length ? `, ${on.map((e) => eventWords(e, lang).title).join(", ")}` : ""}`} style={i ? undefined : { gridColumnStart: lead + 1 }} onClick={() => pick(d)}
              className={`grid h-13 place-items-center content-center gap-1 text-sm focus-visible:outline-2 focus-visible:outline-ring ${d < today ? "opacity-35" : ""} ${dark ? `bg-background ${d === dark.date || utc(d).getUTCDay() === 1 || i === 0 ? "rounded-l-2xl" : ""} ${d === dark.to || utc(d).getUTCDay() === 0 || i === days.length - 1 ? "rounded-r-2xl" : ""}` : ""}`}>
              <span className={`grid size-7 place-items-center rounded-full leading-none ${mark ? "bg-signature font-bold text-(--sky-1)" : chosen === d ? "outline-2 outline-foreground" : ""} ${chosen === d && mark ? "outline-2 outline-offset-2 outline-signature" : ""} ${d === today ? "font-bold underline underline-offset-4" : ""}`}>{i + 1}</span>
              <Moon {...m} className="size-3" />
            </button>
          );
        })}
      </div>
      <p className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-sm text-muted-foreground"><span><i className="mr-1.5 inline-block size-3 rounded-full bg-signature align-[-1px]" />{t("ev.keyEvent")}</span>{events.some((e) => e.name === "newMoon") && <span><i className="mr-1.5 inline-block h-3 w-5 rounded-full bg-background align-[-1px]" />{t("ev.keyDark")}</span>}</p>
    </div>
  );
}

/** The same in the phone's own calendar, through a secret link that it asks now and then. */
function Subscribe() {
  const [link, setLink] = useState<CalendarResponse | null>(null), [busy, setBusy] = useState(false), [failed, setFailed] = useState(false), [copied, setCopied] = useState(false);
  useEffect(() => { let on = true; calendarLink().then((l) => { if (on) setLink(l); }, () => { /* without network it can only be tried */ }); return () => { on = false; }; }, []);
  const ask = (method: "POST" | "DELETE") => { setBusy(true); setFailed(false); calendarLink(method, lang).then(setLink, () => setFailed(true)).finally(() => setBusy(false)); };
  const url = link?.enabled ? link.url : "", webcal = url.replace(/^https?:/, "webcal:"), at = link?.enabled ? link.fetchedAt : null;
  const copy = async () => { try { await navigator.clipboard.writeText(url); setCopied(true); setTimeout(() => setCopied(false), 2000); } catch { /* it can be marked by hand */ } };
  return (
    <section id={FEED_ID} className="mt-8">
      <h2 className="text-xl">{t("feed.title")}</h2>
      <p className="mt-1 text-muted-foreground">{t("feed.text")}</p>
      {!url ? <BusyButton size="lg" className="mt-3 w-full" busy={busy} onClick={() => ask("POST")}>{t("feed.make")}</BusyButton> : (
        <div className="mt-3 grid gap-3 rounded-card bg-card p-4">
          <Input readOnly value={url} aria-label={t("feed.link")} onFocus={(e) => e.currentTarget.select()} />
          <div className="flex flex-wrap gap-2">
            <a className={buttonClass("primary")} href={webcal}>{t("feed.apple")}</a>
            <a className={buttonClass("outline")} target="_blank" rel="noreferrer" href={`https://calendar.google.com/calendar/r?cid=${encodeURIComponent(webcal)}`}>{t("feed.google")}</a>
            <Button variant="outline" onClick={() => void copy()}>{t(copied ? "feed.copied" : "feed.copy")}</Button>
          </div>
          <p className="text-sm text-muted-foreground">{t("feed.hint")} {at ? t("feed.fetched", { at: `${dayOnly(local(at).date)} ${clock(at)}` }) : t("feed.waiting")}</p>
          <div className="flex gap-5 text-sm"><TextButton disabled={busy} onClick={() => ask("POST")}>{t("feed.again")}</TextButton><TextButton disabled={busy} onClick={() => ask("DELETE")}>{t("feed.off")}</TextButton></div>
        </div>
      )}
      <ErrorText>{failed ? t("feed.failed") : null}</ErrorText>
    </section>
  );
}

export function Events({ events, kinds, today }: { /** Those that are wanted. */ events: SkyEvent[]; kinds: EventKind[]; today: string }) {
  const [month, setMonth] = useState(today.slice(0, 7)), [day, setDay] = useState<string | null>(null);
  const last = addDays(today, 364);
  const here = day ? events.filter((e) => onDay(e, day)) : events.filter((e) => e.date.slice(0, 7) <= month && (e.to ?? e.date).slice(0, 7) >= month && ahead(e, today));
  const big = events.filter((e) => e.big && e.date.slice(0, 7) > month);
  const flip = (k: EventKind) => setPrefs({ events: EVENT_KINDS.filter((x) => (x === k) !== kinds.includes(x)) });
  return (
    <>
      <TextButton onClick={() => go({ tab: "tonight", item: null })}>{t("item.back")}</TextButton>
      <div className="flex items-center justify-between gap-3"><h1 className="text-3xl md:text-4xl">{t("ev.title")}</h1><TextButton onClick={() => goFeed()}>{t("feed.make")}</TextButton></div>
      <Month month={month} today={today} last={last} events={events} chosen={day} onMonth={(m) => { setMonth(m); setDay(null); }} onDay={(d) => setDay(d === day ? null : d)} />
      <h2 className="mt-6 text-xl first-letter:uppercase">{day ? dayName(day) : t("ev.inMonth", { m: say(`${month}-01`, { month: "long" }) })}</h2>
      {here.length ? <ul>{here.map((e) => <EventRow key={`${e.id}${day}`} e={e} today={today} open={!!day} />)}</ul> : <p className="mt-2 text-muted-foreground">{t(day ? "ev.noDay" : "ev.noMonth")}</p>}
      {!day && big.length > 0 && <><h2 className="mt-7 text-xl">{t("ev.big")}</h2><ul>{big.map((e) => <EventRow key={e.id} e={e} today={today} />)}</ul></>}
      <h2 className="mt-8 text-xl">{t("ev.kinds")}</h2>
      <p className="mt-1 text-muted-foreground">{t("ev.kindsText")}</p>
      <div className="mt-3 flex flex-wrap gap-1.5">{EVENT_KINDS.map((k) => <button key={k} type="button" aria-pressed={kinds.includes(k)} onClick={() => flip(k)} className={`min-h-11 rounded-full border px-3.5 focus-visible:outline-2 focus-visible:outline-ring ${kinds.includes(k) ? "border-signature bg-card font-semibold" : "border-border text-muted-foreground"}`}>{t(`ev.kind.${k}` as MsgKey)}</button>)}</div>
      <Subscribe />
    </>
  );
}
/** The next few, on tonight. */
export function Ahead({ events, today }: { events: SkyEvent[]; today: string }) {
  return (
    <section className="mt-7">
      <h2 className="text-xl">{t("ev.ahead")}</h2>
      <ul>{events.filter((e) => ahead(e, today)).slice(0, 3).map((e) => <EventRow key={e.id} e={e} today={today} />)}</ul>
      <Button variant="outline" size="lg" className="mt-2 w-full" onClick={() => go({ tab: "events", item: null })}>{t("ev.all")}</Button>
    </section>
  );
}
