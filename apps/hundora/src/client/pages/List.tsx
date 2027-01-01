import { useState, type FormEvent } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { cn } from "@homelab/ui";
import { LIST_WHY_MAX, type ListItem, type ListPage, type ShelfBook } from "@/shared/api";
import { api, refresh, useAction, useQuery } from "../api";
import { useMe } from "../me";
import { list as inARow, month, nameIn, nameOf, t, upper } from "../i18n";
import { Ask, Back, ErrorLine, Face, Fold, Screen, Waiting } from "../ui/kit";
import { Spoils } from "../ui/closing";
import { Cover } from "../ui/Cover";
import { titleSize } from "../ui/cover";
import { Ranking } from "../ui/Ranking";
import { BookSearch } from "./Search";
import { listTitle, listTone } from "./Lists";

function about(l: ListPage): string {
  const club = l.club?.name ?? "";
  if (l.kind === "want") return t("list.wantText");
  if (l.kind === "together") return t("list.togetherText", { club });
  if (l.kind === "next") return t("list.clubAdds", { club });
  return [
    l.mine ? t(l.ranked ? "list.yoursRanked" : "list.yours") : l.by && t("list.byWho", { name: nameIn(l.by) }),
    l.see === "all" ? t("list.allSee") : l.see === "club" && l.club ? t("list.clubSees", { club }) : t("list.onlyYou"),
    l.see !== "me" && l.othersAdd && t("list.othersAdd"),
  ].filter(Boolean).join(" ");
}

export function ListScreen() {
  const { id = "" } = useParams();
  const { data: l, error: failed } = useQuery<ListPage>(`/lists/${id}`);
  const { admin } = useMe().data!;
  const navigate = useNavigate();
  const [writing, setWriting] = useState<number | null>(null);
  const { run, busy, error } = useAction();
  if (!l) return <Waiting error={failed} />;
  const add = (bookId: number) => run(async () => { setWriting((await api<{ id: number }>("POST", `/lists/${l.id}/books`, { bookId })).id); await refresh(); });
  const remove = (item: ListItem) => void run(async () => { await api("DELETE", `/lists/${l.id}/books/${item.id}`); await refresh(); });
  const title = listTitle(l);
  const item = l.items.find((i) => i.id === writing && i.mine);
  return (
    <Screen>
      <section className={cn("block-tone relative flex flex-col gap-3 px-5 pt-[calc(0.625rem+env(safe-area-inset-top))] pb-6", listTone(l))}>
        <Fold size={76} />
        <Back />
        <h1 lang="sv" className="display beside-fold" style={{ fontSize: titleSize(title, l.kind === "next" ? 56 : 50) }}>{title}</h1>
        <p className="text-[1.0625rem] leading-snug">{about(l)}{l.next && <><br /><b>{t(l.next.me ? "list.youChoose" : "list.chooses", { name: l.next.name, month: month(l.next.month) })}</b></>}</p>
      </section>
      {l.kind === "want" && l.items.length > 1 && <div className="px-5 pt-5"><Link to="/dra" className="pill pill-pink">{t("draw.title")}</Link></div>}
      {!l.items.length && <p className="px-5 pt-5">{t(l.kind === "next" ? "list.emptyNext" : "list.empty")}</p>}
      {l.ranked
        ? <section className="px-5 pt-4.5 pb-2"><Ranking list={l} busy={busy} onRemove={remove} onWhy={(i) => setWriting(i.id)} />{item && <div className="tone-mist block-tone mt-3 flex flex-col gap-1 p-4.5"><b>{item.book.title}</b><Why key={item.id} listId={l.id} item={item} onDone={() => setWriting(null)} /></div>}</section>
        : <section className="px-5 pt-1">{l.items.map((i) => (
          <article key={i.id} className="grid grid-cols-[72px_minmax(0,1fr)] gap-4 border-b-2 border-border py-4">
            <Link to={`/bok/${i.book.id}`} tabIndex={-1} aria-hidden><Cover book={i.book} className="w-18" /></Link>
            <div className="flex flex-col items-start gap-1.5">
              <Link to={`/bok/${i.book.id}`} lang="sv" className="text-xl leading-[1.08] font-bold tracking-[-0.025em]">{i.book.title}</Link>
              {i.id === writing && i.mine ? <Why listId={l.id} item={i} onDone={() => setWriting(null)} />
                : i.whyHeld ? <p className="text-muted-foreground">{t("verdicts.held")}</p> : i.why && <p className="text-[1.0625rem] leading-tight">{i.why}</p>}
              {l.kind === "want" && <p className="text-[0.9375rem] text-muted-foreground">{i.book.author}</p>}
              {(i.by || i.month) && (l.kind !== "own" || l.othersAdd || !i.mine) && <p className="flex items-center gap-2 text-[0.9375rem] text-muted-foreground">{i.by && <><Face person={i.by} size={26} me={i.mine} />{i.mine ? t("club.you") : nameOf(i.by)}</>}{i.month && <span>{i.by ? month(i.month) : upper(month(i.month))} {i.month.slice(0, 4)}</span>}</p>}
              {i.id !== writing && <div className="-my-1 flex flex-wrap gap-x-4.5">
                {l.next?.mayPick && l.club && <Link to={`/klubb/${l.club.id}/valj/${l.next.month}`} state={{ book: i.book }} className="quiet">{t("list.pick", { month: month(l.next.month) })}</Link>}
                {i.mine && <button type="button" className="quiet" onClick={() => setWriting(i.id)}>{t(i.why ? "list.whyChange" : "list.whyWrite")}</button>}
                {i.mayRemove && <button type="button" className="quiet" aria-label={`${t("list.takeAway")}: ${i.book.title}`} disabled={busy} onClick={() => remove(i)}>{t("list.takeAway")}</button>}
              </div>}
            </div>
          </article>))}
        </section>}
      <section className="flex flex-col gap-2 px-5 pt-5 pb-7">
        <ErrorLine>{error}</ErrorLine>
        {l.mayAdd && <Add list={l} onPick={add} />}
        {l.kind === "want" && <Link to="/sok" className="pill pill-orange">{t("home.find")}</Link>}
        {l.by?.gone && admin && <Ask className="quiet self-center" label={t("list.orphan")} title={t("list.orphan")} text={t("newList.deleteText")} yes={t("list.orphan")} onYes={async () => { await api("DELETE", `/lists/${l.id}`); navigate("/listor", { replace: true }); await refresh(); }} />}
        {l.mine && l.kind === "own" && <Link to={`/listor/${l.id}/andra`} className="quiet self-center">{t("list.change")}</Link>}
      </section>
    </Screen>
  );
}

