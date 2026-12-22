/**
 * Utveckling's "Pulskurva" (docs/decisions/fartlek-reserve-and-hr-curve.md): the highest average heart rate held per duration, the last
 * 84 days against all time, with the threshold and max heart rate it can be checked against.
 */
import { Link } from "react-router-dom";
import { LineChart, Stat, type LineSeries } from "./ui";
import { fmtDay } from "./bits";
import { t } from "./i18n";
import { durationLabel } from "./perf";
import { hrCheck, type DatedHrEffort } from "@/shared/hrcurve";

export interface HrCurveData { recent: DatedHrEffort[]; allTime: DatedHrEffort[]; thresholdHr: number | null; maxHr: number | null }

const TILES = [60, 1200, 3600];

export function HrCurveBody({ data }: { data: HrCurveData }) {
  const pts = (c: DatedHrEffort[]) => c.map((e) => ({ x: Math.log(e.durationS), y: e.bpm }));
  const series: LineSeries[] = [
    { key: "all", label: t("power.trend.allTime"), color: "var(--period-before)", points: pts(data.allTime) },
    { key: "recent", label: t("power.trend.recent"), color: "var(--metric-hr)", dots: true, points: pts(data.recent) },
  ];
  const check = hrCheck(data.recent, data.thresholdHr, data.maxHr);
  return (
    <div className="flex flex-col gap-4">
      {data.recent.length > 0 && (
        <div className="grid grid-cols-3 gap-4">
          {TILES.map((d) => data.recent.find((e) => e.durationS === d)).filter((e) => e != null).map((e) => (
            <Stat key={e.durationS} label={durationLabel(e.durationS)} value={Math.round(e.bpm)}
              sub={<Link className="underline underline-offset-2" to={`/activities/${encodeURIComponent(e.activityId)}`}>{fmtDay(e.date, { day: "numeric", month: "short" })}</Link>} />
          ))}
        </div>
      )}
      <LineChart height={180} xFormat={(x) => durationLabel(Math.exp(x))} yFormat={(v) => `${Math.round(v)}`} legend series={series}
        refLines={data.thresholdHr ? [{ y: data.thresholdHr, label: t("hrCurve.threshold", { hr: data.thresholdHr }) }] : []} />
      {check && <p className="text-sm text-muted-foreground">{t(`hrCurve.check.${check.kind}`, { bpm: check.bpm, duration: durationLabel(check.durationS), setting: check.setting })}{" "}
        <Link className="text-primary hover:underline" to="/settings/zones">{t("hrCurve.toSettings")}</Link></p>}
    </div>
  );
}
