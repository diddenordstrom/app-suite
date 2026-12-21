import { useState } from "react";
import { useApi } from "../http";
import { BarChart, Card, CardTitle, EmptyState, ErrorText, SegmentedControl, Spinner } from "../ui";
import { fmtDay } from "../bits";
import { locale, t } from "../i18n";
import { exName, fmtKg } from "../gymlog";
import { GymHeader } from "../gymroutine";
import { MuscleWeek } from "../musclemap";
import { weekNumber } from "@/shared/dates";
import type { GymStats as Stats, LiftTrend, LiftUnit } from "@/shared/gymstats";

/*
 * Gym statistics (docs/decisions/fartlek-gym-module.md, "Gym tab"). A runner cares about the race, not the
 * leg press, so the page leads with how the gym fits the run week and keeps the kilos further down.
 */

const PERIODS = ["4", "8", "12", "26"] as const;
type Period = (typeof PERIODS)[number];

export function GymStats() {
  const [weeks, setWeeks] = useState<Period>("8");
  const { data, error } = useApi<Stats>(`/gym/stats?weeks=${weeks}`);
  return (
    <div className="mx-auto max-w-xl space-y-4">
      <GymHeader />
      <SegmentedControl aria-label={t("gym.stats.period")} className="w-full [&>button]:flex-1" value={weeks}
        options={PERIODS.map((v) => ({ value: v, label: t("gym.stats.weeks", { n: Number(v) }) }))} onChange={setWeeks} />
      <ErrorText>{error}</ErrorText>
      {!data ? <div className="grid place-items-center py-10"><Spinner /></div>
        : data.sessions === 0 ? <EmptyState title={t("gym.stats.empty")} />
        : <Body s={data} />}
    </div>
  );
}

const amount = (v: number, unit: LiftUnit) => unit === "s" ? `${v} ${t("gym.sec")}` : unit === "kg" ? `${fmtKg(v)} ${t("gym.kg")}` : `${v} ${t("gym.reps")}`;

function Body({ s }: { s: Stats }) {
  const perWeek = s.sessions / s.weeks.length;
  return <>
    <div className="grid grid-cols-3 gap-2">
      <Kpi label={t("gym.stats.sessions")} value={t("gym.stats.ofPlanned", { done: s.sessions, planned: s.planned })} />
      <Kpi label={t("gym.stats.perWeek")} value={perWeek.toLocaleString(locale, { maximumFractionDigits: 1 })} />
      <Kpi label={t("gym.stats.minutes")} value={s.minutes != null ? `${s.minutes} min` : "–"} />
    </div>

    <Card className="space-y-3">
      <CardTitle>{t("gym.stats.regularity")}</CardTitle>
      <BarChart height={120} yFormat={(y) => (Number.isInteger(y) ? String(y) : "")} valueLabel={t("gym.stats.done")}
        bars={s.weeks.map((w) => ({
          key: w.start, label: `v${weekNumber(w.start)}`, value: w.done, marker: w.planned || null,
          tip: t("gym.stats.week", { n: weekNumber(w.start), done: w.done, planned: w.planned }),
        }))} />
    </Card>

    <Card className="space-y-2">
      <CardTitle>{t("gym.stats.runWeek")}</CardTitle>
      <dl className="space-y-1.5 text-sm">
        <Line label={t("gym.stats.legsBeforeKey")} value={String(s.legsBeforeKey)} good={s.legsBeforeKey === 0} />
        <Line label={t("gym.stats.easyAfter")} value={t("gym.stats.ofPlanned", { done: s.easyAfter, planned: s.sessions })} />
        <Line label={t("gym.stats.legShare")} value={t("gym.stats.ofPlanned", { done: s.legSessions, planned: s.sessions })} />
      </dl>
    </Card>

    {Object.keys(s.muscles.load).length > 0 && (
      <Card className="space-y-3">
        <div><CardTitle>{t("gym.muscles.weekTitle")}</CardTitle><p className="text-xs text-muted-foreground">{t(s.muscles.averaged > 1 ? "gym.muscles.average" : "gym.muscles.averageOne", { n: s.muscles.averaged })}</p></div>
        <MuscleWeek data={s.muscles} starts={s.weeks.map((w) => w.start)} />
      </Card>
    )}

    <Card className="space-y-1">
      <div className="flex items-baseline justify-between gap-2"><CardTitle>{t("gym.stats.strength")}</CardTitle><span className="text-xs text-muted-foreground">{t("gym.stats.strengthHint")}</span></div>
      {s.lifts.length ? <ul>{s.lifts.map((l) => <Lift key={l.exercise} l={l} />)}</ul>
        : <p className="text-sm text-muted-foreground">{t("gym.stats.fewLifts")}</p>}
    </Card>

    <Card className="space-y-3">
      <div className="flex items-baseline justify-between gap-2"><CardTitle>{t("gym.stats.volume")}</CardTitle><span className="text-xs text-muted-foreground">{t("gym.stats.volumeUnit")}</span></div>
      <BarChart height={120} yFormat={(y) => (y / 1000).toLocaleString(locale, { maximumFractionDigits: 1 })}
        bars={s.weeks.map((w) => ({ key: w.start, label: `v${weekNumber(w.start)}`, value: w.volume, tip: `v${weekNumber(w.start)}: ${t("gym.volumeTons", { t: (w.volume / 1000).toLocaleString(locale, { maximumFractionDigits: 1 }) })}` }))} />
    </Card>
  </>;
}

