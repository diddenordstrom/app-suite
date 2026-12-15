/**
 * Värme on Utveckling (docs/decisions/fartlek-heat.md): what warm weather costs on easy runs, and whether that cost
 * falls over a warm spell. Two questions behind a pill switch: pulse cost against temperature (a dot per run, a
 * line through the warmer ones) and the warm runs over time (acclimatisation).
 */
import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { ChartCard, ScatterChart, SegmentedControl } from "./ui";
import { useFmt } from "./prefs";
import { fmtDay } from "./bits";
import { locale, t, tn } from "./i18n";
import type { TrendsData } from "./types";
import { HEAT, heatCostAt } from "@/shared/heat";
import { addDays, daysBetween } from "@/shared/dates";
import { EASY_MIN } from "@/shared/zones";

const day = (d: string) => fmtDay(d, { day: "numeric", month: "short" });
/** Rounded first, so a value just under zero reads 0 and not −0. */
const round = (v: number, digits: number) => Math.round(v * 10 ** digits) / 10 ** digits || 0;
const signedPct = (v: number, digits = 0) => `${round(v, digits).toLocaleString(locale, { signDisplay: "exceptZero" })} %`;

export function HeatCard({ heat, className }: { heat: NonNullable<TrendsData["heat"]>; className?: string }) {
  const fmt = useFmt();
  const nav = useNavigate();
  const [tab, setTab] = useState<"temp" | "acclim">("temp");
  const imperial = fmt.units === "imperial";
  // Temperatures stay °C underneath; only the labels follow the units.
  const deg = (c: number, digits = 0) => imperial ? `${round(c * 9 / 5 + 32, 0)} °F` : `${round(c, digits).toLocaleString(locale)} °C`;
  const open = (id: string) => nav(`/activities/${encodeURIComponent(id)}`);
  const { fit, warm } = heat;
  const per = imperial ? t("heat.perFiveF") : t("heat.perFive");
  const warmest = heat.points.reduce((a, p) => (p.tempC > a.tempC ? p : a), heat.points[0]!);
  const tip = (p: (typeof heat.points)[number]) => (
    <>
      {p.dewC != null && <div className="flex justify-between gap-3"><span>{t("heat.dew")}</span><span className="tabular-nums">{deg(p.dewC)}</span></div>}
      <div className="mt-1 text-muted-foreground">{t("heat.beats", { n: p.beatsPerKm })} · {p.hr} bpm · {fmt.pace(p.paceSecPerKm)}</div>
    </>
  );

  const info = tab === "temp"
    ? t("heat.info", { cool: deg(HEAT.coolBelow), from: deg(HEAT.fitFrom), min: EASY_MIN * 100, km: fmt.dist(HEAT.minKm) })
    : t(warm.basis === "line" ? "heat.infoAcclimLine" : "heat.infoAcclim", { warm: deg(HEAT.warm), n: HEAT.ends });
  const action = (
    <SegmentedControl aria-label={t("heat.title")} value={tab} onChange={setTab}
      options={[{ value: "temp", label: t("heat.tab.temp") }, { value: "acclim", label: t("heat.tab.acclim") }]} />
  );

  if (tab === "acclim") {
    const change = warm.first != null && warm.last != null ? warm.last - warm.first : null;
    const firstDate = warm.points[0]?.date;
    // Against the line when there is one: each run's own temperature taken out, so a hotter day late on doesn't hide a gain.
    const onLine = warm.basis === "line";
    const yOf = (p: (typeof warm.points)[number]) => (onLine ? p.overLine! : p.costPct);
    const yLabel = onLine ? t("heat.overLine") : t("heat.cost");
    return (
      <ChartCard className={className} title={t("heat.title")} sub={t("heat.sub")} info={info} action={action}
        headline={warm.last != null ? {
          label: t(onLine ? "heat.acclimLabelLine" : "heat.acclimLabel", { n: HEAT.ends }),
          value: signedPct(warm.last),
          context: change != null && firstDate
            ? <span className={change <= -1 ? "text-success" : change >= 1 ? "text-warning" : "text-muted-foreground"}>{t("heat.acclimSince", { change: signedPct(change), n: HEAT.ends, date: day(firstDate) })}</span>
            : undefined,
        } : undefined}
        stats={warm.points.length ? [
          { label: t("heat.warmRuns"), value: warm.points.length, sub: t("heat.warmFrom", { temp: deg(HEAT.warm) }) },
          { label: t("heat.warmest"), value: deg(warmest.tempC), sub: day(warmest.date) },
        ] : undefined}>
        {warm.points.length >= HEAT.ends * 2 ? (
          // Days since the first warm run on the x axis, so the ticks fall on whole days and the summer fills the width.
          <ScatterChart height={190} xLabel={t("heat.date")} yLabel={yLabel} color="var(--metric-cost)"
            xFormat={(d) => day(addDays(warm.points[0]!.date, Math.round(d)))} yFormat={(v) => signedPct(v)}
            refLines={[{ y: 0 }]} onPick={open}
            points={warm.points.map((p) => ({ key: p.id, x: daysBetween(warm.points[0]!.date, p.date), y: yOf(p), title: day(p.date),
              tip: <>
                <div className="flex justify-between gap-3"><span>{t("heat.temp")}</span><span className="tabular-nums">{deg(p.tempC)}</span></div>
                {onLine && <div className="flex justify-between gap-3"><span>{t("heat.cost")}</span><span className="tabular-nums">{signedPct(p.costPct)}</span></div>}
                {tip(p)}
              </> }))} />
        ) : <p className="py-8 text-center text-sm text-muted-foreground">{t("heat.acclimEmpty", { n: HEAT.ends * 2, temp: deg(HEAT.warm) })}</p>}
      </ChartCard>
    );
  }

  return (
    <ChartCard className={className} title={t("heat.title")} sub={t("heat.sub")} info={info} action={action}
      headline={fit ? {
        label: t("heat.slopeLabel", { from: deg(HEAT.fitFrom) }),
        value: signedPct(fit.b * 5, 1),
        unit: per,
        context: t("heat.at", { temp: deg(25) }) + `: ${signedPct(heatCostAt(fit, 25))}`,
      } : undefined}
      stats={[
        { label: t("heat.baseline"), value: t("heat.baselineValue", { n: heat.baseline }), sub: heat.baselineFrom === "cool" ? tn("heat.baselineSub", heat.coolRuns, { temp: deg(HEAT.coolBelow) }) : t("heat.baselineAll") },
        { label: t("heat.runs"), value: heat.points.length, sub: t("heat.runsSub") },
      ]}>
      <ScatterChart height={210} xLabel={t("heat.temp")} yLabel={t("heat.cost")} color="var(--metric-cost)"
        xFormat={(c) => deg(c)} yFormat={(v) => signedPct(v)}
        refLines={[{ y: 0 }]} hollowLabel={t("heat.belowFit", { temp: deg(HEAT.fitFrom) })}
        line={fit ? { x0: fit.from, y0: heatCostAt(fit, fit.from), x1: fit.to, y1: heatCostAt(fit, fit.to), label: t("heat.fit") } : undefined}
        emptyText={t("heat.empty")} onPick={open}
        points={heat.points.map((p) => ({ key: p.id, x: p.tempC, y: p.costPct, hollow: p.tempC < HEAT.fitFrom, title: day(p.date), tip: tip(p) }))} />
      {!fit && heat.points.length >= 2 && (
        <p className="mt-2 text-xs text-muted-foreground">{t("heat.noLine", { n: HEAT.minFit, temp: deg(HEAT.fitFrom), spread: imperial ? `${Math.round(HEAT.minSpread * 9 / 5)} °F` : `${HEAT.minSpread} °C` })}</p>
      )}
    </ChartCard>
  );
}
