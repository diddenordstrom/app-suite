import { useMemo, useState, type ReactNode } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { BUY, type Note, TODO } from "@/shared/api";
import { lineOf, listText, parseList } from "@/shared/list";
import { tagTitle } from "@/shared/rows";
import { tagKey } from "@/shared/tags";
import { BackIcon, PlusIcon } from "../components/icons";
import { ListEditor } from "../components/ListEditor";
import { NewBar } from "../components/NewBar";
import { IconAction, IconLink, inkButton, Page, Title } from "../components/Page";
import { Rows } from "../components/Rows";
import { Tabs } from "../components/Tabs";
import { t } from "../i18n";
import { BUY_PATH, found, subjects, tagPath, TELL_PATH, toTell } from "../lists";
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

/** What is to be done first, then the other ways of looking at the heap, then the checklists in it. */
export function Lists() {
  const { notes, rules, loaded } = useStore();
  const [making, setMaking] = useState(false);
  const { todo, buy, tell, tags, lists } = useMemo(() => ({
    todo: found(notes, rules.listen, "todo"),
    buy: found(notes, rules.listen, "buy").filter((f) => !f.row.done).length,
    tell: notes.filter(toTell).length,
    tags: subjects(notes, rules.listen, rules.own),
    lists: notes.filter((n) => !n.tags.some((x) => [TODO, BUY].includes(tagKey(x))) && parseList(n.text)),
  }), [notes, rules]);
  return (
    <Page className="pb-32">
      <Tabs />
      <h1 className="sr-only">{t("lists.title")}</h1>
      <Part title={t("todo.title")}>{loaded && <Rows rows={todo} empty={t("todo.empty")} />}</Part>
      <Part title={t("lists.more")}>
        <ul>
          <Row to={BUY_PATH} name={t("buy.title")} left={buy} any={buy > 0} />
          <Row to={TELL_PATH} name={t("tell.title")} left={tell} any={tell > 0} />
          {tags.map((x) => <Row key={x.tag} to={tagPath(x.tag)} name={tagTitle(x.tag)} left={x.left} any={x.left > 0} />)}
        </ul>
      </Part>
      <Part title={t("lists.title")}>
        <ListRows lists={lists} />
        <button type="button" className={more} onClick={() => setMaking(true)}><PlusIcon className="size-4" />{t("lists.new")}</button>
      </Part>
      <Link to="/regler" className={more}>{t("listen.link")}</Link>
      {making && <NameSheet onClose={() => setMaking(false)} />}
      <NewBar />
    </Page>
  );
}

export function BuyPage() {
  const { notes, rules, loaded } = useStore();
  const rows = useMemo(() => found(notes, rules.listen, "buy"), [notes, rules]);
  return (
    <Page className="pb-32">
      <Back />
      <Title className="mt-1 mb-3 text-5xl tracking-tighter">{t("buy.title")}</Title>
      <div className="border-t border-foreground">{loaded && <Rows rows={rows} empty={t("buy.empty")} />}</div>
      <NewBar tag={BUY} />
    </Page>
  );
}

export function Back() {
  const navigate = useNavigate();
  return <div><IconAction label={t("note.back")} onClick={() => { if ((window.history.state as { idx?: number } | null)?.idx) navigate(-1); else navigate("/listor", { replace: true }); }}><BackIcon /></IconAction></div>;
}

function NameSheet({ onClose }: { onClose: () => void }) {
  const navigate = useNavigate();
  const [name, setName] = useState("");
  return (
    <Dialog open onClose={onClose} className="rounded-none sm:rounded-none" title={<span className="font-display text-2xl font-medium tracking-tight">{t("lists.new")}</span>}>
      <form className="grid gap-5" onSubmit={(e) => { e.preventDefault(); if (name.trim()) navigate(`/listor/ny?namn=${encodeURIComponent(name.trim())}`); }}>
        <label className="block text-sm text-muted-foreground">{t("lists.name")}
          <input autoFocus value={name} maxLength={80} onChange={(e) => setName(e.target.value)} autoComplete="off" className="h-12 w-full border-0 border-b border-foreground bg-transparent text-base text-foreground outline-none" />
        </label>
        <button type="submit" disabled={!name.trim()} className={inkButton}>{t("lists.make")}</button>
      </form>
    </Dialog>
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
