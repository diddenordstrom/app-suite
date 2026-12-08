import { Button } from "../ui";
import { Link } from "react-router-dom";
import { locale, t } from "../i18n";
import { formatDecimal, type LegStat } from "./format";

export interface LegSheetProps {
  code: string;
  cricket: boolean;
  matchOver: boolean;
  legNo: number;
  title: string;
  sub: string;
  names: string[];
  legsWon: number[];
  stats: LegStat[];
  saved: boolean;
  canUndo: boolean;
  onNext: () => void;
  onRematch: () => void;
  onUndo: () => void;
}

/** Bottom sheet after a won leg: stats per player for that leg, then Nästa leg or Revansch / Till gänget. */
export function LegSheet(p: LegSheetProps) {
  const head = "text-xs text-muted-foreground";
  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-overlay">
      <div role="dialog" aria-modal="true" aria-label={p.title} className="flex w-full max-w-md flex-col gap-3.5 rounded-t-[20px] bg-card px-4 pt-5 pb-[calc(1.5rem+env(safe-area-inset-bottom))] shadow-lg">
        <div>
          <span className="inline-block rounded-full bg-signature-soft px-2.5 py-0.5 text-[13px] font-extrabold text-signature-foreground">{p.matchOver ? t("match.sheet.done") : t("match.sheet.leg", { n: p.legNo })}</span>
          <h2 className="mt-2 text-2xl font-black">{p.title}</h2>
          <p className="mt-0.5 text-sm text-muted-foreground">{p.sub}</p>
        </div>
        <div className="grid grid-cols-[1.4fr_1fr_1fr_1fr] gap-y-1.5 text-sm tabular-nums">
          <span className={head}>{t("match.col.player")}</span>
          <span className={`${head} text-right`}>{t("match.col.legs")}</span>
          <span className={`${head} text-right`}>{p.cricket ? t("match.col.mpr") : t("match.col.avg")}</span>
          <span className={`${head} text-right`}>{t("match.col.best")}</span>
          {p.names.map((n, i) => [
            <span key={`n${i}`} className="truncate font-extrabold">{n}</span>,
            <span key={`l${i}`} className="text-right font-extrabold">{p.legsWon[i]}</span>,
            <span key={`a${i}`} className="text-right">{formatDecimal(p.stats[i].value, p.stats[i].hasData, locale)}</span>,
            <span key={`b${i}`} className="text-right">{p.cricket ? t("match.marksShort", { count: p.stats[i].best }) : p.stats[i].best}</span>,
          ])}
        </div>
        {p.matchOver ? (
          <>
            <div className="flex gap-2">
              <Link to={`/g/${p.code}`} className="inline-flex h-11 flex-1 items-center justify-center rounded-[14px] border border-card-edge bg-card text-[15px] font-bold shadow-control">{t("match.toGang")}</Link>
              <Button onClick={p.onRematch} className="h-11 flex-1 rounded-[14px] text-[15px] font-bold">{t("match.rematch")}</Button>
            </div>
            {p.saved && <p className="flex items-center gap-1.5 text-[13px] font-bold text-success"><svg viewBox="0 0 24 24" className="size-4" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M5 12l5 5 9-10" /></svg>{t("match.saved")}</p>}
          </>
        ) : (
          <Button onClick={p.onNext} className="h-[50px] rounded-[14px] text-base font-bold">{t("match.nextLeg")}</Button>
        )}
        <Button variant="ghost" onClick={p.onUndo} disabled={!p.canUndo} className="h-9 font-bold text-primary">{t("match.undoLast")}</Button>
      </div>
    </div>
  );
}
