import { useFmt, useSettings } from "./prefs";
import { ChartCard, cn } from "./ui";
import { t } from "./i18n";
import type { QualityView } from "@/shared/nextweek";
import { weekNumber } from "@/shared/dates";
import { NEXT, shortRung, subRung, type Thr } from "@/shared/nextweek";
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

/** The rung before, this week's and the next on an undertröskel ladder. */
function Rungs({ at, of, rungOf }: { at: number; of: number; rungOf: (i: number) => Thr }) {
  return (
    <div className="grid grid-cols-3 gap-2">
      {[at - 1, at, at + 1].map((i, k) => {
        const r = i >= 0 && i < of ? rungOf(i) : null;
        return (
          <div key={k} className={cn("flex flex-col gap-0.5 rounded-lg border p-2.5",
            k === 1 ? "border-signature bg-signature-soft text-signature-foreground" : "border-border", !r && "invisible")}>
            <span className="text-xs">{t(["quality.prev", "quality.now", "quality.next"][k] as "quality.now")}</span>
            <span className="text-sm font-semibold tabular-nums">{r ? `${r.reps}×${r.min} min` : ""}</span>
          </div>
        );
      })}
    </div>
  );
}

/** "Two run days of six": the days as small bars, filled up to `have`. */
function Days({ have, need }: { have: number; need: number }) {
  return (
    <div className="flex flex-col gap-1.5">
      <div className="flex justify-between gap-2 text-sm"><span>{t("quality.days")}</span><span className="tabular-nums">{t("quality.of", { have, need })}</span></div>
      <div className="grid gap-1" style={{ gridTemplateColumns: `repeat(${need}, minmax(0, 1fr))` }} role="presentation">
        {Array.from({ length: need }, (_, i) => <div key={i} className={cn("h-2 rounded-full", i < have ? "bg-signature" : "bg-muted")} />)}
      </div>
    </div>
  );
}

/**
 * "Kvalitetspass i veckan" (docs/decisions/fartlek-second-threshold.md): one, two or three quality sessions in the planned
 * week, what brings the next one in, and where the undertröskel sessions stand on their ladders.
 */
export function QualityCard({ q, thresholdPace }: { q: QualityView; thresholdPace: number | null }) {
  const fmt = useFmt();
  const n = q.week.sessions;
  const title = t(useSettings().settings.sports.length ? "tri.activities.qualityRun" : "quality.title");
  const max = Math.round((n >= 3 ? NEXT.qualityMaxThree : NEXT.qualityMaxTwo) * 100);
  const info = t("quality.info", {
    pct: Math.round(NEXT.qualityMaxTwo * 100), km: q.fromKm != null ? fmt.dist(q.fromKm, 0) : "–",
    pct3: Math.round(NEXT.qualityMaxThree * 100), km3: q.thirdFromKm != null ? fmt.dist(q.thirdFromKm, 0) : "–",
  });
  const forecast = q.forecast && (n < 2 ? q.fromKm : q.thirdFromKm) != null && (
    <p className="text-xs text-muted-foreground">
      {t("quality.forecast", { race: q.forecast.race, km: fmt.dist((n < 2 ? q.fromKm : q.thirdFromKm)!, 0), week: weekNumber(q.forecast.weekStart) })}
    </p>
  );
  return (
    <ChartCard title={title} info={info}
      headline={{ value: n || "–", context: t(n >= 2 ? "quality.headTwo" : "quality.headOne") }}>
      <div className="flex flex-col gap-4">
        {q.fromKm == null ? <p className="text-sm">{t("quality.noThreshold")}</p> : n >= 2 ? (
          <>
            <p className="text-sm">{t(n >= 3 ? "quality.threeText" : "quality.twoText")}</p>
            {q.sub && <Rungs at={q.sub.at} of={q.sub.of} rungOf={subRung} />}
            {n >= 3 && q.short && <Rungs at={q.short.at} of={q.short.of} rungOf={shortRung} />}
            {thresholdPace && <p className="text-xs text-muted-foreground">{t("quality.pace", { pace: fmt.pace(thresholdPace / SUB_SHARE) })}</p>}
            {q.week.share != null && (
              <Meter label={t("quality.share")} value={t("quality.shareOf", { pct: Math.round(q.week.share * 100), max })} of={(q.week.share * 100) / max} />
            )}
            {n === 2 && q.thirdFromKm != null && (
              <div className="flex flex-col gap-3 border-t border-border pt-3">
                <p className="text-sm">{t("quality.thirdText", { km: fmt.dist(q.thirdFromKm, 0), days: q.thirdDays })}</p>
                <Days have={q.week.days} need={q.thirdDays} />
                {forecast}
              </div>
            )}
            <p className="border-t border-border pt-3 text-xs text-muted-foreground">{t("quality.drops")}</p>
          </>
        ) : (
          <>
            <p className="text-sm">{t("quality.oneText", { km: fmt.dist(q.fromKm, 0), days: q.needDays })}</p>
            <Meter label={t("quality.weekKm")} value={t("quality.of", { have: q.week.km != null ? fmt.dist(q.week.km, 0) : "–", need: fmt.dist(q.fromKm, 0) })}
              of={(q.week.km ?? 0) / q.fromKm} />
            <Days have={q.week.days} need={q.needDays} />
            {forecast && <div className="border-t border-border pt-3">{forecast}</div>}
          </>
        )}
      </div>
    </ChartCard>
  );
}
