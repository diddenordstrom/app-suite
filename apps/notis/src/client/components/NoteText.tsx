import type { Note } from "@/shared/api";
import { parseList } from "@/shared/list";
import { markTags } from "@/shared/tags";
import { t } from "../i18n";

/** Text with its tags in ink of their own, so they need not be repeated below. */
export const Tagged = ({ text }: { text: string }) => <>{markTags(text).map((p, i) => (p.tag ? <span key={i} className="text-signature">{p.text}</span> : p.text))}</>;

const SHOWN = 4;
/** A note as it stands in the heap: its text, or a list's title and what is left on it. */
export function NoteText({ note }: { note: Note }) {
  const list = parseList(note.text);
  if (!list) return <p className="line-clamp-6 font-display text-xl leading-7 whitespace-pre-line wrap-break-word"><Tagged text={note.text} /></p>;
  const left = list.items.filter((i) => !i.done);
  return (
    <div className="font-display text-xl leading-7 wrap-break-word">
      <p className="flex items-baseline gap-3"><span className="min-w-0 flex-1 font-medium"><Tagged text={list.title || t("list.untitled")} /></span>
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
export const lineOf = (note: Note): string => (parseList(note.text)?.title || note.text.split("\n")[0].replace(/(?:\s+[@#][\p{L}\p{N}_-]+)+$/u, "") || t("note.noText")).replace(/@(?=\p{L})/gu, "");
