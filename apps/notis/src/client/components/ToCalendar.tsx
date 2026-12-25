import { useState } from "react";
import { type CalendarEvent, MAX_EVENT_TITLE, type Note } from "@/shared/api";
import { eventsIn } from "@/shared/remind";
import { calendarLink } from "../api";
import { dateLabel, momentLabel } from "../format";
import { t } from "../i18n";
import { cn, ErrorText } from "../ui";
import { CalendarIcon } from "./icons";
import { lineOf } from "./NoteText";

/**
 * On an iPhone's home screen a calendar file opened in the app is a blank page; Safari knows what to do with it.
 * This is how a web app asks for Safari.
 */
const inSafari = (path: string) => ((navigator as { standalone?: boolean }).standalone ? `x-safari-${window.location.origin}${path}` : path);

/** Offers the phone's own calendar for each day the note names, or for its reminder when it names none. */
export function ToCalendar({ note, now, className }: { note: Note; now: number; className: string }) {
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const named = eventsIn(note.text.slice(0, 5000), note.createdAt, now);
  const events: CalendarEvent[] = named.length ? named : note.remindAt !== null && note.remindAt > now ? [{ title: lineOf(note).slice(0, MAX_EVENT_TITLE), start: note.remindAt }] : [];
  if (!events.length) return null;
  const put = async (event: CalendarEvent) => {
    setBusy(true);
    setFailed(false);
    try { window.location.href = inSafari(await calendarLink(note.id, event)); } catch { setFailed(true); }
    setBusy(false);
  };
  return (
    <section className="mt-5">
      <h2 className="text-sm font-semibold text-muted-foreground">{t("calendar.title")}</h2>
      <div className="mt-2 flex flex-wrap gap-2">
        {events.map((e, i) => (
          <button key={i} type="button" disabled={busy} onClick={() => void put(e)} className={cn(className, "max-w-full border border-border pl-3 text-muted-foreground disabled:opacity-45")}>
            <CalendarIcon className="size-4 shrink-0" /><span className="shrink-0">{"day" in e ? dateLabel(e.day) : momentLabel(e.start, now)}</span>
            {events.length > 1 && <span className="min-w-0 truncate">{e.title}</span>}
          </button>
        ))}
      </div>
      <ErrorText>{failed && t("error.network")}</ErrorText>
    </section>
  );
}
