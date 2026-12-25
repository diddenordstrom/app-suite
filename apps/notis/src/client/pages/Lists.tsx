import { useMemo, useState, type ReactNode } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { DIARY, MAX_TAG, type Note } from "@/shared/api";
import { lineOf, listText, parseList } from "@/shared/list";
import { tagUse } from "@/shared/search";
import { isPerson, parseTag, tagKey } from "@/shared/tags";
import { projectName } from "@/shared/todo";
import { BackIcon, PlusIcon } from "../components/icons";
import { ListEditor } from "../components/ListEditor";
import { NewBar } from "../components/NewBar";
import { IconAction, IconLink, inkButton, Page, Title } from "../components/Page";
import { PlaceList } from "../components/PlaceList";
import { Tabs } from "../components/Tabs";
import { t } from "../i18n";
import { listAt, projectIn, projectPath, TALK_PATH } from "../lists";
import { act, useStore } from "../store";
import { Dialog } from "../ui";

export const Part = ({ title, children }: { title: string; children: ReactNode }) => <section className="pt-6"><h2 className="border-b border-foreground pb-2 font-display text-2xl font-medium tracking-tight">{title}</h2>{children}</section>;
const more = "inline-flex min-h-12 items-center gap-2 text-base text-muted-foreground focus-visible:outline-2 focus-visible:outline-ring";
const Row = ({ to, name, left, any }: { to: string; name: string; left: number; /** Whether it has any rows at all. */ any: boolean }) => (
  <li className="border-b border-border"><Link to={to} className="flex min-h-14 items-center justify-between gap-4 py-2 font-display text-xl leading-7 focus-visible:outline-2 focus-visible:outline-ring"><span className="min-w-0 wrap-anywhere">{name}</span>{any && <span className="shrink-0 font-sans text-sm text-muted-foreground">{left ? t("todo.left", { count: left }) : t("list.allDone")}</span>}</Link></li>
);
export const ListRows = ({ lists }: { lists: Note[] }) => (
  <ul>{lists.map((n) => { const { items, title } = parseList(n.text)!; return <Row key={n.id} to={`/lapp/${n.id}`} name={title ? lineOf(n.text) : t("list.untitled")} left={items.filter((i) => !i.done).length} any />; })}</ul>
);

/** Loose things to do first, then projects, then every other list, with what there is to tell on top. */
export function Lists() {
  const { notes, rules } = useStore();
  const [making, setMaking] = useState<"project" | "list" | null>(null);
  const { projects, lists, talk } = useMemo(() => {
    const taken = new Set([rules.todo, rules.talk, ...rules.projects.map((p) => p.list)]);
    const followed = new Set(rules.projects.map((p) => tagKey(p.tag)));
    return {
      talk: listAt(notes, rules, "talk").list.items,
      projects: rules.projects.map((p) => { const { items } = listAt(notes, rules, p).list; return { p, left: items.filter((i) => !i.done).length, any: items.length > 0 }; }),
      // A project's lists are on its page.
      lists: notes.filter((n) => !taken.has(n.id) && !n.tags.some((x) => followed.has(tagKey(x))) && parseList(n.text)),
    };
  }, [notes, rules]);
  return (
    <Page className="pb-32">
      <Tabs />
      <h1 className="sr-only">{t("lists.title")}</h1>
      <PlaceList place={null} />
      <Part title={t("projects.title")}>
        <ul>{projects.map(({ p, left, any }) => <Row key={p.tag} to={projectPath(p.tag)} name={projectName(p.tag)} left={left} any={any} />)}</ul>
        <button type="button" className={more} onClick={() => setMaking("project")}><PlusIcon className="size-4" />{t("projects.new")}</button>
      </Part>
      <Part title={t("lists.title")}>
        <ul><Row to={TALK_PATH} name={t("tell.title")} left={talk.filter((i) => !i.done).length} any={talk.length > 0} /></ul>
        <ListRows lists={lists} />
        <button type="button" className={more} onClick={() => setMaking("list")}><PlusIcon className="size-4" />{t("lists.new")}</button>
      </Part>
      {making && <NameSheet what={making} onClose={() => setMaking(null)} />}
      <NewBar />
    </Page>
  );
}

