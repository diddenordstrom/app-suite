import { useState, type FormEvent } from "react";
import { useLocation, useNavigate, useParams } from "react-router-dom";
import { PLACARD_MAX, WHY_MAX, type BookBrief, type BookPage, type Club, type ListPage, type Lists, type ShelfBook } from "@/shared/api";
import { api, refresh, useAction, useQuery } from "../api";
import { useMe } from "../me";
import { month as monthName, t } from "../i18n";
import { Back, ErrorLine, Fold, Screen, Waiting } from "../ui/kit";
import { Cover } from "../ui/Cover";
import { titleSize } from "../ui/cover";
import { BookSearch, Hits, ROW, Words } from "./Search";

/** Choosing the club's book: which one, and the placard to hang outside. */
export function PickPage() {
  const { id = "", month = "" } = useParams();
  const { data: club, error } = useQuery<Club>(`/clubs/${id}`);
  const { data: shelf } = useQuery<ShelfBook[]>("/shelf");
  const { data: lists } = useQuery<Lists>("/lists");
  const next = lists?.clubs.find((l) => l.kind === "next" && String(l.club?.id) === id);
  const { data: tips } = useQuery<ListPage>(next ? `/lists/${next.id}` : null);
  /** The suggestion that was tapped in "Nästa bok?". */
  const tapped = (useLocation().state as { book?: BookBrief } | null)?.book;
  const me = useMe().data!.me!;
  if (!club || !shelf) return <Waiting error={error} />;
  const turn = club.turns.find((x) => x.month === month);
  const now = club.pick?.month === month ? club.pick : null;
  return <Picking club={club} month={month} own={(now?.by?.id ?? turn?.person.id) === me.id} shelf={shelf} tips={tips?.items.map((i) => i.book) ?? []} start={tapped ?? now?.book ?? turn?.book ?? null} placard={now?.own ?? ""} why={now?.why ?? ""} />;
}

function Picking({ club, month, own, shelf, tips, start, placard: placard0, why: why0 }: { club: Club; month: string; own: boolean; shelf: ShelfBook[]; tips: BookBrief[]; start: BookBrief | null; placard: string; why: string }) {
  const [book, setBook] = useState(start);
  const [placard, setPlacard] = useState(placard0);
  const [why, setWhy] = useState(why0);
  const navigate = useNavigate();
  const { run, busy, error } = useAction();
  const choose = (bookId: number) => void run(async () => { setBook((await api<BookPage>("GET", `/books/${bookId}`)).book); scrollTo(0, 0); });
  const save = (e: FormEvent) => {
    e.preventDefault();
    void run(async () => { await api("PUT", `/clubs/${club.id}/picks/${month}`, { bookId: book!.id, placard, why }); await refresh(); navigate(`/klubb/${club.id}`, { replace: true }); });
  };
  const wanted = shelf.filter((s) => s.status !== "given_up").sort((a, b) => Number(b.status === "want") - Number(a.status === "want")).slice(0, 8);
  return (
    <Screen className="gap-5 px-5 pt-[calc(0.75rem+env(safe-area-inset-top))] pb-8">
      <div><Back /><h1 className="display mt-2 text-[2.875rem]">{t(own ? "pick.title" : "pick.titleFor", { month: monthName(month) })}</h1></div>
      {!book ? <>
        <BookSearch onPick={choose} />
        {tips.length > 0 && <Hits title={t("list.fromClub")}>{tips.map((b) => <li key={b.id}><button type="button" className={ROW} onClick={() => setBook(b)}><Cover book={b} className="w-14" /><Words {...b} /></button></li>)}</Hits>}
        {wanted.length > 0 && <Hits title={t("pick.shelf")}>{wanted.map((s) => <li key={s.book.id}><button type="button" className={ROW} onClick={() => setBook(s.book)}><Cover book={s.book} className="w-14" /><Words {...s.book} /></button></li>)}</Hits>}
        <ErrorLine>{error}</ErrorLine>
      </> : (
        <form onSubmit={save} className="flex flex-col gap-5">
          <div className="grid grid-cols-[92px_minmax(0,1fr)] items-end gap-4"><Cover book={book} className="w-[92px]" /><div><b className="text-xl leading-tight tracking-[-0.03em]">{book.title}</b><br /><button type="button" className="quiet" onClick={() => setBook(null)}>{t("pick.other")}</button></div></div>
          <div className="tone-pink block-tone relative px-4.5 pt-5 pb-5">
            <Fold size={62} />
            <label htmlFor="placard" className="block pr-14 text-[0.9375rem]"><b>{t("pick.placard")}</b><br />{t("pick.placardHint")}</label>
            <textarea id="placard" className="field mt-3 leading-[0.95] tracking-[-0.05em]" style={{ ["--field" as string]: titleSize(placard || t("pick.placardExample"), 54) }} rows={3} maxLength={PLACARD_MAX} value={placard} placeholder={t("pick.placardExample")} onChange={(e) => setPlacard(e.target.value.replace(/\n/g, " "))} />
          </div>
          <label className="flex flex-col gap-1 font-bold">{t("pick.why")}<input className="box" value={why} maxLength={WHY_MAX} placeholder={t("pick.whyExample")} onChange={(e) => setWhy(e.target.value)} /></label>
          <ErrorLine>{error}</ErrorLine>
          <button className="pill pill-orange" disabled={busy}>{t("pick.done")}</button>
        </form>
      )}
    </Screen>
  );
}
