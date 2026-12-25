import { useState } from "react";
import { type Day, MAX_DAYS } from "@/shared/api";
import { fullDate } from "../format";
import { t } from "../i18n";
import { offerUndo } from "../store";
import { cn } from "../ui";
import { CloseIcon } from "./icons";
import { textButton } from "./Page";

/** Days worth remembering, in the user's own words. */
export function DayEditor({ days, save }: { days: Day[]; save: (days: Day[]) => void }) {
  const [editing, setEditing] = useState<Day | null>(null);
  const put = (d: Day) => { save([...days.filter((x) => x.id !== d.id), d].sort((a, b) => (a.date.slice(5) < b.date.slice(5) ? -1 : 1))); setEditing(null); };
  return (
    <section>
      <h3 className="text-sm text-muted-foreground">{t("days.title")}</h3>
      <ul>
        {days.filter((d) => d.id !== editing?.id).map((d) => (
          <li key={d.id} className="flex items-center border-b border-border">
            <button type="button" onClick={() => setEditing(d)} className="min-h-12 flex-1 py-2 text-left text-base focus-visible:outline-2 focus-visible:outline-ring">{d.label} <span className="text-muted-foreground">{fullDate(d.date)}{d.yearly && `, ${t("days.yearlyShort")}`}</span></button>
            <button type="button" aria-label={t("days.remove", { label: d.label })} onClick={() => { save(days.filter((x) => x.id !== d.id)); offerUndo(t("days.removed", { label: d.label }), () => save(days)); }} className="-mr-3 inline-flex size-12 shrink-0 items-center justify-center text-muted-foreground focus-visible:outline-2 focus-visible:outline-ring"><CloseIcon className="size-4" /></button>
          </li>
        ))}
      </ul>
      {editing ? <DayForm key={editing.id} day={editing} onSave={put} onCancel={() => setEditing(null)} />
        : days.length < MAX_DAYS && <button type="button" className={textButton} onClick={() => setEditing({ id: crypto.randomUUID(), label: "", date: "", yearly: true })}>{t("days.add")}</button>}
    </section>
  );
}

function DayForm({ day, onSave, onCancel }: { day: Day; onSave: (d: Day) => void; onCancel: () => void }) {
  const [d, setDay] = useState(day);
  const ok = !!d.label.trim() && !!d.date;
  const field = "h-12 w-full border-0 border-b border-border bg-transparent text-base text-foreground outline-none focus:border-foreground";
  return (
    <form className="mt-2 grid gap-4 border-l border-foreground pl-4" onSubmit={(e) => { e.preventDefault(); if (ok) onSave({ ...d, label: d.label.trim() }); }}>
      <label className="block text-sm text-muted-foreground">{t("days.label")}<input autoFocus value={d.label} maxLength={60} onChange={(e) => setDay({ ...d, label: e.target.value })} autoComplete="off" className={field} /></label>
      <label className="block text-sm text-muted-foreground">{t("days.date")}<input type="date" value={d.date} onChange={(e) => setDay({ ...d, date: e.target.value })} className={field} /></label>
      <label className="flex min-h-11 items-center gap-3 text-base"><input type="checkbox" checked={d.yearly} onChange={(e) => setDay({ ...d, yearly: e.target.checked })} className="size-5 accent-foreground" />{t("days.yearly")}</label>
      <div className="flex gap-7"><button type="submit" disabled={!ok} className={cn(textButton, "disabled:opacity-45")}>{t("days.save")}</button><button type="button" className={cn(textButton, "text-muted-foreground")} onClick={onCancel}>{t("common.cancel")}</button></div>
    </form>
  );
}
