/**
 * Statistik's Utveckling tab (docs/decisions/fartlek-period-stats.md): "Blir jag bättre?". Curves over
 * months with their own range (6 months, a year, or everything from the first activity), not tied to the
 * Period tab's picker. Every curve has its value now on top and the change since the window's start,
 * coloured by which way is better for that measure; the blocks lie behind it as faint bands (the ongoing
 * one in the signature colour, a tap opens it on the Period tab) and races as dashed markers.
 */
import { useEffect, useState, type ReactNode } from "react";
import { Link, useLocation } from "react-router-dom";
import { useApi } from "../http";
import { useFmt, useSettings } from "../prefs";
import { TrendsSkeleton } from "../skeletons";
import { Badge, BarChart, Card, CardTitle, ChartCard, ErrorText, InfoTip, LineChart, SegmentedControl, Sparkline, cn, useAutoTour, type ChartHeadline } from "../ui";
import { trendsTour } from "../guide";
import { SameSessionTrends } from "../samesession";
import { DurabilityCard } from "../durabilitycard";
import { BestPaceCard, CsBody, Vo2maxBody } from "../perf";
import { blockName, fmtDay, painArea } from "../bits";
import { locale, t, tm } from "../i18n";
import type { TrendsData } from "../types";
import { blockEnd } from "@/shared/blocks";
import { toDate, type ISODate } from "@/shared/dates";
import { FORM, formState } from "@/shared/load";
import { READINESS } from "@/shared/recovery";
import { EASY_GRADE } from "@/shared/zones";

export type ProgressRange = "3m" | "6m" | "1y" | "all";

const ms = (d: string) => toDate(d).getTime();
const dayLabel = (x: number) => new Date(x).toLocaleDateString(locale, { day: "numeric", month: "short", year: "2-digit", timeZone: "UTC" });
const dayMonth = (d: ISODate) => fmtDay(d, { day: "numeric", month: "short" });
const monthLabel = (m: ISODate, long = false) => toDate(m).toLocaleDateString(locale, { month: long ? "long" : "short", ...(long ? {} : { year: "2-digit" }), timeZone: "UTC" });
/** Scale a series so its mean is 100, which makes two different units comparable. */
const indexed = (pts: { x: number; y: number }[]) => {
  const mean = pts.length ? pts.reduce((a, p) => a + p.y, 0) / pts.length : 0;
  return pts.map((p) => ({ x: p.x, y: mean ? (p.y / mean) * 100 : null }));
};
const pct = (v: number) => `${Math.round(v * 100)}%`;
const signedInt = (v: number) => Math.round(v).toLocaleString(locale, { signDisplay: "exceptZero" });
const FORM_BADGE = { fresh: "neutral", balanced: "neutral", building: "neutral", heavy: "danger" } as const;

/** Which way a measure gets better: up, down (pace, resting HR, drift) or neither (threshold HR). */
type Better = "up" | "down" | null;
type Pt = { date: ISODate; value: number | null | undefined };

/** First and last value of a series, for "now" and "since the start". */
function ends(points: Pt[]) {
  const v = points.filter((p): p is { date: ISODate; value: number } => p.value != null);
  return v.length ? { first: v[0]!, last: v.at(-1)! } : null;
}

/**
 * The change since the window's start as a line under the headline: green when better, the warning colour
 * when worse, muted when the measure has no better direction or did not move.
 */
export function Change({ from, to, better, fmt, since }: { from: number; to: number; better: Better; fmt: (d: number) => string; since: ISODate }) {
  const d = to - from;
  const shown = fmt(Math.abs(d));
  const zero = shown === fmt(0);
  const good = better === "up" ? d > 0 : better === "down" ? d < 0 : null;
  const tone = zero || good == null ? "text-muted-foreground" : good ? "text-success" : "text-warning";
  return (
    <span className={cn("block text-sm font-medium tabular-nums", tone)}>
      {t("progress.since", { change: zero ? "±0" : `${d > 0 ? "+" : "−"}${shown}`, date: dayMonth(since) })}
    </span>
  );
}

/**
 * A headline for a series: its latest value and the change since its first value in the window. With
 * `smooth`, the change compares the mean of the first and the last `smooth` values, so one noisy morning
 * (resting HR, HRV) does not decide it.
 */
