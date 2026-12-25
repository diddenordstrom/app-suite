import { useState } from "react";
import { Link } from "react-router-dom";
import { TELL } from "@/shared/api";
import { tagKey, tagsNotIn } from "@/shared/tags";
import { NewBar } from "../components/NewBar";
import { lineOf, NoteText, recordingState } from "../components/NoteText";
import { Page, TagList, Title } from "../components/Page";
import { Box, boxButton } from "../components/Rows";
import { t } from "../i18n";
import { told, toTell } from "../lists";
import { useStore } from "../store";
import { Back } from "./Lists";

/** How long a ticked row stays, so that one sees which it was. */
const STAY_MS = 450;

/** What there is to tell: the notes with that tag. The box says it is told; the rest of the row opens the note. */
export function TellPage() {
  const { notes, unsent, loaded } = useStore();
  const [leaving, setLeaving] = useState<ReadonlySet<string>>(new Set());
  const rows = notes.filter(toTell);
  const tick = (id: string) => {
    if (leaving.has(id)) return;
    setLeaving((x) => new Set([...x, id]));
    setTimeout(() => { told(id); setLeaving((x) => new Set([...x].filter((y) => y !== id))); }, STAY_MS);
  };
  return (
    <Page className="pb-32">
      <Back />
      <Title className="mt-1 mb-3 text-5xl tracking-tighter">{t("tell.title")}</Title>
      <ul className="border-t border-foreground">
        {rows.map((n) => {
          const done = leaving.has(n.id);
          const tags = tagsNotIn(n.text, n.tags).filter((x) => tagKey(x) !== TELL);
          const state = recordingState(n, unsent.has(n.id));
          return (
            <li key={n.id} className="flex border-b border-border">
              <button type="button" role="checkbox" aria-checked={done} aria-label={t("tell.tick", { item: lineOf(n) })} onClick={() => tick(n.id)} className={boxButton}>
                <Box on={done} />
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
