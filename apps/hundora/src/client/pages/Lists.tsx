import { useState, type FormEvent } from "react";
import { Link, useNavigate, useParams, useSearchParams } from "react-router-dom";
import { cn, Dialog } from "@homelab/ui";
import { LIST_TITLE_MAX, type ListBrief, type ListPage, type Lists, type See } from "@/shared/api";
import { api, refresh, useAction, useQuery } from "../api";
import { inWords, nameIn, t, tn, upper } from "../i18n";
import { Ask, Back, ErrorLine, Moment, Screen, Switch, Tabs, Waiting } from "../ui/kit";
import { Cover } from "../ui/Cover";

export const listTitle = (l: ListBrief) => l.title ?? t(l.kind === "next" ? "lists.next" : l.kind === "want" ? "lists.want" : "lists.together");
const TONES = ["tone-mist", "tone-apricot", "tone-pink"];
/** The colour of a list: the same on its card and on its page. */
export const listTone = (l: ListBrief) => (l.kind === "next" ? "tone-pink" : l.kind === "own" ? l.ranked ? "tone-apricot" : TONES[Number(l.id) % 3] : "tone-mist");

type Tab = "mina" | "klubbens" | "allas";
export function ListsPage() {
  const [params, setParams] = useSearchParams();
  const { data, error } = useQuery<Lists>("/lists");
  if (!data) return <Waiting error={error} />;
  const tab = (params.get("vems") as Tab | null) ?? "mina";
  const shown = tab === "klubbens" ? data.clubs : tab === "allas" ? data.all : data.mine;
  const none = tab === "mina" ? data.mine.length < 2 && "lists.noneMine" : !shown.length && (tab === "klubbens" ? "lists.noneClub" : "lists.noneAll");
  return (
    <Screen className="pb-7">
      <header className="flex flex-col gap-4 px-5 pt-[calc(1rem+env(safe-area-inset-top))]">
        <div className="flex items-center justify-between gap-3">
          <h1 className="display text-[3.125rem]">{t("lists.title")}</h1>
          <Link to="/listor/ny" className="pill pill-orange pill-small gap-1.5"><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" aria-hidden><path d="M12 4v16M4 12h16" /></svg>{t("lists.new")}</Link>
        </div>
        <Tabs label={t("lists.whose")} value={tab} onChange={(v) => setParams(v === "mina" ? {} : { vems: v }, { replace: true })}
          options={[{ value: "mina", label: t("lists.mine") }, { value: "klubbens", label: t("lists.clubs") }, { value: "allas", label: t("lists.all") }]} />
      </header>
      <section className="flex flex-col gap-3.5 px-5 pt-4">
        {shown.map((l) => <ListCard key={l.id} list={l} inClub={data.audience.clubs.length === 1} />)}
        {none && <p>{t(none)}</p>}
      </section>
    </Screen>
  );
}

const TILTS = [-5, 2, 6, -3];
/** The pile of covers, what the list is called and who it is for. `inClub`: it goes without saying which club. */
export function ListCard({ list: l, inClub }: { list: ListBrief; inClub: boolean }) {
  const facts = [
    !inClub && (l.kind === "next" || l.kind === "together") && l.club?.name,
    !l.mine && l.by && t("lists.by", { name: nameIn(l.by) }),
    l.ranked && t("lists.ranked"),
    tn(l.kind === "next" ? "lists.tips" : "lists.books", l.count),
    l.kind === "next" ? t("lists.clubAdds") : l.kind === "together" ? t("lists.itself")
      : l.mine ? l.see === "all" ? t("lists.allSee") : l.see === "club" && l.club ? t("lists.clubSees", { club: l.club.name }) : t("lists.onlyMe")
        : l.mayAdd && t("lists.youAdd"),
  ].filter(Boolean);
  return (
    <Link to={`/listor/${l.id}`} className={cn("block-tone flex flex-col gap-3.5 p-4.5", listTone(l))}>
      {l.books.length > 0 && <span aria-hidden className="flex pt-1 pl-1">{l.books.map((b, i) => <span key={b.id} style={{ transform: `rotate(${TILTS[i]}deg)`, marginLeft: i ? -26 : 0 }}><Cover book={b} className="w-[66px]" /></span>)}</span>}
      <span><b lang="sv" className="block text-[1.5625rem] leading-[1.05] tracking-[-0.03em]">{listTitle(l)}</b><span className="mt-1.5 block text-[0.9375rem]">{facts.join(" · ")}</span></span>
    </Link>
  );
}

interface Draft { title: string; see: See; clubId: number | null; othersAdd: boolean; ranked: boolean }

export function NewList() {
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const book = Number(params.get("bok"));
  return <Form title={t("newList.title")} button={t("newList.make")} start={{ title: "", see: "me", clubId: null, othersAdd: true, ranked: false }} save={async (d) => {
    const { id } = await api<{ id: number }>("POST", "/lists", d);
    if (book) await api("POST", `/lists/${id}/books`, { bookId: book });
    await refresh();
    navigate(`/listor/${id}`, { replace: true });
  }} />;
}

