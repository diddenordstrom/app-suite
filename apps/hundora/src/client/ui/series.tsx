import { useState } from "react";
import { Link } from "react-router-dom";
import { cn } from "@homelab/ui";
import type { Ending, InSeries, SeriesPage } from "@/shared/api";
import { api, refresh, useAction, useQuery } from "../api";
import { decimal, t } from "../i18n";
import { Cover } from "./Cover";
import { ErrorLine } from "./kit";

export const isWhole = (num: number) => num >= 1 && Number.isInteger(num);
/** "Del 2 av 8 i …", or for one in between only its number. */
export const partText = (s: InSeries) => t(isWhole(s.num) ? "series.partOf" : "series.between", { n: decimal(s.num), total: s.total, name: s.name });

export const useSeries = (bookId: number) => useQuery<SeriesPage | null>(`/books/${bookId}/series`).data;
/** Where a book is in its series, as the header says it. */
export function placeIn(s: SeriesPage | null | undefined, bookId: number): InSeries | null {
  const part = s?.parts.find((p) => p.book.id === bookId);
  return s && part ? { id: s.id, name: s.name, num: part.num, total: s.total } : null;
}

/** The other books, each a tap away. */
export function SeriesRow({ series: s, bookId }: { series: SeriesPage; bookId: number }) {
  if (s.parts.length < 2) return null;
  return (
    <section className="pt-7">
      <div className="flex items-center justify-between gap-4 px-5"><h2 className="heading">{t("series.books")}</h2><Link to={`/serie/${s.id}`} className="quiet shrink-0">{t("series.whole")}</Link></div>
      <ol className="mt-2 flex gap-3.5 overflow-x-auto px-5 pt-1 pb-2">{s.parts.map(({ num, book, status }) => {
        const here = book.id === bookId;
        const what = <>
          <Cover book={book} className={cn("w-full", here && "outline-3 outline-offset-2 outline-orange")} />
          <span className="mt-2.5 block text-sm text-muted-foreground">{[t("series.part", { n: decimal(num) }), here ? t("series.this") : status === "finished" && t("series.finished")].filter(Boolean).join(" · ")}</span>
          <b lang="sv" className="block text-[0.9375rem] leading-tight">{book.title}</b></>;
        return <li key={book.id} className="w-28 shrink-0">{here ? <div aria-current="true">{what}</div> : <Link to={`/bok/${book.id}`} className="block focus-visible:-outline-offset-3">{what}</Link>}</li>;
      })}</ol>
    </section>
  );
}

/** After a finished part: the one that comes next, to put on the pile or leave. */
export function NextPart({ next }: { next: NonNullable<Ending["next"]> }) {
  const { run, busy, error } = useAction();
  // One that was there before isn't taken off the pile from here: there may be slips in it.
  const [was] = useState(next.wanted);
  const flip = () => void run(async () => {
    if (next.wanted) await api("DELETE", `/books/${next.book.id}/reading`); else await api("PUT", `/books/${next.book.id}/reading`, { status: "want" });
    await refresh();
  });
  return (
    <div className="tone-pink block-tone grid grid-cols-[86px_minmax(0,1fr)] items-center gap-4 p-4">
      <Link to={`/bok/${next.book.id}`} tabIndex={-1} aria-hidden><Cover book={next.book} className="w-[86px]" /></Link>
      <div className="flex flex-col gap-2">
        <span><b>{t("series.next")}</b>, {t("series.nextOf", { n: next.num, total: next.total })}</span>
        <b lang="sv" className="text-[1.375rem] leading-[1.05] tracking-[-0.03em]">{next.book.title}</b>
        <ErrorLine>{error}</ErrorLine>
        <button type="button" aria-pressed={next.wanted} disabled={busy || was} onClick={flip} className={cn("pill min-h-11.5 text-base disabled:opacity-100", !next.wanted && "pill-line")}>{t(next.wanted ? "series.onPile" : "series.want")}</button>
      </div>
    </div>
  );
}
