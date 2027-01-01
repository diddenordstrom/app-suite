import { noteTime } from "@/shared/happened";
import { useState } from "react";
import { Link } from "react-router-dom";
import { dayLabel } from "../format";
import { t } from "../i18n";
import { type Found, tick } from "../lists";
import { cn } from "../ui";
import { Tagged } from "./NoteText";

/** How long a ticked row stays where it was, so that one sees which it was. */
const STAY_MS = 450;
const quiet = "min-h-11 text-base text-muted-foreground focus-visible:outline-2 focus-visible:outline-ring";

export const Box = ({ on }: { on: boolean }) => (
  <span aria-hidden="true" className={cn("flex size-5.5 items-center justify-center border-[1.5px] border-foreground", on && "bg-foreground text-background")}>
    {on && <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3.4" className="size-4"><path d="M4 12.5l5.500 5.500L20 6.500" /></svg>}
  </span>
);
export const boxButton = "-ml-3 flex w-12 shrink-0 touch-manipulation justify-center pt-4 focus-visible:outline-2 focus-visible:outline-ring";

/** Errands from many notes. The box says it is done; the words open the note they were said in. */
export function Rows({ rows, empty }: { rows: Found[]; empty: string }) {
  const [open, setOpen] = useState(false);
  const [leaving, setLeaving] = useState<ReadonlySet<string>>(new Set());
  const key = ({ note, row }: Found) => `${note.id} ${row.from} ${row.text}`;
  const press = (f: Found) => {
    if (f.row.done) return tick(f, false);
    const k = key(f);
    if (leaving.has(k)) return;
    setLeaving((x) => new Set([...x, k]));
    setTimeout(() => { tick(f, true); setLeaving((x) => new Set([...x].filter((y) => y !== k))); }, STAY_MS);
  };
  const line = (f: Found) => {
    const on = f.row.done || leaving.has(key(f));
    return (
      <li key={key(f)} className={cn("flex border-b border-border", on && "text-muted-foreground")}>
        <button type="button" role="checkbox" aria-checked={on} aria-label={f.row.text} onClick={() => press(f)} className={boxButton}><Box on={on} /></button>
        <Link to={`/lapp/${f.note.id}`} className="min-w-0 flex-1 py-3 pl-1 font-display text-xl leading-7 wrap-break-word focus-visible:outline-2 focus-visible:outline-ring">
          <span className={on ? "line-through" : ""}><Tagged text={f.row.text} /></span>
          <span className="block font-sans text-sm leading-5 text-muted-foreground">{t("rows.from", { day: dayLabel(noteTime(f.note)).toLocaleLowerCase() })}</span>
        </Link>
      </li>
    );
  };
  const left = rows.filter((f) => !f.row.done);
  const done = rows.filter((f) => f.row.done);
  return (
    <>
      {left.length > 0 ? <ul>{left.map(line)}</ul> : <p className="py-4 font-display text-lg leading-7 text-muted-foreground text-pretty">{done.length ? t("rows.allDone") : empty}</p>}
      {done.length > 0 && <button type="button" aria-expanded={open} className={quiet} onClick={() => setOpen(!open)}>{t(open ? "list.hideDone" : "list.showDone", { count: done.length })}</button>}
      {open && <ul>{done.map(line)}</ul>}
    </>
  );
}
