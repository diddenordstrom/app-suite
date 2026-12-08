import type { TrainingSummaryRow } from "@/shared/training";
import { t } from "../i18n";
import { cellText, modeName, rangeText } from "../training/text";
import type { CheckoutOptions, ClockOptions } from "@/shared/training";

/** Row title and meta: "Runt klockan" / "Dubbel · 6 pass", "Utgång 41–100" / "3 pilar · 5 pass". */
function rowText(r: TrainingSummaryRow): { name: string; meta: string } {
  const n = r.sessions === 1 ? t("training.sessions.one") : t("training.sessions", { count: r.sessions });
  if (r.mode === "clock") return { name: modeName("clock"), meta: `${t(`training.ring.${(r.options as ClockOptions).ring}`)} · ${n}` };
  if (r.mode === "bobs27") return { name: modeName("bobs27"), meta: n };
  const o = r.options as CheckoutOptions;
  return { name: t("training.row.checkout", { range: rangeText(o) }), meta: `${t(`training.darts${o.dartsPerAttempt}`)} · ${n}` };
}

/** Last and best per mode and option; `highlight` marks the row of the session just played. */
export function TrainingSummaryTable({ rows, highlight }: { rows: TrainingSummaryRow[]; highlight?: string }) {
  return (
    <div>
      <div className="grid grid-cols-[minmax(0,1fr)_72px_72px] py-1 text-xs text-muted-foreground">
        <span /><span className="text-right">{t("training.last")}</span><span className="text-right">{t("training.bestHead")}</span>
      </div>
      {rows.map((r) => {
        const { name, meta } = rowText(r);
        return (
          <div key={r.key} className="grid grid-cols-[minmax(0,1fr)_72px_72px] items-center border-t border-border py-2 tabular-nums">
            <div className="min-w-0">
              <div className="truncate text-sm font-extrabold">{name}</div>
              <div className="truncate text-xs text-muted-foreground">{meta}</div>
            </div>
            <span className={`text-right text-[15px] font-black ${r.key === highlight ? "text-signature-foreground" : ""}`}>{cellText(r.mode, r.last)}</span>
            <span className="text-right text-[15px] font-bold text-muted-foreground">{cellText(r.mode, r.best)}</span>
          </div>
        );
      })}
    </div>
  );
}
