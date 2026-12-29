/** The club's book for a month, and how everybody gets hold of it. */
import { Link, useParams } from "react-router-dom";
import { cn } from "@homelab/ui";
import { WAYS, type BookPage, type PickPage, type Way } from "@/shared/api";
import { api, refresh, useAction, useQuery } from "../api";
import { useMe } from "../me";
import { month as monthName, t, type MsgKey } from "../i18n";
import { Back, ErrorLine, Face, Fold, Screen, Waiting } from "../ui/kit";
import { Cover } from "../ui/Cover";
import { titleSize } from "../ui/cover";
import { WhereIsIt } from "../ui/library";

export function PickedPage() {
  const { id = "", month = "" } = useParams();
  const { data, error } = useQuery<PickPage>(`/clubs/${id}/picks/${month}`);
  const { data: page } = useQuery<BookPage>(data ? `/books/${data.book.id}` : null);
  const me = useMe().data!.me!.id;
  const { run, busy, error: failed } = useAction();
  if (!data) return <Waiting error={error} />;
  const { book, people } = data;
  const mine = people.find((p) => p.person.id === me)?.way ?? null;
  const say = (way: Way) => void run(async () => { await api("PUT", `/clubs/${id}/picks/${month}/way`, { way: mine === way ? null : way }); await refresh(); });
  // Those who have it first, oneself on top of one's half.
  const rows = [...people].sort((a, b) => Number(b.way !== null) - Number(a.way !== null) || Number(b.person.id === me) - Number(a.person.id === me));
  return (
    <Screen className="pb-7">
      <section className="tone-pink block-tone relative flex flex-col gap-4 px-5 pt-[calc(0.625rem+env(safe-area-inset-top))] pb-6.5">
        <Fold size={76} />
        <Back />
        <Link to={`/bok/${book.id}`} className="grid grid-cols-[104px_minmax(0,1fr)] items-end gap-4.5"><Cover book={book} className="w-26" /><span className="flex flex-col gap-1.75"><span>{t("ways.month", { month: monthName(month) })}</span><h1 lang="sv" className="display" style={{ fontSize: titleSize(book.title, 38) }}>{book.title}</h1></span></Link>
      </section>
      <WhereIsIt bookId={book.id} title={book.title} loans={page?.loans ?? []} bare />
      <section className="flex flex-col gap-3.5 px-5 pt-6.5">
        <h2 className="heading">{t("ways.how")}</h2>
        <div role="group" aria-label={t("ways.how")} className="grid grid-cols-2 gap-2.25">{WAYS.map((w) => <button key={w} type="button" aria-pressed={mine === w} disabled={busy} onClick={() => say(w)} className={cn("min-h-13 rounded-full border-2 font-bold", mine === w ? "border-orange bg-orange text-dark" : "border-current")}>{t(`ways.${w}` as MsgKey)}</button>)}</div>
        <ErrorLine>{failed}</ErrorLine>
        <p aria-live="polite" className="pt-3 text-[1.3125rem] font-bold tracking-[-0.025em]">{t("ways.count", { n: people.filter((p) => p.way).length, total: people.length })}</p>
        <ul className="-mt-2">{rows.map(({ person, way }) => (
          <li key={person.id} className="grid min-h-14 grid-cols-[36px_minmax(0,1fr)_auto] items-center gap-3 border-b-2 border-border"><Face person={person} size={34} me={person.id === me} /><b>{person.id === me ? t("club.you") : person.name}</b><span className={cn(!way && "text-muted-foreground")}>{t(`ways.is.${way ?? "none"}` as MsgKey)}</span></li>))}</ul>
      </section>
    </Screen>
  );
}
