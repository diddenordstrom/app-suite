import { useState } from "react";
import { Link } from "react-router-dom";
import type { Note } from "@/shared/api";
import { at, MORNING, remindOffers } from "@/shared/remind";
import { addDays, localDay } from "@/shared/when";
import { momentLabel } from "../format";
import { t } from "../i18n";
import { act, offerUndo } from "../store";
import { cn } from "../ui";
import { BellIcon, CloseIcon, PlusIcon } from "./icons";
import { lineOf } from "./NoteText";
import { textButton } from "./Page";
import { ToCalendar } from "./ToCalendar";
import { useNow } from "./useNow";

export const remind = (note: Note, remindAt: number | null) => void act({ kind: "update", id: note.id, remindAt });
const chip = "inline-flex min-h-11 items-center gap-2 rounded-full px-4 text-base focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring";
/** What a datetime-local field reads. */
const fieldTime = (ms: number) => `${localDay(ms)}T${new Date(ms).toTimeString().slice(0, 5)}`;
const silent = () => typeof Notification === "undefined" || Notification.permission !== "granted";

/** When to be told of a note: what the note itself says is offered first. */
export function Reminder({ note, before }: { note: Note; before: () => void }) {
  const now = useNow();
  const [picking, setPicking] = useState(false);
  const set = (ms: number | null) => { before(); remind(note, ms); setPicking(false); };
  return (
    <section>
      <h2 className="text-sm font-semibold text-muted-foreground">{t("remind.title")}</h2>
      <div className="mt-2 flex flex-wrap gap-2">
        {note.remindAt !== null ? (
          <span className={cn(chip, "gap-0 bg-signature-soft pr-0 font-medium text-signature-foreground")}>
            <button type="button" className="inline-flex min-h-11 items-center gap-2" onClick={() => setPicking(!picking)}><BellIcon className="size-4" />{momentLabel(note.remindAt, now)}</button>
            <button type="button" aria-label={t("remind.remove")} onClick={() => set(null)} className="inline-flex size-11 items-center justify-center rounded-full focus-visible:outline-2 focus-visible:outline-ring"><CloseIcon className="size-3.5" /></button>
          </span>
        ) : (
          <>
            {remindOffers(note.text, note.createdAt, now).map((ms) => <button key={ms} type="button" onClick={() => set(ms)} className={cn(chip, "border border-border pl-3 text-muted-foreground")}><PlusIcon className="size-4" />{momentLabel(ms, now)}</button>)}
            <button type="button" onClick={() => setPicking(!picking)} className={cn(chip, "px-2 text-muted-foreground underline underline-offset-4")}>{t("remind.other")}</button>
          </>
        )}
      </div>
      <ToCalendar note={note} now={now} className={chip} />
      {picking && (
        <form className="mt-2 flex items-end gap-4" onSubmit={(e) => { e.preventDefault(); const ms = new Date(String(new FormData(e.currentTarget).get("when"))).getTime(); if (ms) set(ms); }}>
          <label className="flex-1 text-sm text-muted-foreground">{t("remind.when")}
            <input name="when" type="datetime-local" required defaultValue={fieldTime(note.remindAt ?? at(addDays(localDay(now), 1), MORNING))} className="h-12 w-full border-0 border-b border-foreground bg-transparent text-base text-foreground outline-none" />
          </label>
          <button type="submit" className={textButton}>{t("remind.save")}</button>
        </form>
      )}
      {note.remindAt !== null && silent() && <p className="mt-2 text-sm text-muted-foreground">{t("remind.silent")} <Link to="/installningar" className="text-signature underline underline-offset-4">{t("remind.turnOn")}</Link></p>}
    </section>
  );
}

/** What has come due, first on the heap until it is done or put off. */
export function Due({ notes }: { notes: Note[] }) {
  if (!notes.length) return null;
  const done = (n: Note) => { remind(n, null); offerUndo(t("remind.done", { note: lineOf(n) }), () => remind(n, n.remindAt)); };
  const later = (n: Note) => { const to = at(addDays(localDay(Date.now()), 1), MORNING); remind(n, to); offerUndo(t("remind.moved", { when: momentLabel(to, Date.now()) }), () => remind(n, n.remindAt)); };
  return (
    <section aria-label={t("remind.due")} className="border-b border-foreground pt-5 pb-1">
      <h2 className="text-sm font-semibold text-muted-foreground">{t("remind.due")}</h2>
      <ul className="divide-y divide-border">
        {notes.map((n) => (
          <li key={n.id} className="py-2">
            <Link to={`/lapp/${n.id}`} className="block py-1 font-display text-2xl leading-8 font-medium tracking-tight wrap-break-word focus-visible:outline-2 focus-visible:outline-ring">{lineOf(n)}</Link>
            <div className="flex gap-7">
              <button type="button" className={textButton} onClick={() => done(n)}>{t("remind.finish")}</button>
              <button type="button" className={cn(textButton, "text-muted-foreground")} onClick={() => later(n)}>{t("remind.later")}</button>
            </div>
          </li>
        ))}
      </ul>
    </section>
  );
}