/** Why it is on the list, in one's own words. */
function Why({ listId, item, onDone }: { listId: string; item: ListItem; onDone: () => void }) {
  const [why, setWhy] = useState(item.why ?? "");
  const [spoils, setSpoils] = useState(item.whySpoils);
  const { run, busy, error } = useAction();
  const save = (e: FormEvent) => { e.preventDefault(); void run(async () => { await api("PATCH", `/lists/${listId}/books/${item.id}`, { why, whySpoils: spoils && why.trim() !== "" }); await refresh(); }).then((ok) => { if (ok) onDone(); }); };
  return (
    <form onSubmit={save} className="flex w-full flex-col gap-1">
      <input autoFocus aria-label={t("list.why")} placeholder={t("list.why")} value={why} maxLength={LIST_WHY_MAX} onChange={(e) => setWhy(e.target.value)} className="min-h-11 w-full border-b-2 border-orange bg-transparent text-[1.0625rem] outline-offset-4" />
      {why.trim() && <Spoils on={spoils} onFlip={() => setSpoils(!spoils)} />}
      <ErrorLine>{error}</ErrorLine>
      <div className="flex gap-x-4.5"><button className="quiet" disabled={busy}>{t("list.whySave")}</button><button type="button" className="quiet" onClick={onDone}>{t("slip.skip")}</button></div>
    </form>
  );
}

/** A book from "Vill läsa" with one tap, or any other by searching. */
function Add({ list: l, onPick }: { list: ListPage; onPick: (id: number) => Promise<boolean> }) {
  const [open, setOpen] = useState<"near" | "search" | null>(null);
  const { data: shelf } = useQuery<ShelfBook[]>(open ? "/shelf" : null);
  if (!open) return <button type="button" className="pill pill-orange" onClick={() => setOpen("near")}>{t(l.kind === "next" ? "list.suggest" : "list.add")}</button>;
  const pick = (id: number) => void onPick(id).then((ok) => { if (ok) setOpen(null); });
  const there = new Set(l.items.map((i) => i.book.id));
  const want = (shelf ?? []).filter((s) => s.status === "want" && !there.has(s.book.id)).slice(0, 8);
  const taken = want.filter((s) => l.taken.includes(s.book.id));
  return (
    <div className="flex flex-col gap-4">
      <div className="tone-mist block-tone flex flex-col gap-3.5 p-4.5">
        <div className="flex min-h-6 items-center justify-between"><b>{want.length ? t("list.fromWant") : t(l.kind === "next" ? "list.suggest" : "list.add")}</b><button type="button" className="quiet -my-3" onClick={() => setOpen(null)}>{t("common.cancel")}</button></div>
        <div className="grid grid-cols-3 gap-3">
          {want.map(({ book }) => <button key={book.id} type="button" disabled={l.taken.includes(book.id)} aria-label={t("list.addOne", { title: book.title })} onClick={() => pick(book.id)} className="disabled:opacity-45"><Cover book={book} className="w-full" /></button>)}
          <button type="button" aria-pressed={open === "search"} onClick={() => setOpen("search")} className={cn("flex min-h-24 flex-col items-center justify-center gap-1.5 border-2 border-dashed border-current font-bold", !want.length && "col-span-3")}><svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" aria-hidden><path d="M11 4a7 7 0 1 0 0 14 7 7 0 0 0 0-14M16 16l5 5" /></svg>{t("list.search")}</button>
        </div>
        {taken.length > 0 && <p className="text-[0.9375rem] text-muted-foreground">{t("list.taken", { titles: inARow(taken.map((s) => s.book.title)) })}</p>}
      </div>
      {open === "search" && <BookSearch onPick={pick} />}
    </div>
  );
}
