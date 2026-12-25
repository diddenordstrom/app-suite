import { useMemo, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { parseList } from "@/shared/list";
import { parseTag, tagKey } from "@/shared/tags";
import { projectName } from "@/shared/todo";
import { BackIcon } from "../components/icons";
import { NewBar } from "../components/NewBar";
import { IconAction, Page, textButton, Title } from "../components/Page";
import { PlaceList } from "../components/PlaceList";
import { RenameTag } from "../components/RenameTag";
import { t } from "../i18n";
import { projectIn, projectPath } from "../lists";
import { act, now, offerUndo, useStore } from "../store";
import { Days } from "./Heap";
import { ListRows, Part } from "./Lists";

const PAGE = 60;
const quiet = "min-h-11 text-left text-base text-muted-foreground focus-visible:outline-2 focus-visible:outline-ring";

/** What is left to do, and under it everything written with the project's tag. */
export function ProjectPage() {
  const tag = parseTag(`#${useParams().name ?? ""}`) ?? "#";
  const { notes, rules, unsent, loaded } = useStore();
  const navigate = useNavigate();
  const [limit, setLimit] = useState(PAGE);
  const [renaming, setRenaming] = useState(false);
  const project = projectIn(rules, tag);
  const { lists, rest } = useMemo(() => {
    const about = notes.filter((n) => n.id !== project?.list && n.id !== rules.todo && n.id !== rules.talk && n.tags.some((x) => tagKey(x) === tagKey(tag)));
    const all = about.filter((n) => parseList(n.text));
    return { lists: all, rest: about.filter((n) => !all.includes(n)) };
  }, [notes, project?.list, rules.todo, rules.talk, tag]);
  const back = () => { if ((window.history.state as { idx?: number } | null)?.idx) navigate(-1); else navigate("/listor", { replace: true }); };
  if (!project) return loaded ? <Page className="gap-4"><p className="mt-16 font-display text-xl">{t("projects.missing")}</p><Link to="/listor" className={textButton}>{t("note.back")}</Link></Page> : null;
  const stop = () => {
    void act({ kind: "rules", rules: { ...rules, projects: rules.projects.filter((p) => p !== project) } });
    offerUndo(t("projects.stopped", { project: projectName(project.tag) }), () => { const r = now().rules; if (!projectIn(r, project.tag)) void act({ kind: "rules", rules: { ...r, projects: [...r.projects, project] } }); });
    navigate("/listor", { replace: true });
  };
  return (
    <Page className="pb-32">
      <div><IconAction label={t("note.back")} onClick={back}><BackIcon /></IconAction></div>
      <Title className="mt-1 text-5xl tracking-tighter wrap-anywhere">{projectName(project.tag)}</Title>
      <Part title={t("todo.title")}><PlaceList key={project.tag} place={project} /></Part>
      {lists.length > 0 && <Part title={t("lists.title")}><ListRows lists={lists} /></Part>}
      <Part title={t("projects.notes")}>
        {rest.length > 0 ? <Days notes={rest.slice(0, limit)} unsent={unsent} /> : <p className="py-5 font-display text-lg leading-7 text-muted-foreground text-pretty">{t("projects.empty")}</p>}
        {rest.length > limit && <button type="button" className={textButton} onClick={() => setLimit(limit + PAGE)}>{t("heap.more")}</button>}
      </Part>
      <div className="mt-6 flex flex-wrap gap-x-6">
        <button type="button" className={quiet} onClick={() => setRenaming(true)}>{t("rename.open", { tag: project.tag })}</button>
        <button type="button" className={quiet} onClick={stop}>{t("projects.stop")}</button>
      </div>
      {renaming && <RenameTag tag={project.tag} onClose={() => setRenaming(false)} onDone={(to) => navigate(to ? projectPath(to) : "/listor", { replace: true })} />}
      <NewBar tag={project.tag} />
    </Page>
  );
}
