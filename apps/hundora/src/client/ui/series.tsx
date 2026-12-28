import { useState } from "react";
import { Link } from "react-router-dom";
import { cn } from "@homelab/ui";
import type { Ending, InSeries } from "@/shared/api";
import { api, refresh, useAction } from "../api";
import { decimal, t } from "../i18n";
import { Cover } from "./Cover";
import { ErrorLine } from "./kit";

export const isWhole = (num: number) => num >= 1 && Number.isInteger(num);
/** "Del 2 av 8 i …", or for one in between only its number. */
export const partText = (s: InSeries) => t(isWhole(s.num) ? "series.partOf" : "series.between", { n: decimal(s.num), total: s.total, name: s.name });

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
