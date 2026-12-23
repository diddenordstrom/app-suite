import { ChartCard, LineChart, type LineSeries } from "./ui";
import { fmtDay } from "./bits";
import { useApi } from "./http";
import { useSettings } from "./prefs";
import { locale, t } from "./i18n";
import { sportColor, SportIcon, sportName } from "./sport";
import { daysBetween, toDate, type ISODate } from "@/shared/dates";
import type { PmcPoint } from "@/shared/load";
import type { Discipline } from "@/shared/types";

export interface SportFitnessData { days: number; sports: Partial<Record<Discipline, PmcPoint[]>>; total: PmcPoint[]; running: PmcPoint[] }

/** As far back as the server answers. */
const MAX_DAYS = 1100;
const ORDER: Discipline[] = ["swim", "bike", "run"];
const ms = (d: string) => toDate(d).getTime();
const signed = (v: number) => Math.round(v).toLocaleString(locale, { signDisplay: "exceptZero" });

/** Utveckling's "Form per sport": each sport by its own load in full and all together, beside running fitness, which steers the plan. Only with cycling or swimming on. */
export function SportFitnessCard({ from, today, chart }: { from: ISODate; today: ISODate; chart: Omit<Parameters<typeof LineChart>[0], "series" | "yFormat"> }) {
  const { settings } = useSettings();
  const on = settings.sports.length > 0, days = Math.min(MAX_DAYS, Math.max(7, daysBetween(from, today) + 1));
  const { data } = useApi<SportFitnessData>(on ? `/sports/fitness?days=${days}` : null);
  if (!on || !data) return null;
  return <SportFitnessBody data={data} chart={chart} />;
}

export function SportFitnessBody({ data, chart }: { data: SportFitnessData; chart: Omit<Parameters<typeof LineChart>[0], "series" | "yFormat"> }) {
  const sports = ORDER.filter((s) => data.sports[s]?.length);
  const rows = [...sports.map((s) => ({ key: s as Discipline | "total", name: s === "run" ? t("tri.activities.fit.onlyRun") : sportName(s), points: data.sports[s]! })), { key: "total" as const, name: t("tri.activities.fit.total"), points: data.total }];
  const running = data.running.at(-1), first = data.total[0];
  if (!running || !first) return null;
  const series: LineSeries[] = rows.map((r) => ({ key: r.key, label: r.name, color: r.key === "total" ? "var(--muted-foreground)" : sportColor(r.key), points: r.points.map((p) => ({ x: ms(p.date), y: p.ctl })) }));
  // Gym, walks and the rest: what the total has over the sports, so the column adds up. Its form alone would say nothing.
  const over = (p: PmcPoint, i: number, k: "ctl" | "atl") => p[k] - sports.reduce((a, s) => a + (data.sports[s]!.at(i)?.[k] ?? 0), 0);
  const other = { ctl: over(data.total.at(-1)!, -1, "ctl"), atl: over(data.total.at(-1)!, -1, "atl"), from: over(first, 0, "ctl") };
  return (
    <ChartCard title={t("tri.activities.fit.title")} info={t("tri.activities.fit.info")} sub={t("tri.activities.fit.sub")}>
      <LineChart height={200} {...chart} yFormat={(v) => `${Math.round(v)}`} legend series={series} />
      <table className="mt-3 w-full text-sm tabular-nums">
        <caption className="sr-only">{t("tri.activities.fit.title")}</caption>
        <thead>
          <tr className="border-b border-border text-xs text-muted-foreground [&>th]:py-1.5 [&>th]:pl-2 [&>th]:text-right [&>th]:font-medium">
            <th scope="col" className="!pl-0 !text-left">{t("tri.activities.fit.sport")}</th>
            <th scope="col">{t("load.fitness")}</th>
            <th scope="col">{t("tri.activities.fit.since", { date: fmtDay(first.date, { day: "numeric", month: "short" }) })}</th>
            <th scope="col">{t("load.fatigue")}</th>
            <th scope="col">{t("load.form")}</th>
          </tr>
        </thead>
        <tbody>
          {[...rows.slice(0, -1), null, rows.at(-1)!].map((r) => {
            if (!r) return other.ctl < 0.5 && other.atl < 0.5 ? null : (
              <tr key="other" className="border-b border-border/50 [&>td]:py-2 [&>td]:pl-2 [&>td]:text-right">
                <th scope="row" className="py-2 text-left font-medium"><span className="flex items-center gap-2"><SportIcon sport="gym" className="size-4" />{t("tri.activities.fit.other")}</span></th>
                <td className="font-semibold">{Math.round(other.ctl)}</td><td className="text-muted-foreground">{signed(other.ctl - other.from)}</td><td>{Math.round(other.atl)}</td><td>–</td>
              </tr>
            );
            const now = r.points.at(-1)!;
            return (
              <tr key={r.key} className="border-b border-border/50 last:border-0 [&>td]:py-2 [&>td]:pl-2 [&>td]:text-right">
                <th scope="row" className="py-2 text-left font-medium"><span className="flex items-center gap-2">{r.key !== "total" && <SportIcon sport={r.key} className="size-4" />}{r.name}</span></th>
                <td className="font-semibold">{Math.round(now.ctl)}</td>
                <td className="text-muted-foreground">{signed(now.ctl - r.points[0]!.ctl)}</td>
                <td>{Math.round(now.atl)}</td>
                <td className="whitespace-nowrap">{signed(now.formPct)} %</td>
              </tr>
            );
          })}
        </tbody>
      </table>
      <p className="mt-3 text-sm">{t("tri.activities.fit.running", { n: Math.round(running.ctl) })}</p>
    </ChartCard>
  );
}
