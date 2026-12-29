/** The loan card of a paper book, and the offer of one that is seen before somebody buys it again. */
import type { ReactNode } from "react";
import { Link } from "react-router-dom";
import { cn } from "@homelab/ui";
import type { CardLine, LoanCard, Person } from "@/shared/api";
import { api, refresh, useAction } from "../api";
import { useMe } from "../me";
import { list, monthOf, t, tn, todayIso, upper } from "../i18n";
import { Bookmarks, ErrorLine, Face } from "./kit";
import { Cover } from "./Cover";

export const personName = (p: Person | null) => (p ? p.name : t("loan.someone"));
/** Who has it now. */
export const holderOf = (card: LoanCard) => card.lines.at(-1)?.person ?? null;

export const PersonFace = ({ person, size }: { person: Person | null; size: number }) => {
  const me = useMe().data!.me!.id;
  return <Face person={person ?? { id: 0, name: "", gone: true }} size={size} me={person?.id === me} />;
};

function sinceText({ since, bought }: CardLine, now: boolean): string {
  if (bought) return since ? t("loan.boughtIn", { month: monthOf(since) }) : t("loan.boughtIt");
  if (!since) return "";
  return now ? (since === todayIso() ? t("loan.today") : t("loan.sinceMonth", { month: monthOf(since) })) : upper(monthOf(since));
}

/** Its place in the queue, for oneself: on, or off again. */
function useQueue(card: LoanCard) {
  const { run, busy, error } = useAction();
  return { busy, error, put: (on: boolean) => void run(async () => { await api("PUT", `/loans/${card.id}/queue`, { on }); await refresh(); }) };
}

const ROW = "grid min-h-15 w-full grid-cols-[34px_minmax(0,1fr)_auto] items-center gap-2.75 border-t-[1.5px] border-card-line";
/** The card itself: everybody who has had it, who has it now and who is next. */
export function Card({ card, title, queue = true, children }: { card: LoanCard; title?: boolean; queue?: boolean; children?: ReactNode }) {
  const me = useMe().data!.me!.id;
  const { put, busy, error } = useQueue(card);
  const given = card.givenOn !== null;
  const line = (key: string, person: Person | null, text: string, end: ReactNode, dashed = false) => (
    <li key={key} className={cn(ROW, dashed && "border-dashed")}><PersonFace person={person} size={34} /><span className="leading-tight"><b>{person?.id === me ? t("club.you") : personName(person)}</b>{text && <span className="block text-[0.9375rem]">{text}</span>}</span>{end}</li>
  );
  return (
    <div className="relative bg-card-paper px-4.5 pt-4 pb-1.5 text-card-ink [--ring:var(--card-ink)]">
      <div className="flex items-baseline justify-between gap-3 pb-3"><h2 className="text-[1.3125rem] font-bold tracking-[-0.03em]">{t("loan.card")}</h2><span className="text-right text-[0.9375rem]">{list(card.clubs)}</span></div>
      {title && <div className="flex items-center gap-3 pb-3"><Cover book={card.book} className="w-11" /><b>{card.book.title}</b></div>}
      <ul>
        {card.lines.map((l, i) => {
          const now = !given && i === card.lines.length - 1;
          return line(`h${i}`, l.person, sinceText(l, now), now ? <span className="rounded-full bg-orange px-3 py-1 text-[0.9375rem] font-bold text-dark">{t("loan.now")}</span> : l.rating !== null && <Bookmarks rating={l.rating} color="light-dark(#ff6a2b, #ff9a6e)" empty="var(--card-line)" />);
        })}
        {queue && !given && card.queue.map((p, i) => line(`q${p.id}`, p, i ? t("loan.after", { name: card.queue[i - 1].id === me ? t("club.you") : card.queue[i - 1].name }) : t("loan.waiting"),
          p.id === me && <button type="button" className="quiet" disabled={busy} onClick={() => put(false)}>{t("common.remove")}</button>, true))}
      </ul>
      {queue && card.mayQueue && <button type="button" disabled={busy} onClick={() => put(true)} className={cn(ROW, "border-dashed text-left font-bold")}>
        <span className="flex size-8.5 items-center justify-center rounded-full border-2 border-dashed border-current"><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" aria-hidden><path d="M12 4v16M4 12h16" /></svg></span>{t("loan.want")}</button>}
      <ErrorLine>{error}</ErrorLine>
      {children}
    </div>
  );
}

/** "Finns hos Maja": that one needn't buy it, and a place in the queue. */
export function LoanOffer({ card, withBook }: { card: LoanCard; withBook?: boolean }) {
  const me = useMe().data!.me!.id;
  const { put, busy, error } = useQueue(card);
  const at = holderOf(card);
  const waits = card.queue.some((p) => p.id === me);
  const before = card.queue.slice(0, waits ? card.queue.findIndex((p) => p.id === me) : undefined).map((p) => p.name);
  const see = (label: string) => <Link to={`/lanekort/${card.id}`} className="pill pill-line">{label}</Link>;
  const where = <span className="flex items-center gap-2.25"><PersonFace person={at} size={34} /><b className="leading-tight">{card.here ? t("loan.atMe") : t(card.own ? "loan.yours" : "loan.at", { name: at ? at.name : t("loan.someone").toLowerCase() })}</b></span>;
  return (
    <div className="flex flex-col gap-3">
      {withBook ? <div className="grid grid-cols-[96px_minmax(0,1fr)] gap-4">
        <Link to={`/bok/${card.book.id}`}><Cover book={card.book} className="w-24" /></Link>
        <div className="flex flex-col gap-1"><Link to={`/bok/${card.book.id}`} className="text-[1.4375rem] leading-[1.05] font-bold tracking-[-0.03em]">{card.book.title}</Link><span>{card.book.author}</span><span className="mt-auto">{where}</span></div>
      </div> : where}
      {!card.here && !card.own && <p>{t("loan.dontBuy")} {before.length > 0 && tn("loan.before", before.length, { names: list(before) })}</p>}
      <ErrorLine>{error}</ErrorLine>
      {card.here || card.own ? see(t("loan.see")) : waits ? see(t("loan.queued")) : <>
        <button type="button" className="pill" disabled={busy} onClick={() => put(true)}>{t("loan.want")}</button>
        {!withBook && <Link to={`/lanekort/${card.id}`} className="quiet self-center">{t("loan.see")}</Link>}
      </>}
    </div>
  );
}
