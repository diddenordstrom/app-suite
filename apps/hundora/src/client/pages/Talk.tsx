import { Link, useSearchParams } from "react-router-dom";
import { cn } from "@homelab/ui";
import type { Average, Feed, FeedItem } from "@/shared/api";
import { useQuery } from "../api";
import { useMe } from "../me";
import { decimal, inWords, nameOf, t, tn, upper } from "../i18n";
import { Bookmarks, ErrorLine, Face, Screen } from "../ui/kit";
import { Cover } from "../ui/Cover";
import { Heart } from "../ui/Heart";
import { ReadAll } from "../ui/longer";

/** Snacket: what the club says, or everyone. */
export function TalkPage() {
  const [params, setParams] = useSearchParams();
  const all = params.has("alla");
  const { data, error } = useQuery<Feed>(`/feed?scope=${all ? "all" : "club"}`);
  const me = useMe().data!;
  const n = data?.people ?? 0;
  const who = all ? tn("talk.allAre", n) : me.clubs.length === 1 ? tn("talk.clubIs", n, { count: upper(inWords(n)), club: me.clubs[0].name }) : t("talk.clubsAre", { n: upper(inWords(n)) });
  const half = (label: string, on: boolean, to: Record<string, string>) => (
    <button type="button" aria-pressed={on} onClick={() => setParams(to, { replace: true })} className={cn("min-h-13 rounded-full text-lg font-bold", on && "bg-foreground text-background")}>{label}</button>
  );
  return (
    <Screen>
      <header className="flex flex-col gap-4 px-5 pt-[calc(0.875rem+env(safe-area-inset-top))]">
        <h1 className="display text-[3.125rem]">{t("talk.title")}</h1>
        <div role="group" aria-label={t("talk.whose")} className="grid grid-cols-2 rounded-full bg-muted p-1">{half(t("talk.club"), !all, {})}{half(t("talk.all"), all, { alla: "" })}</div>
        <p aria-live="polite" className="min-h-6 text-muted-foreground">{data && who}</p>
        <ErrorLine>{error?.message}</ErrorLine>
      </header>
      {data && <section className="px-5 pt-1.5">
        {data.items.length ? data.items.map((i) => <Item key={i.id} item={i} me={me.me!.id} />) : <p className="py-4">{t("talk.none")}</p>}
      </section>}
      {data?.truths && <section className="flex flex-col gap-3 px-5 pt-7 pb-7.5">
        <h2 className="text-[1.75rem] leading-[1.05] font-bold tracking-[-0.03em]"><Link to={`/bok/${data.truths.book.id}`}>{t("talk.truths", { title: data.truths.book.title })}</Link></h2>
        <div className="grid grid-cols-2">
          <Truth tone="tone-pink" title={t("talk.club")} average={data.truths.friends} color="var(--tone-ink)" empty="light-dark(#e58fb0, #6e3c54)" />
          <Truth tone="tone-green" title={t("talk.all")} average={data.truths.all} color="var(--pink)" empty="#2f7a62" />
        </div>
      </section>}
    </Screen>
  );
}

const Truth = ({ tone, title, average, color, empty }: { tone: string; title: string; average: Average; color: string; empty: string }) => (
  <div className={cn("block-tone flex flex-col gap-1.5 px-4 py-4", tone)}><b>{title}</b><span className="text-[2.875rem] leading-[0.9] font-bold tracking-[-0.05em]">{decimal(average.rating / 2, 1)}</span><Bookmarks rating={average.rating} color={color} empty={empty} /><span className="text-[0.9375rem]">{tn("book.ratings", average.count)}</span></div>
);

function Item({ item: i, me }: { item: FeedItem; me: number }) {
  const { chapters } = i.book;
  const did = i.what === "slip"
    ? i.held ? t("talk.wrote") : t(chapters ? "talk.wroteAt" : "talk.wrotePercent", { n: i.pos! })
    : t(i.again ? "talk.again" : i.what === "finished" ? "talk.finished" : "talk.gaveUp", { title: i.book.title });
  return (
    <article className="border-b-2 border-border py-4">
      <Link to={`/bok/${i.book.id}`} className="grid grid-cols-[62px_minmax(0,1fr)] gap-4">
        <Cover book={i.book} className="w-[62px]" />
        <div className="flex flex-col items-start gap-2">
          <p className="flex items-center gap-2 text-[0.9375rem]"><Face person={i.by} size={26} /><span><b>{i.by.id === me ? t("club.you") : nameOf(i.by)}</b> {did}</span></p>
          {i.held && i.what === "slip" && <div className="w-full rounded-2xl border-2 border-dashed border-muted-foreground px-3.5 py-2.5">
            <b>{t(chapters ? "talk.foldedAt" : "talk.foldedPercent", { n: i.pos! })}</b><br />
            {i.folded ? t("talk.foldedUntil") : i.mine ? t(chapters ? "talk.youAre" : "talk.youArePercent", { n: i.mine }) : t("talk.notStarted")}
          </div>}
          {i.held && i.what !== "slip" && <p className="text-muted-foreground">{t("talk.heldLine")}</p>}
          {i.text && <p className="text-xl leading-[1.17] font-medium tracking-[-0.015em]">{i.text}</p>}
          {i.rating !== null && <Bookmarks rating={i.rating} />}
        </div>
      </Link>
      <ReadAll longer={i.longer} by={i.by.id} bookId={i.book.id} className="ml-[calc(62px+1rem)]" />
      {i.what !== "slip" && i.text && <Heart by={i.by} bookId={i.book.id} hearts={i.hearts} hearted={i.hearted} className="-mb-3 ml-[calc(62px+1rem)] justify-start" />}
    </article>
  );
}