function Kpi({ label, value }: { label: string; value: string }) {
  return (
    <Card className="space-y-0.5 p-3">
      <div className="text-xs text-muted-foreground">{label}</div>
      <div className="text-xl font-semibold tabular-nums">{value}</div>
    </Card>
  );
}

function Line({ label, value, good }: { label: string; value: string; good?: boolean }) {
  return <div className="flex items-baseline justify-between gap-3"><dt className="text-muted-foreground">{label}</dt><dd className={`font-semibold tabular-nums ${good ? "text-success" : ""}`}>{value}</dd></div>;
}

/** One exercise: its best set per session as a small line, first and last value, and the change. */
function Lift({ l }: { l: LiftTrend }) {
  const diff = Math.round((l.last - l.first) * 100) / 100;
  const label = t("gym.stats.trend", { name: exName(l.exercise), first: amount(l.first, l.unit), last: amount(l.last, l.unit) });
  return (
    <li className="flex items-center gap-3 border-t border-border py-2.5 first:border-t-0">
      <span className="min-w-0 flex-1">
        <span className="block font-medium">{exName(l.exercise)}</span>
        <span className="block text-xs text-muted-foreground">{fmtDay(l.points[0].date, { day: "numeric", month: "short" })}–{fmtDay(l.points[l.points.length - 1].date, { day: "numeric", month: "short" })} · {l.sessions}×</span>
      </span>
      <Trend values={l.points.map((p) => p.value)} label={label} />
      <span className="w-20 shrink-0 text-right">
        <span className="block font-semibold tabular-nums">{amount(l.last, l.unit)}</span>
        <span className={`block text-xs tabular-nums ${diff > 0 ? "text-success" : "text-muted-foreground"}`}>{diff > 0 ? "+" : diff < 0 ? "−" : "±"}{fmtKg(Math.abs(diff))}</span>
      </span>
    </li>
  );
}

/** A small line from the lowest to the highest value (not from zero), so a few kilos show. */
function Trend({ values, label }: { values: number[]; label: string }) {
  const w = 96, h = 32;
  const lo = Math.min(...values), hi = Math.max(...values), span = hi - lo || 1;
  const pts = values.map((v, i) => `${(i / (values.length - 1)) * (w - 8) + 4},${h - 4 - ((v - lo) / span) * (h - 8)}`).join(" ");
  const [lx, ly] = pts.split(" ").at(-1)!.split(",");
  return (
    <svg width={w} height={h} role="img" aria-label={label} className="shrink-0">
      <title>{label}</title>
      <polyline points={pts} fill="none" stroke="var(--chart-1)" strokeWidth={2} strokeLinejoin="round" strokeLinecap="round" />
      <circle cx={lx} cy={ly} r={4} fill="var(--chart-1)" stroke="var(--card)" strokeWidth={2} />
    </svg>
  );
}
