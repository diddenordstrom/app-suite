import { useState } from "react";
import { addDays } from "@/shared/night";
import { locale, t } from "../i18n";

const utc = (date: string) => new Date(`${date}T00:00:00Z`);
const say = (date: string, o: Intl.DateTimeFormatOptions) => utc(date).toLocaleDateString(locale, { ...o, timeZone: "UTC" });
const MONDAY = "2027-01-04";

/** Our own: the phone's calendar is white, and this one is used in the middle of the night. Days to come can't be chosen. */
export function Calendar({ value, today, onChange }: { value: string; today: string; onChange: (date: string) => void }) {
  const [month, setMonth] = useState(value.slice(0, 7));
  const first = `${month}-01`, before = addDays(first, -1).slice(0, 7), after = addDays(first, 31).slice(0, 7);
  const lead = (utc(first).getUTCDay() + 6) % 7, days = Array.from({ length: Number(addDays(`${after}-01`, -1).slice(8)) }, (_, i) => addDays(first, i));
  const arrow = "size-11 rounded-full text-2xl leading-none disabled:opacity-30 focus-visible:outline-2 focus-visible:outline-ring";
  return (
    <div>
      <div className="flex items-center justify-between">
        <button type="button" className={arrow} aria-label={t("form.before")} onClick={() => setMonth(before)}>‹</button>
        <b aria-live="polite" className="font-semibold">{say(first, { month: "long", year: "numeric" })}</b>
        <button type="button" className={arrow} aria-label={t("form.after")} disabled={after > today.slice(0, 7)} onClick={() => setMonth(after)}>›</button>
      </div>
      <div className="grid grid-cols-7 text-center tabular-nums">
        {Array.from({ length: 7 }, (_, i) => <span key={i} className="text-sm text-muted-foreground">{say(addDays(MONDAY, i), { weekday: "short" }).slice(0, 2)}</span>)}
        {days.map((d, i) => (
          <button key={d} type="button" disabled={d > today} aria-pressed={d === value} aria-label={say(d, { day: "numeric", month: "long", year: "numeric" })} style={i ? undefined : { gridColumnStart: lead + 1 }} onClick={() => onChange(d)}
            className={`h-11 rounded-full disabled:opacity-30 focus-visible:outline-2 focus-visible:outline-ring ${d === value ? "bg-primary font-bold text-primary-foreground" : ""} ${d === today ? "font-bold underline underline-offset-4" : ""}`}>{i + 1}</button>
        ))}
      </div>
    </div>
  );
}
