import { useFmt } from "./prefs";
import { ChartCard, cn } from "./ui";
import { t } from "./i18n";
import type { QualityView } from "@/shared/nextweek";
import { weekNumber } from "@/shared/dates";
import { NEXT, subRung } from "@/shared/nextweek";
import { SUB_SHARE } from "@/shared/steps";

/** A thin bar: how far `value` has come towards `of`. */
function Meter({ label, value, of }: { label: string; value: string; of: number }) {
  return (
    <div className="flex flex-col gap-1.5">
      <div className="flex justify-between gap-2 text-sm"><span>{label}</span><span className="tabular-nums">{value}</span></div>
      <div className="h-2 overflow-hidden rounded-full bg-muted" role="presentation">
        <div className="h-2 rounded-full bg-signature" style={{ width: `${Math.round(Math.max(0, Math.min(1, of)) * 100)}%` }} />
      </div>
    </div>
  );
}

const reps = (i: number) => { const r = subRung(i); return `${r.reps}×${r.min} min`; };

/**
 * "Kvalitetspass i veckan" (docs/decisions/fartlek-second-threshold.md): one or two quality sessions in the planned week,
 * and what brings the second one (undertröskel) in, or where it stands on its ladder.
 */
export function QualityCard({ q, thresholdPace }: { q: QualityView; thresholdPace: number | null }) {
  const fmt = useFmt();
  const two = q.week.sessions >= 2;
  const title = t("quality.title");
  const info = t("quality.info", { pct: Math.round(NEXT.qualityMaxTwo * 100), km: q.fromKm != null ? fmt.dist(q.fromKm, 0) : "–" });
  return (
    <ChartCard title={title} info={info}
      headline={{ value: q.week.sessions || "–", context: t(two ? "quality.headTwo" : "quality.headOne") }}>
      <div className="flex flex-col gap-4">
        {q.fromKm == null ? <p className="text-sm">{t("quality.noThreshold")}</p> : two ? (
          <>
            <p className="text-sm">{t("quality.twoText")}</p>
            {q.sub && (
              <div className="grid grid-cols-3 gap-2">
                {[q.sub.at - 1, q.sub.at, q.sub.at + 1].map((i, k) => (
                  <div key={k} className={cn("flex flex-col gap-0.5 rounded-lg border p-2.5",
                    k === 1 ? "border-signature bg-signature-soft text-signature-foreground" : "border-border", (i < 0 || i >= q.sub!.of) && "invisible")}>
                    <span className="text-xs">{t(["quality.prev", "quality.now", "quality.next"][k] as "quality.now")}</span>
                    <span className="text-sm font-semibold tabular-nums">{i >= 0 && i < q.sub!.of ? reps(i) : ""}</span>
                  </div>
                ))}
              </div>
            )}
            {thresholdPace && <p className="text-xs text-muted-foreground">{t("quality.pace", { pace: fmt.pace(thresholdPace / SUB_SHARE) })}</p>}
            {q.week.share != null && (
              <Meter label={t("quality.share")} value={t("quality.shareOf", { pct: Math.round(q.week.share * 100), max: Math.round(NEXT.qualityMaxTwo * 100) })}
                of={q.week.share / NEXT.qualityMaxTwo} />
            )}
            <p className="border-t border-border pt-3 text-xs text-muted-foreground">{t("quality.drops")}</p>
          </>
        ) : (
          <>
            <p className="text-sm">{t("quality.oneText", { km: fmt.dist(q.fromKm, 0), days: q.needDays })}</p>
            <Meter label={t("quality.weekKm")} value={t("quality.of", { have: q.week.km != null ? fmt.dist(q.week.km, 0) : "–", need: fmt.dist(q.fromKm, 0) })}
              of={(q.week.km ?? 0) / q.fromKm} />
            <div className="flex flex-col gap-1.5">
              <div className="flex justify-between gap-2 text-sm"><span>{t("quality.days")}</span><span className="tabular-nums">{t("quality.of", { have: q.week.days, need: q.needDays })}</span></div>
              <div className="grid gap-1" style={{ gridTemplateColumns: `repeat(${q.needDays}, minmax(0, 1fr))` }} role="presentation">
                {Array.from({ length: q.needDays }, (_, i) => <div key={i} className={cn("h-2 rounded-full", i < q.week.days ? "bg-signature" : "bg-muted")} />)}
              </div>
            </div>
            {q.forecast && (
              <p className="border-t border-border pt-3 text-xs text-muted-foreground">
                {t("quality.forecast", { race: q.forecast.race, km: fmt.dist(q.fromKm, 0), week: weekNumber(q.forecast.weekStart) })}
              </p>
            )}
          </>
        )}
      </div>
    </ChartCard>
  );
}
