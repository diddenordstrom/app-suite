import { useState } from "react";
import type { SkyEvent } from "@/shared/events";
import { eventWords } from "@/shared/eventTexts";
import { lang, locale, t } from "../i18n";
import { go } from "../nav";

const say = (date: string, o: Intl.DateTimeFormatOptions) => new Date(`${date}T00:00:00Z`).toLocaleDateString(locale, { ...o, timeZone: "UTC" }).replace(".", "");
/** "4–10" within a month, "26 jan – 11 feb" over two. */
const span = (e: SkyEvent) => (!e.to ? null : e.to.slice(0, 7) === e.date.slice(0, 7) ? `${Number(e.date.slice(8))}–${Number(e.to.slice(8))}` : null);

/** The day first and large, since that is what one looks for. */
export function EventRow({ e, today, open: first = false }: { e: SkyEvent; today: string; open?: boolean }) {
  const words = eventWords(e, lang), [open, setOpen] = useState(first), on = e.date <= today && today <= (e.to ?? e.date), days = Math.round((Date.parse(e.date) - Date.parse(today)) / 864e5), two = e.to && !span(e);
  return (
    <li className="border-b border-border last:border-0">
      <button type="button" aria-expanded={open} onClick={() => setOpen(!open)} className="grid w-full grid-cols-[4.25rem_minmax(0,1fr)] items-start gap-3 py-3 text-left focus-visible:outline-2 focus-visible:outline-ring">
        <span className="text-center leading-none">
          <b className={`block font-display font-normal tabular-nums ${span(e) || two ? "pt-1 text-xl" : "text-3xl"} ${e.big ? "text-signature-foreground" : ""}`}>{two ? say(e.date, { day: "numeric" }) : (span(e) ?? Number(e.date.slice(8)))}</b>
          <span className="mt-1 block text-sm text-muted-foreground">{two ? `${say(e.date, { month: "short" })}–${say(e.to!, { month: "short" })}` : say(e.date, span(e) ? { month: "short" } : { month: "short", weekday: "short" }).split(" ").reverse().join(" ")}</span>
        </span>
        <span>
          <b className="block font-display text-xl leading-tight font-normal">{words.title}</b>
          <span className="text-sm text-muted-foreground">{on ? (e.to ? t("ev.now", { d: say(e.to, { day: "numeric", month: "long" }) }) : t("ev.tonight")) : days === 1 ? t("ev.tomorrow") : t(days < 60 ? "ev.days" : "ev.months", { n: days < 60 ? days : Math.round(days / 30.4) })}</span>
          {open && <span className="mt-1.5 block">{words.text}</span>}
        </span>
      </button>
      {open && e.item && <div className="-mt-2 pb-2 pl-20"><button type="button" onClick={() => go({ item: e.item })} className="min-h-11 underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-ring">{t("item.read")}</button></div>}
    </li>
  );
}
