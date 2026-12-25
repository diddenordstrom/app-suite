import type { Note } from "@/shared/api";
import { lineOf as textLine, parseList } from "@/shared/list";
import { heading, plain } from "@/shared/markdown";
import { isAim, marked } from "@/shared/rows";
import { markTags } from "@/shared/tags";
import { t } from "../i18n";
import { useStore } from "../store";

/** Text with its tags in ink of their own, so they need not be repeated below. */
export const Tagged = ({ text }: { text: string }) => <>{markTags(text).map((p, i) => (p.tag ? <span key={i} className="text-signature">{p.text}</span> : p.text))}</>;

const SHOWN = 4;
/** A note as it stands in the heap: its text, or a list's title and what is left on it. */
export function NoteText({ note }: { note: Note }) {
  const { listen } = useStore().rules;
  const list = parseList(note.text);
  if (!list) {
    // Marks are for the open note; here the words are enough. A heading first is the note's title.
    const top = heading(note.text);
    const rest = plain((top?.rest ?? note.text).slice(0, 1200));
    // What is in the lists is underlined, and struck when it is done; in a text without other marks, that is.
    const parts = !top && note.tags.some(isAim) && note.text.length <= 1200 && !/^\s*(?:[-*+>] |```|\||\d+[.)] )|[*_`[]/m.test(note.text) ? marked(note, listen) : null;
    return (
      <div className="font-display text-xl leading-7 wrap-break-word">
        {top && <p className="font-medium"><Tagged text={top.title} /></p>}
        {rest && <p className={top ? "line-clamp-3 text-lg leading-7 whitespace-pre-line text-muted-foreground" : "line-clamp-6 whitespace-pre-line"}>{parts ? parts.map((p, i) => (p.row ? <span key={i} className={p.row === "done" ? "text-muted-foreground line-through" : "heard"}><Tagged text={p.text} /></span> : <Tagged key={i} text={p.text} />)) : <Tagged text={rest} />}</p>}
      </div>
    );
  }
  const left = list.items.filter((i) => !i.done);
  return (
    <div className="font-display text-xl leading-7 wrap-break-word">
      <p className="flex items-baseline gap-3"><span className="min-w-0 flex-1 font-medium"><Tagged text={plain(list.title) || t("list.untitled")} /></span>
        <span className="shrink-0 font-sans text-sm text-muted-foreground">{left.length ? t("list.done", { done: list.items.length - left.length, all: list.items.length }) : t("list.allDone")}</span></p>
      <ul className="mt-1 text-lg leading-7 text-muted-foreground">
        {left.slice(0, SHOWN).map((i, k) => <li key={k} className="flex gap-2.5"><span aria-hidden="true" className="mt-[7px] size-3.5 shrink-0 border-[1.5px] border-current" /><span className="min-w-0"><Tagged text={i.text} /></span></li>)}
        {left.length > SHOWN && <li className="pl-6">{t("list.more", { count: left.length - SHOWN })}</li>}
      </ul>
    </div>
  );
}

/** What is happening to something said, until its text is there. */
export function recordingState(note: Note, unsent: boolean): string | null {
  if (note.recordings.some((r) => r.status === "waiting")) return t(unsent ? "note.queued" : "note.waiting");
  return note.recordings.some((r) => r.status === "failed") ? t("note.failed") : null;
}
/** A note in one line, for links and choices. */
export const lineOf = (note: Note): string => textLine(note.text) || t(note.pictures.length ? "note.picture" : "note.noText");
