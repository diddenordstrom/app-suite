import { useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { TELL } from "@/shared/api";
import { tagKey, tagsNotIn } from "@/shared/tags";
import { tellIn } from "@/shared/todo";
import { BackIcon } from "../components/icons";
import { NewBar } from "../components/NewBar";
import { lineOf, NoteText, recordingState } from "../components/NoteText";
import { IconAction, Page, TagList, textButton, Title } from "../components/Page";
import { t } from "../i18n";
import { told, toTell } from "../lists";
import { act, useStore } from "../store";

/** How long a ticked row stays, so that one sees which it was. */
const STAY_MS = 450;

/** What there is to tell: the notes with that tag. The box says it is told; the rest of the row opens the note. */
export function TellPage() {
  const { notes, unsent, loaded } = useStore();
  const navigate = useNavigate();
  const [text, setText] = useState("");
  const [leaving, setLeaving] = useState<ReadonlySet<string>>(new Set());
  const back = () => { if ((window.history.state as { idx?: number } | null)?.idx) navigate(-1); else navigate("/listor", { replace: true }); };
  const rows = notes.filter(toTell);
  const add = () => {
    const story = text.trim();
    if (!story) return;
    setText("");
    void act({ kind: "text", id: crypto.randomUUID(), text: tellIn(story, [], false) ?? story, tags: [TELL], createdAt: Date.now() });
  };
  const tick = (id: string) => {
    if (leaving.has(id)) return;
    setLeaving((x) => new Set([...x, id]));
    setTimeout(() => { told(id); setLeaving((x) => new Set([...x].filter((y) => y !== id))); }, STAY_MS);
  };
  return (
    <Page className="pb-32">
      <div><IconAction label={t("note.back")} onClick={back}><BackIcon /></IconAction></div>
      <Title className="mt-1 mb-3 text-5xl tracking-tighter">{t("tell.title")}</Title>
      <form className="flex border-b border-foreground" onSubmit={(e) => { e.preventDefault(); add(); }}>
        <input value={text} onChange={(e) => setText(e.target.value)} aria-label={t("tell.add")} placeholder={t("tell.add")} autoComplete="off" enterKeyHint="done"
          className="h-14 min-w-0 flex-1 border-0 bg-transparent font-display text-xl text-foreground outline-none placeholder:text-muted-foreground" />
        <button type="submit" className={`${textButton} shrink-0 pl-3.5`}>{t("common.add")}</button>
      </form>
      <ul>
        {rows.map((n) => {
          const done = leaving.has(n.id);
          const tags = tagsNotIn(n.text, n.tags).filter((x) => tagKey(x) !== TELL);
          const state = recordingState(n, unsent.has(n.id));
          return (
            <li key={n.id} className="flex border-b border-border">
              <button type="button" role="checkbox" aria-checked={done} aria-label={t("tell.tick", { item: lineOf(n) })} onClick={() => tick(n.id)} className="-ml-3 flex w-12 shrink-0 touch-manipulation justify-center pt-[17px] focus-visible:outline-2 focus-visible:outline-ring">
                <span aria-hidden="true" className={`flex size-5.5 items-center justify-center border-[1.5px] border-foreground ${done ? "bg-foreground text-background" : ""}`}>{done && <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3.4" className="size-4"><path d="M4 12.5l5.500 5.500L20 6.500" /></svg>}</span>
              </button>
              <Link to={`/lapp/${n.id}`} className={`min-w-0 flex-1 py-3.5 pl-1 focus-visible:outline-2 focus-visible:outline-ring ${done ? "text-muted-foreground line-through" : ""}`}>
                {n.text ? <NoteText note={n} /> : <p className="font-display text-xl leading-7 text-muted-foreground italic">{state ?? lineOf(n)}</p>}
                {tags.length > 0 && <p className="mt-1 text-sm wrap-break-word"><TagList tags={tags} /></p>}
              </Link>
            </li>
          );
        })}
      </ul>
      {loaded && !rows.length && <p className="py-5 font-display text-lg leading-7 text-muted-foreground text-pretty">{t("tell.empty")}</p>}
      <NewBar tag={TELL} />
    </Page>
  );
}
