import { useMemo, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { tagTitle } from "@/shared/rows";
import { parseTag, tagKey } from "@/shared/tags";
import { NewBar } from "../components/NewBar";
import { Page, textButton, Title } from "../components/Page";
import { RenameTag } from "../components/RenameTag";
import { Rows } from "../components/Rows";
import { t } from "../i18n";
import { about, tagPath } from "../lists";
import { useStore } from "../store";
import { Days } from "./Heap";
import { Back, Part } from "./Lists";

const PAGE = 60;

/** What is left to do about something, and under it every note with its tag. */
export function TagPage() {
  const tag = parseTag(`#${useParams().name ?? ""}`) ?? "#";
  const { notes, rules, unsent, loaded } = useStore();
  const navigate = useNavigate();
  const [limit, setLimit] = useState(PAGE);
  const [renaming, setRenaming] = useState(false);
  const rows = useMemo(() => about(notes, rules.listen, rules.own, tag), [notes, rules, tag]);
  const own = useMemo(() => notes.filter((n) => n.tags.some((x) => tagKey(x) === tagKey(tag))), [notes, tag]);
  return (
    <Page className="pb-32">
      <Back />
      <Title className="mt-1 text-5xl tracking-tighter wrap-anywhere">{tagTitle(tag)}</Title>
      {rows.length > 0 && <Part title={t("todo.title")}><Rows rows={rows} empty="" /></Part>}
      <Part title={t("tag.notes")}>
        {own.length > 0 ? <Days notes={own.slice(0, limit)} unsent={unsent} /> : loaded && <p className="py-5 font-display text-lg leading-7 text-muted-foreground text-pretty">{t("tag.empty")}</p>}
        {own.length > limit && <button type="button" className={textButton} onClick={() => setLimit(limit + PAGE)}>{t("heap.more")}</button>}
      </Part>
      {own.length > 0 && <button type="button" className="mt-6 min-h-11 self-start text-left text-base text-muted-foreground focus-visible:outline-2 focus-visible:outline-ring" onClick={() => setRenaming(true)}>{t("rename.open", { tag })}</button>}
      {renaming && <RenameTag tag={tag} onClose={() => setRenaming(false)} onDone={(to) => navigate(to ? tagPath(to) : "/listor", { replace: true })} />}
      <NewBar tag={tag} />
    </Page>
  );
}
