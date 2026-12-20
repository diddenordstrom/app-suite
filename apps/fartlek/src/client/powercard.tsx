/**
 * Utveckling's "Effekt" card (docs/decisions/fartlek-pace-power-zones.md): critical power over 26 weeks and the best
 * power per duration, the last 84 days against all time. Shown only when a run has power; nothing here is required.
 */
import { LineChart, Stat, type LineSeries } from "./ui";
import { useApi } from "./http";
import { locale, t } from "./i18n";
import { durationLabel } from "./perf";
import { fmtNum } from "@/shared/format";
import { toDate, type ISODate } from "@/shared/dates";
import type { DatedPowerEffort, ResolvedCp } from "@/shared/power";

export interface PowerTrendData {
  runs: number;
  cp: (ResolvedCp & { wPerKg: number | null }) | null;
  best: { recent: DatedPowerEffort[]; allTime: DatedPowerEffort[] };
  history: { date: ISODate; cp: number | null; wPrimeJ: number | null }[];
}

const ms = (d: string) => toDate(d).getTime();
const watts = (v: number) => `${Math.round(v)} W`;
/** Weeks back for the change under the headline, like VO2max's. */
const CHANGE_WEEKS = 8;

/** The power data for the card, or null while it loads or when no run has power (the card is then left out). */
export function usePowerTrend(): PowerTrendData | null {
  const { data } = useApi<PowerTrendData>("/power");
  return data && data.runs > 0 ? data : null;
}

export function PowerTrendBody({ data, xFormat }: { data: PowerTrendData; xFormat: (x: number) => string }) {
  const hist = data.history.filter((h): h is { date: ISODate; cp: number; wPrimeJ: number | null } => h.cp != null);
  const latest = hist.at(-1) ?? null;
  const before = hist.length > CHANGE_WEEKS ? hist[hist.length - 1 - CHANGE_WEEKS] : null;
  const change = latest && before ? Math.round(latest.cp - before.cp) : null;
  const lx = (e: DatedPowerEffort) => Math.log(e.durationS);
  const pts = (c: DatedPowerEffort[]) => c.map((e) => ({ x: lx(e), y: e.watts }));
  const curve: LineSeries[] = [
    { key: "all", label: t("power.trend.allTime"), color: "var(--period-before)", points: pts(data.best.allTime) },
    { key: "recent", label: t("power.trend.recent"), color: "var(--period-now)", dots: true, points: pts(data.best.recent) },
  ];
  const cp = data.cp;
  return (
    <div className="flex flex-col gap-4">
      {cp ? (
        <div className="grid grid-cols-2 gap-4">
          <Stat label={t("power.trend.cp")} value={watts(cp.cp)}
            sub={change == null ? undefined : t("power.trend.change", { change: change.toLocaleString(locale, { signDisplay: "exceptZero" }), weeks: CHANGE_WEEKS })} />
          {cp.wPerKg != null && <Stat label={t("power.trend.perKg")} value={fmtNum(cp.wPerKg, 1, 1, locale)} sub="W/kg" />}
        </div>
      ) : <p className="text-sm text-muted-foreground">{t("power.trend.noCp")}</p>}
      {hist.length > 1 && (
        <LineChart height={150} xFormat={xFormat} yFormat={(v) => `${Math.round(v)}`}
          series={[{ key: "cp", label: t("power.trend.cp"), color: "var(--metric-fitness)", points: hist.map((h) => ({ x: ms(h.date), y: h.cp })) }]} />
      )}
      {data.best.allTime.length > 1 && (
        <div>
          <div className="text-sm font-semibold">{t("power.trend.bestTitle")}</div>
          <LineChart height={180} xFormat={(x) => durationLabel(Math.exp(x))} yFormat={(v) => `${Math.round(v)}`} legend
            refLines={cp ? [{ y: cp.cp, label: t("power.trend.cpLine", { cp: Math.round(cp.cp) }) }] : []} series={curve} />
        </div>
      )}
    </div>
  );
}