function seriesHead(points: Pt[], better: Better, show: (v: number) => string, delta: (d: number) => string, unit?: string, smooth = 1): ChartHeadline | undefined {
  const v = points.filter((p): p is { date: ISODate; value: number } => p.value != null);
  if (!v.length) return undefined;
  const last = v.at(-1)!, n = Math.max(1, Math.min(smooth, Math.floor(v.length / 2)));
  const mean = (xs: { value: number }[]) => xs.reduce((a, x) => a + x.value, 0) / xs.length;
  return {
    label: t("progress.latest", { date: dayMonth(last.date) }),
    value: show(last.value),
    unit,
    context: v.length > 1 ? <Change from={mean(v.slice(0, n))} to={mean(v.slice(-n))} better={better} fmt={delta} since={v[0]!.date} /> : undefined,
  };
}

export function ProgressView({ range, onRange, onBlock, today }: { range: ProgressRange; onRange: (r: ProgressRange) => void; onBlock?: (id: number) => void; today: ISODate }) {
  const { data, error } = useApi<TrendsData>(`/trends?range=${range}`);
  useAutoTour(data ? trendsTour() : null, { after: "onboarding" });
  // A link to a card (#same from an activity) scrolls there once the cards exist.
  const { hash } = useLocation();
  useEffect(() => {
    if (data && hash) document.getElementById(hash.slice(1))?.scrollIntoView({ block: "start" });
  }, [data, hash]);
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <SegmentedControl aria-label={t("progress.range")} value={range} onChange={onRange}
          options={[{ value: "3m", label: t("progress.3m") }, { value: "6m", label: t("progress.6m") }, { value: "1y", label: t("progress.1y") }, { value: "all", label: t("progress.all") }]} />
        {data && <span className="text-xs text-muted-foreground">{t("progress.window", { date: fmtDay(data.from, { day: "numeric", month: "short", ...(data.from.slice(0, 4) !== data.today.slice(0, 4) ? { year: "numeric" } : {}) }) })}</span>}
      </div>
      {error ? <ErrorText>{error}</ErrorText> : !data ? <TrendsSkeleton /> : <ProgressCards data={data} onBlock={onBlock} today={today} />}
    </div>
  );
}

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="space-y-3" aria-label={title}>
      <h2 className="pt-2 text-[11px] font-medium uppercase tracking-[0.08em] text-muted-foreground">{title}</h2>
      {children}
    </section>
  );
}