function NameSheet({ what, onClose }: { what: "project" | "list"; onClose: () => void }) {
  const { notes, rules } = useStore();
  const navigate = useNavigate();
  const [name, setName] = useState("");
  const tag = parseTag(`#${name.replace(/^#/, "")}`);
  const offers = what === "project" ? tagUse(notes, Date.now(), (x) => !isPerson(x) && !projectIn(rules, x) && tagKey(x) !== tagKey(DIARY)).slice(0, 8) : [];
  const follow = (x: string) => {
    if (!projectIn(rules, x)) void act({ kind: "rules", rules: { ...rules, projects: [...rules.projects, { tag: x, list: null }] } });
    navigate(projectPath(x));
  };
  return (
    <Dialog open onClose={onClose} className="rounded-none sm:rounded-none" title={<span className="font-display text-2xl font-medium tracking-tight">{t(what === "project" ? "projects.new" : "lists.new")}</span>}>
      <form className="grid gap-5" onSubmit={(e) => { e.preventDefault(); if (what === "list") { if (name.trim()) navigate(`/listor/ny?namn=${encodeURIComponent(name.trim())}`); } else if (tag) follow(tag); }}>
        <label className="block text-sm text-muted-foreground">{t("lists.name")}
          <input autoFocus value={name} maxLength={what === "project" ? MAX_TAG : 80} onChange={(e) => setName(e.target.value)} autoComplete="off" className="h-12 w-full border-0 border-b border-foreground bg-transparent text-base text-foreground outline-none" />
        </label>
        {offers.length > 0 && (
          <div>
            <p className="text-base text-muted-foreground">{t("projects.fromTag")}</p>
            <div className="mt-2 flex flex-wrap gap-2">{offers.map((x) => <button key={x.tag} type="button" onClick={() => follow(x.tag)} className="min-h-11 rounded-full border border-border px-4 text-base wrap-anywhere text-muted-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring">{x.tag}</button>)}</div>
          </div>
        )}
        <button type="submit" disabled={what === "list" ? !name.trim() : !tag} className={inkButton}>{t("lists.make")}</button>
      </form>
    </Dialog>
  );
}

/** What there is to tell. Opened on the way to people, so it is only the list. */
export function TalkPage() {
  const { notes, rules, loaded } = useStore();
  const navigate = useNavigate();
  const back = () => { if ((window.history.state as { idx?: number } | null)?.idx) navigate(-1); else navigate("/listor", { replace: true }); };
  return (
    <Page className="pb-12">
      <div><IconAction label={t("note.back")} onClick={back}><BackIcon /></IconAction></div>
      <Title className="mt-1 mb-3 text-5xl tracking-tighter">{t("tell.title")}</Title>
      <PlaceList place="talk" />
      {loaded && !listAt(notes, rules, "talk").list.items.length && <p className="py-5 font-display text-lg leading-7 text-muted-foreground text-pretty">{t("tell.empty")}</p>}
    </Page>
  );
}

/** A list with a name and no rows yet. It is a note from its first row on. */
export function NewList() {
  const { notes } = useStore();
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const [id] = useState(() => crypto.randomUUID());
  const [title] = useState(() => params.get("namn") ?? "");
  const [made, setMade] = useState(false);
  const note = notes.find((n) => n.id === id);
  const list = (note && parseList(note.text)) ?? { title, items: [] };
  const save = (text: string) => {
    if (made) return void act({ kind: "update", id, text, ...(note && { base: note.text }) });
    setMade(true);
    void act({ kind: "text", id, text, tags: [], createdAt: Date.now() });
  };
  return (
    <Page className="pb-32">
      <div>{made ? <IconAction label={t("note.back")} onClick={() => navigate("/listor", { replace: true })}><BackIcon /></IconAction> : <IconLink to="/listor" replace label={t("note.back")}><BackIcon /></IconLink>}</div>
      {/* Until the first row is there, the text of an empty list is only its name. */}
      <ListEditor key={listText({ title, items: [] })} list={list} titled focus save={save} />
    </Page>
  );
}
