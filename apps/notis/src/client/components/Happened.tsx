import { useState } from "react";
import type { Note } from "@/shared/api";
import { pastDaysIn } from "@/shared/happened";
import { localDay } from "@/shared/when";
import { dayLabel, fullDate } from "../format";
import { t } from "../i18n";
import { act } from "../store";
import { cn } from "../ui";
import { CalendarIcon, CloseIcon, PlusIcon } from "./icons";
import { textButton } from "./Page";

const chip = "inline-flex min-h-11 items-center gap-2 rounded-full px-4 text-base focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring";

/** The day a note is about, when it was not the day it was written. Days the text names are offered, never set. */
export function Happened({ note, before }: { note: Note; before: () => void }) {
  const [picking, setPicking] = useState(false);
  const set = (happenedOn: string | null) => { before(); void act({ kind: "update", id: note.id, happenedOn }); setPicking(false); };
  const offers = pastDaysIn(note.text, localDay(note.createdAt));
  return (
    <section>
      <h2 className="text-sm font-semibold text-muted-foreground">{t("happened.title")}</h2>
      <div className="mt-2 flex flex-wrap items-center gap-2">
        {note.happenedOn !== null ? (
          <>
            <span className={cn(chip, "gap-0 bg-signature-soft pr-0 font-medium text-signature-foreground")}>
              <button type="button" className="inline-flex min-h-11 items-center gap-2" onClick={() => setPicking(!picking)}><CalendarIcon className="size-4" />{fullDate(note.happenedOn)}</button>
              <button type="button" aria-label={t("happened.remove")} onClick={() => set(null)} className="inline-flex size-11 items-center justify-center rounded-full focus-visible:outline-2 focus-visible:outline-ring"><CloseIcon className="size-3.5" /></button>
            </span>
            <span className="text-sm text-muted-foreground">{t("happened.written", { day: dayLabel(note.createdAt).toLocaleLowerCase() })}</span>
          </>
        ) : (
          <>
            {offers.map((day) => <button key={day} type="button" onClick={() => set(day)} className={cn(chip, "border border-border pl-3 text-muted-foreground")}><PlusIcon className="size-4" />{fullDate(day)}</button>)}
            <button type="button" onClick={() => setPicking(!picking)} className={cn(chip, "px-2 text-muted-foreground underline underline-offset-4")}>{t(offers.length ? "happened.other" : "happened.pick")}</button>
          </>
        )}
      </div>
      {picking && (
        <form className="mt-2 flex items-end gap-4" onSubmit={(e) => { e.preventDefault(); const day = String(new FormData(e.currentTarget).get("day")); if (day) set(day); }}>
          <label className="flex-1 text-sm text-muted-foreground">{t("happened.day")}
            <input name="day" type="date" required max={localDay(Date.now())} defaultValue={note.happenedOn ?? offers[0] ?? localDay(note.createdAt)} className="h-12 w-full border-0 border-b border-foreground bg-transparent text-base text-foreground outline-none" />
          </label>
          <button type="submit" className={textButton}>{t("happened.save")}</button>
        </form>
      )}
    </section>
  );
}