export function ProgressCards({ data, onBlock, today = data.today }: { data: TrendsData; onBlock?: (id: number) => void; today?: ISODate }) {
  const fmt = useFmt();
  const { settings } = useSettings();
  const [easyTab, setEasyTab] = useState<"pace" | "score">("pace");
  const bare = (s: number) => fmt.pace(s).split("/")[0]!;
  const perKm = (s: number) => `/${fmt.pace(s).split("/")[1]}`;
  const secs = (d: number) => t("progress.s", { n: Math.round(d) });
  const whole = (d: number) => `${Math.round(d)}`;

  // Behind every curve: the blocks as faint bands (alternating, the ongoing one in the signature colour)
  // and the races as dashed markers.
  const xBands = data.blocks.map((b, i) => {
    const ongoing = b.startWeek <= today && blockEnd(b) >= today;
    return {
      from: ms(b.startWeek), to: ms(blockEnd(b)), label: blockName(b),
      color: ongoing ? "var(--signature)" : undefined, opacity: ongoing ? 0.12 : i % 2 ? 0.07 : 0.035,
      onClick: onBlock && b.startWeek <= today ? () => onBlock(b.id) : undefined,
    };
  });
  const raceLines = data.races.map((r) => ({ x: ms(r.date), label: r.name }));

  // ---- Load.
  const series = data.load.series;
  const projFrom = series.find((p) => p.projected) ? ms(series.find((p) => p.projected)!.date) : undefined;
  const planEnd = data.load.planEnd ? series.find((p) => p.date === data.load.planEnd) : null;
  const raceDay = data.load.race ? series.find((p) => p.date === data.load.race!.date) : null;
  const showRace = !!(raceDay && data.load.race && raceDay.projected && raceDay.date !== planEnd?.date);
  const endPoint = showRace ? raceDay : planEnd;
  const done = series.filter((p) => !p.projected);
  const now = done.at(-1);
  const fit = ends(done.map((p) => ({ date: p.date, value: p.ctl })));

  // ---- Threshold: the estimate now against the one at the window's start.
  const thr = data.threshold;
  const thrPoints = thr.points.filter((p) => p.date >= data.from);
  const thrNow = thr.current?.paceSecPerKm ?? null;
  const thrStart = [...thr.estimates].filter((e) => e.effectiveDate <= data.from).sort((x, y) => x.effectiveDate.localeCompare(y.effectiveDate)).at(-1)
    ?? [...thr.estimates].sort((x, y) => x.effectiveDate.localeCompare(y.effectiveDate))[0];
  const thrLast = thrPoints.at(-1);

  // ---- HRV and resting HR.
  const wellness = data.wellness;
  const hrvPts = wellness.map((w) => ({ date: w.date, value: w.hrvWeeklyAvg }));
  const rhrPts = wellness.map((w) => ({ date: w.date, value: w.restingHr }));

  // ---- Km per month.
  // Whole months only: not the running one, nor a first month the window starts inside.
  const full = data.monthly.filter((m) => !m.partial && m.month >= data.from);
  const monthMean = full.length ? full.reduce((s, m) => s + m.km, 0) / full.length : null;
  const thisMonth = data.monthly.find((m) => m.partial);

  const cs = data.cs.latest;
  const easyGood = data.easy.filter((r) => r.score != null && r.score >= 0.9 && r.pace);
  const band = data.easy.filter((r) => r.bandPace);
  const easyPts = (settings.easyLow && settings.easyHigh ? band.map((r) => ({ date: r.date, value: r.bandPace })) : easyGood.map((r) => ({ date: r.date, value: r.pace })));
  const scorePts = data.easy.filter((r) => r.score != null).map((r) => ({ date: r.date, value: r.score }));
  // Every curve shares the window's time axis, so the blocks line up from card to card and a shorter range
  // really zooms in; a measure that only started later shows as a line starting partway along.
  const xDomain: [number, number] = [ms(data.from), ms(today)];
  const chart = { xFormat: dayLabel, xBands, xLines: raceLines, xDomain };

  return (
    <div className="space-y-4">
      {xBands.some((b) => b.onClick) && <p className="text-xs text-muted-foreground">{t("progress.blockHint")}</p>}

      <Section title={t("progress.sec.volume")}>
        <ChartCard data-tour="trends-months" title={t("progress.months.title")} info={t("chartInfo.kmMonths")}
          sub={thisMonth ? t("progress.months.partial", { month: monthLabel(thisMonth.month, true), km: fmt.dist(thisMonth.km) }) : undefined}
          headline={monthMean != null ? { label: t("progress.months.mean"), value: fmt.num(monthMean), unit: fmt.unit } : undefined}>
          <BarChart height={170} yFormat={(v) => `${Math.round(v)}`} color="var(--chart-1)"
            bars={data.monthly.map((m) => ({
              key: m.month, label: monthLabel(m.month), value: fmt.distNum(m.km), current: m.partial,
              tip: <><div className="font-medium">{monthLabel(m.month, true)} {m.month.slice(0, 4)}</div><div>{fmt.dist(m.km)}{m.partial ? ` · ${t("progress.months.soFar")}` : ""}</div></>,
            }))} />
        </ChartCard>
      </Section>

      <Section title={t("progress.sec.load")}>
        <ChartCard data-tour="trends-load" title={t("trends.loadTitle")} sub={t("trends.loadSub")}
          info={t("chartInfo.load", { building: FORM.building, heavy: FORM.heavy, fresh: FORM.fresh })}
          headline={now ? {
            label: t("trends.formToday"),
            value: <>{signedInt(now.formPct)}<span className="ml-1 text-2xl">%</span></>,
            tone: formState(now.tsb, now.ctl) === "heavy" ? "danger" : undefined,
            badge: { label: t(`load.state.${formState(now.tsb, now.ctl)}`), tone: FORM_BADGE[formState(now.tsb, now.ctl)] },
            context: t("trends.fitFat", { ctl: Math.round(now.ctl), atl: Math.round(now.atl) }),
          } : undefined}
          stats={now ? [
            { label: t("load.fitness"), value: Math.round(now.ctl), sub: fit && fit.first.date !== fit.last.date ? <Change from={fit.first.value} to={fit.last.value} better="up" fmt={whole} since={fit.first.date} /> : undefined },
            ...(endPoint ? [{ label: showRace ? data.load.race!.name : t("trends.planEnd"), value: `${Math.round(endPoint.ctl)} · ${signedInt(endPoint.formPct)} %`, sub: t("trends.fitForm") }] : []),
          ] : undefined}>
          <LineChart height={220} {...chart} xDomain={[ms(data.from), Math.max(ms(today), ms(series.at(-1)?.date ?? today))]} yFormat={(v) => `${Math.round(v)}`}
            bands={[{ from: FORM.heavy, to: FORM.building, color: "var(--success)", label: t("trends.buildZone", { heavy: FORM.heavy, building: FORM.building }) }]}
            xLines={[...(projFrom ? [{ x: ms(data.today), label: t("trends.today"), color: "var(--signature)" }] : []), ...raceLines]}
            series={[
              { key: "ctl", label: t("load.fitness"), color: "var(--chart-1)", area: true, points: series.map((p) => ({ x: ms(p.date), y: p.ctl })), dashedFrom: projFrom },
              { key: "atl", label: t("load.fatigue"), color: "var(--chart-2)", points: series.map((p) => ({ x: ms(p.date), y: p.atl })), dashedFrom: projFrom },
              { key: "form", label: t("trends.formPct"), color: "var(--chart-3)", points: series.map((p) => ({ x: ms(p.date), y: p.formPct })), dashedFrom: projFrom },
            ]} />
        </ChartCard>
        <ChartCard title={t("srpe.title")} info={t("chartInfo.srpe")}>
          <LineChart height={190} {...chart} yFormat={(v) => `${Math.round(v)}`} emptyText={t("srpe.empty")}
            series={[
              { key: "srpe", label: t("srpe.felt"), color: "var(--chart-1)", dots: true, points: indexed(data.log.srpe.map((r) => ({ x: ms(r.date), y: r.srpe }))) },
              { key: "load", label: t("srpe.measured"), color: "var(--chart-2)", dots: true, points: indexed(data.log.srpe.map((r) => ({ x: ms(r.date), y: r.load }))) },
              { key: "trimp", label: t("srpe.trimp"), color: "var(--chart-3)", dots: true, points: indexed(data.log.srpe.flatMap((r) => (r.trimp == null ? [] : [{ x: ms(r.date), y: r.trimp }]))) },
            ]} />
        </ChartCard>
      </Section>

      <Section title={t("progress.sec.performance")}>
        <div className="grid gap-4 lg:grid-cols-2">
          <ChartCard data-tour="trends-threshold" title={t("threshold.pace")} info={t("chartInfo.thresholdPace")} sub={t("threshold.sub")}
            headline={thrNow ? {
              label: t("threshold.estimated"),
              value: bare(thrNow),
              unit: perKm(thrNow),
              context: thrStart?.paceSecPerKm && thrStart.id !== thr.current?.id
                ? <Change from={thrStart.paceSecPerKm} to={thrNow} better="down" fmt={secs} since={thrStart.effectiveDate < data.from ? data.from : thrStart.effectiveDate} />
                : thr.current ? t("threshold.since", { date: dayMonth(thr.current.effectiveDate) }) : undefined,
            } : undefined}
            stats={[
              ...(thrLast ? [{ label: t("threshold.lastSession"), value: bare(thrLast.pace), sub: <Link className="hover:underline" to={`/activities/${encodeURIComponent(thrLast.activityId)}`}>{dayMonth(thrLast.date)}{thrLast.hr && ` · ${thrLast.hr} bpm`}</Link> }] : []),
              ...(thr.current?.hr ? [{ label: t("threshold.hrStat"), value: `${thr.current.hr} bpm` }] : []),
              { label: t("threshold.basis"), value: t("threshold.sessions", { n: thrPoints.length }) },
            ]}>
            <LineChart height={190} invert yTime {...chart} yFormat={(v) => bare(v)} emptyText={t("threshold.paceEmpty")}
              refLines={thrNow ? [{ y: thrNow, label: t("threshold.estimate", { pace: fmt.pace(thrNow) }) }] : []}
              series={[{ key: "pace", label: t("threshold.intervalPace"), color: "var(--chart-1)", dots: true, points: thrPoints.map((p) => ({ x: ms(p.date), y: p.pace })) }]} />
          </ChartCard>
          <ChartCard title={t("threshold.hrTitle")} info={t("chartInfo.thresholdHr")}
            headline={seriesHead(thrPoints.map((p) => ({ date: p.date, value: p.hr })), null, whole, whole, "bpm")}>
            <LineChart height={190} {...chart} yFormat={(v) => `${Math.round(v)}`} emptyText={t("threshold.hrEmpty")}
              series={[{ key: "hr", label: t("threshold.intervalHr"), color: "var(--chart-2)", dots: true, points: thrPoints.map((p) => ({ x: ms(p.date), y: p.hr })) }]} />
          </ChartCard>
        </div>
        <div className="grid gap-4 lg:grid-cols-2">
          <Card data-tour="trends-cs">
            <CardTitle><Titled title={t("cs.title")} info={t("chartInfo.cs")} /></CardTitle>
            {cs
              ? <CsBody cs={cs} olderTest={data.cs.olderTest} thresholdPace={data.threshold.current?.paceSecPerKm} />
              : <p className="py-6 text-center text-sm text-muted-foreground">{t("cs.emptyAuto")}</p>}
          </Card>
          <Card data-tour="trends-vo2">
            <CardTitle><Titled title={t("vo2.title")} info={t("chartInfo.vo2")} /></CardTitle>
            <Vo2maxBody data={data.vo2max} />
          </Card>
        </div>
        <Card data-tour="trends-best">
          <CardTitle><Titled title={t("best.title")} info={t("chartInfo.best")} /></CardTitle>
          <BestPaceCard best={data.best} />
        </Card>
        <SameSessionTrends />
      </Section>

      <Section title={t("progress.sec.recovery")}>
        <div className="grid gap-4 lg:grid-cols-2">
          <ChartCard data-tour="trends-hrv" title={t("hrv.title")} info={t("chartInfo.hrv", { nights: READINESS.hrv.nights })}
            headline={seriesHead(hrvPts, "up", whole, whole, "ms", 7)}>
            <LineChart height={170} {...chart} yFormat={(v) => `${Math.round(v)}`} emptyText={t("hrv.empty")}
              refLines={wellness.findLast((w) => w.hrvBaselineLow != null) ? [{ y: wellness.findLast((w) => w.hrvBaselineLow != null)!.hrvBaselineLow!, label: t("hrv.baselineLow") }] : []}
              series={[{ key: "hrv", label: "HRV (ms)", color: "var(--chart-1)", points: wellness.map((w) => ({ x: ms(w.date), y: w.hrvWeeklyAvg })) }]} />
          </ChartCard>
          <ChartCard title={t("rhr.title")} info={t("chartInfo.rhr", { per: READINESS.rhr.perBeat.toLocaleString(locale) })}
            headline={seriesHead(rhrPts, "down", whole, whole, "bpm", 7)}>
            <LineChart height={170} {...chart} yFormat={(v) => `${Math.round(v)}`} emptyText={t("rhr.empty")}
              series={[{ key: "rhr", label: t("signal.rhr"), color: "var(--chart-2)", points: wellness.map((w) => ({ x: ms(w.date), y: w.restingHr })) }]} />
          </ChartCard>
        </div>
        <Card>
          <CardTitle>{t("pain.last5")}</CardTitle>
          {data.pain.trends.length ? (
            <ul className="space-y-2">
              {data.pain.trends.map((p) => (
                <li key={p.area} className="flex items-center justify-between gap-3 text-sm">
                  <span className="w-24">{painArea(p.area)}</span>
                  <Sparkline values={p.levels} width={96} />
                  <span className="text-xs tabular-nums text-muted-foreground">{p.levels.join(" · ")}</span>
                  <span className={`w-16 text-right text-xs ${p.trend === "rising" ? "text-warning" : "text-muted-foreground"}`}>{t(`trend.${p.trend}`)}</span>
                </li>
              ))}
            </ul>
          ) : <p className="text-sm text-muted-foreground">{t("pain.noneRecent")}</p>}
        </Card>
      </Section>

      <Section title={t("progress.sec.economy")}>
        <div className="grid gap-4 lg:grid-cols-2">
          <ChartCard title={t("easy.title")}
            info={easyTab === "score"
              ? t("chartInfo.easyScore", { good: EASY_GRADE.good * 100, ok: EASY_GRADE.ok * 100, range: settings.easyHigh ? `≤ ${settings.easyHigh} bpm` : t("easy.zones12") })
              : t(settings.easyLow && settings.easyHigh ? "chartInfo.easyPaceBand" : "chartInfo.easyPace", { low: settings.easyLow ?? "", high: settings.easyHigh ?? "" })}
            action={<SegmentedControl aria-label={t("easy.title")} value={easyTab} onChange={setEasyTab} options={[{ value: "pace", label: t("stat.pace") }, { value: "score", label: t("easy.score") }]} />}
            headline={easyTab === "score" ? seriesHead(scorePts, "up", pct, (d) => t("stats.pp", { n: Math.round(d * 100) }))
              : seriesHead(easyPts, "down", bare, secs, easyPts.length ? perKm(easyPts.at(-1)!.value ?? 0) : undefined)}>
            {easyTab === "score" ? (
              <LineChart height={190} {...chart} yFormat={pct} yPad={0.02}
                refLines={[{ y: EASY_GRADE.good, label: pct(EASY_GRADE.good) }]}
                series={[{ key: "score", label: t("easy.score"), color: "var(--chart-1)", dots: true, points: data.easy.filter((r) => r.score != null).map((r) => ({ x: ms(r.date), y: r.score })) }]} />
            ) : settings.easyLow && settings.easyHigh ? (
              <LineChart height={190} invert yTime {...chart} yFormat={(v) => bare(v)} emptyText={t("easy.bandEmpty")}
                series={[{ key: "band", label: t("easy.paceInBandShort"), color: "var(--chart-3)", dots: true, points: band.map((r) => ({ x: ms(r.date), y: r.bandPace })) }]} />
            ) : (
              <LineChart height={190} invert yTime {...chart} yFormat={(v) => bare(v)} emptyText={t("easy.paceEmpty")}
                series={[{ key: "pace", label: t("easy.pace"), color: "var(--chart-3)", dots: true, points: easyGood.map((r) => ({ x: ms(r.date), y: r.pace })) }]} />
            )}
            {easyTab === "pace" && !settings.easyHigh && <p className="mt-2 text-xs text-muted-foreground">{t("easy.setBand")} <Link className="underline" to="/settings">{t("nav.settings")}</Link>.</p>}
          </ChartCard>
          <DurabilityCard rows={data.log.durability} info={t("chartInfo.durability")} />
        </div>
        <ChartCard title={t("fuel.title")} info={t("chartInfo.fuel")}
          headline={seriesHead(data.log.fuel.map((f) => ({ date: f.date, value: f.gPerH })), "up", whole, whole, "g/h")}>
          <LineChart height={190} {...chart} yFormat={(v) => `${Math.round(v)}`} emptyText={t("fuel.empty")}
            series={[{ key: "gph", label: t("fuel.carbsGh"), color: "var(--chart-1)", dots: true, points: data.log.fuel.map((f) => ({ x: ms(f.date), y: f.gPerH })) }]} />
          <p className="mt-2 text-sm">
            <b>{t("fuel.next", { g: data.log.fuelAdvice.gPerH })}</b> <span className="text-muted-foreground">{tm(data.log.fuelAdvice.reason)}</span>
          </p>
          {data.log.fuel.length > 0 && (
            <ul className="mt-2 space-y-1 text-xs">
              {data.log.fuel.slice(-5).reverse().map((f) => (
                <li key={f.id} className="flex items-center justify-between gap-2">
                  <Link to={`/activities/${encodeURIComponent(f.id)}`} className="truncate hover:underline">{fmtDay(f.date, { day: "numeric", month: "short" })} · {f.name}</Link>
                  <span className="flex shrink-0 items-center gap-2 text-muted-foreground">
                    {f.gPerH} g/h
                    {f.gi != null && <Badge tone={f.gi >= 6 ? "danger" : f.gi > 3 ? "warning" : "success"}>{t("fuel.stomach", { gi: f.gi })}</Badge>}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </ChartCard>
      </Section>
    </div>
  );
}

/** A chart title with an ⓘ saying how to read the chart (docs/decisions/metric-info-tips.md). */
function Titled({ title, info }: { title: string; info: string }) {
  return <span className="flex items-center gap-1">{title}<InfoTip label={title}>{info}</InfoTip></span>;
}