export function EditList() {
  const { id = "" } = useParams();
  const navigate = useNavigate();
  const { data: l, error } = useQuery<ListPage>(`/lists/${id}`);
  if (!l) return <Waiting error={error} />;
  return <Form title={t("newList.edit")} button={t("common.save")} start={{ title: l.title ?? "", see: l.see, clubId: l.club?.id ?? null, othersAdd: l.othersAdd, ranked: l.ranked }}
    save={async (d) => { await api("PATCH", `/lists/${id}`, d); await refresh(); navigate(-1); }}
    onDelete={async () => { await api("DELETE", `/lists/${id}`); navigate("/listor", { replace: true }); await refresh(); }} />;
}

function Form({ title, button, start, save, onDelete }: { title: string; button: string; start: Draft; save: (d: Draft) => Promise<void>; onDelete?: () => Promise<void> }) {
  const { data, error: failed } = useQuery<Lists>("/lists");
  const [d, setD] = useState(start);
  const { run, busy, error } = useAction();
  const change = (c: Partial<Draft>) => setD({ ...d, ...c });
  if (!data) return <Waiting error={failed} />;
  const { clubs, all } = data.audience;
  const choice = (key: string, name: string, text: string, on: boolean, act: () => void) => (
    <button key={key} type="button" aria-pressed={on} onClick={act} className={cn("flex min-h-16.5 flex-col justify-center rounded-[20px] border-2 border-tone-ink px-4.5 py-2 text-left", on && "bg-tone-ink text-[var(--tone-on)]")}><b className="text-lg leading-tight">{name}</b><span className="text-[0.9375rem]">{text}</span></button>
  );
  const submit = (e: FormEvent) => { e.preventDefault(); void run(() => save({ ...d, title: d.title.trim() })); };
  return (
    <Moment tone="tone-apricot" className="gap-4.5">
      <Back />
      <h1 className="display text-[3.125rem]">{title}</h1>
      <form onSubmit={submit} className="flex flex-1 flex-col gap-4.5">
        <label className="font-bold">{t("newList.name")}<input className="field min-h-13.5 border-b-3 border-orange [--field:1.6875rem]" value={d.title} maxLength={LIST_TITLE_MAX} placeholder={t("newList.example")} onChange={(e) => change({ title: e.target.value })} /></label>
        <div role="group" aria-label={t("newList.who")} className="flex flex-col gap-2">
          <b>{t("newList.who")}</b>
          {choice("me", t("newList.me"), t("newList.meText"), d.see === "me", () => change({ see: "me", clubId: null }))}
          {clubs.map((c) => choice(String(c.id), c.name, tn("newList.clubText", c.others, { n: upper(inWords(c.others)) }), d.see === "club" && d.clubId === c.id, () => change({ see: "club", clubId: c.id })))}
          {all !== null && choice("all", t("newList.all"), tn("newList.allText", all), d.see === "all", () => change({ see: "all", clubId: null }))}
        </div>
        {d.see === "me" ? <p>{t("newList.private")}</p> : <Switch label={t("newList.others")} text={t("newList.othersText")} on={d.othersAdd} onFlip={() => change({ othersAdd: !d.othersAdd })} />}
        <Switch label={t("newList.rank")} text={t("newList.rankText")} on={d.ranked} onFlip={() => change({ ranked: !d.ranked })} />
        <div className="mt-auto flex flex-col gap-1">
          <ErrorLine>{error}</ErrorLine>
          <button className="pill pill-orange" disabled={busy || !d.title.trim()}>{button}</button>
          {onDelete && <Ask label={t("newList.delete")} title={t("newList.delete")} text={t("newList.deleteText")} yes={t("newList.delete")} onYes={onDelete} />}
        </div>
      </form>
    </Moment>
  );
}

/** From a book's page: into one of the lists one may add to. */
export function InList({ bookId }: { bookId: number }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button type="button" className="quiet" onClick={() => setOpen(true)}>{t("list.inList")}</button>
      <Dialog open={open} onClose={() => setOpen(false)} title={t("list.inList")}>{open && <Choose bookId={bookId} />}</Dialog>
    </>
  );
}

function Choose({ bookId }: { bookId: number }) {
  const { data, error: failed } = useQuery<Lists>(`/lists?book=${bookId}`);
  const { run, busy, error } = useAction();
  const lists = data ? [...new Map([...data.mine, ...data.clubs, ...data.all].filter((l) => l.mayAdd).map((l) => [l.id, l])).values()] : [];
  return (
    <div className="tone-page flex flex-col gap-2">
      <ErrorLine>{failed?.message ?? error}</ErrorLine>
      {lists.map((l) => (
        <button key={l.id} type="button" disabled={busy || l.has} onClick={() => void run(async () => { await api("POST", `/lists/${l.id}/books`, { bookId }); await refresh(); })}
          className={cn("pill min-h-13 justify-between gap-3 px-4.5 text-left text-base disabled:opacity-100", !l.has && "pill-line")}>
          <span lang="sv">{listTitle(l)}{l.kind === "next" && l.club && data!.audience.clubs.length > 1 && `, ${l.club.name}`}</span>{l.has && <span className="text-[0.9375rem] font-medium">{t("list.isIn")}</span>}
        </button>))}
      <Link to={`/listor/ny?bok=${bookId}`} className="quiet">{t("lists.new")}</Link>
    </div>
  );
}
