import { useLightMode, LightModeNote, WatchOnly } from "../lightmode";
/**
 * Statistik's Utveckling tab (docs/decisions/fartlek-period-stats.md): "Blir jag bättre?". Curves over
 * months with their own range (6 months, a year, or everything from the first activity), not tied to the
 * Period tab's picker. Every curve has its value now on top and the change since the window's start,
 * coloured by which way is better for that measure; the blocks lie behind it as faint bands (the ongoing
 * one in the signature colour, a tap opens it on the Period tab) and races as dashed markers.
 */
import { useEffect, useState, type ReactNode } from "react";
import { QualityCard } from "../qualitycard";
import { Link, useLocation } from "react-router-dom";
import { useApi } from "../http";
import { useFmt, useSettings } from "../prefs";
import { TrendsSkeleton } from "../skeletons";
import { Badge, BarChart, Card, CardTitle, ChartCard, ErrorText, LiftCard, LineChart, SegmentedControl, Sparkline, cn, useAutoTour, type ChartHeadline } from "../ui";
import { trendsTour } from "../guide";
import { SameSessionTrends, outlineLabel, sameSessionProgress, useSameSessions } from "../samesession";
import { fmtKg } from "../gymlog";
import { DistributionCard, MonotonyCard, RampCard } from "../rhythmcards";
import { DurabilityCard } from "../durabilitycard";
import { HeatCard } from "../heatcard";
import { SpeedCard, Vo2maxBody } from "../perf";
import { HrCurveBody } from "../hrcurve";
import { PowerTrendBody, usePowerTrend } from "../powercard";
import { SportFitnessCard } from "../sportfitness";
import { BikeCurveCard } from "../bikecurve";
import { blockName, fmtDay, painArea } from "../bits";
import { locale, t, tm } from "../i18n";
import type { TrendsData } from "../types";
import { blockEnd } from "@/shared/blocks";
import { bidSince } from "@/shared/bid";
import { fmtClock } from "@/shared/format";
import { toDate, type ISODate } from "@/shared/dates";
import { FORM, formState } from "@/shared/load";
import { READINESS } from "@/shared/recovery";
import { EASY_MIN } from "@/shared/zones";

export type ProgressRange = "3m" | "6m" | "1y" | "all";

const ms = (d: string) => toDate(d).getTime();
const dayLabel = (x: number) => new Date(x).toLocaleDateString(locale, { day: "numeric", month: "short", year: "2-digit", timeZone: "UTC" });
const dayMonth = (d: ISODate) => fmtDay(d, { day: "numeric", month: "short" });
const monthLabel = (m: ISODate, long = false) => toDate(m).toLocaleDateString(locale, { month: long ? "long" : "short", ...(long ? {} : { year: "2-digit" }), timeZone: "UTC" });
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

/** The change between the mean of the first and the last `n` values, so one noisy morning does not decide it. */
function smoothedChange(points: Pt[], n: number) {
  const v = points.filter((p): p is { date: ISODate; value: number } => p.value != null);
  if (v.length < 2) return null;
  const k = Math.max(1, Math.min(n, Math.floor(v.length / 2)));
  const mean = (xs: { value: number }[]) => xs.reduce((a, x) => a + x.value, 0) / xs.length;
  return { d: mean(v.slice(-k)) - mean(v.slice(0, k)), since: v[0]!.date };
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

type Question = "load" | "speed" | "body" | "long";

/** A section of Utveckling, titled by the question it answers; the overview tiles jump to it by id. */
function Section({ q, children }: { q: Question; children: ReactNode }) {
  return (
    <section id={`q-${q}`} className="scroll-mt-4 space-y-3" aria-labelledby={`q-${q}-title`}>
      <div className="pt-3">
        <h2 id={`q-${q}-title`} className="font-display text-xl font-medium">{t(`progress.q.${q}`)}</h2>
        <p className="text-xs text-muted-foreground">{t(`progress.q.${q}Sub`)}</p>
      </div>
      {children}
    </section>
  );
}

/** A small line of a series' shape for an overview tile, scaled to its own range (lower values up with `invert`). */
function Trend({ values, invert = false, color }: { values: number[]; invert?: boolean; color: string }) {
  if (values.length < 2) return <div className="h-7" />;
  const lo = Math.min(...values), hi = Math.max(...values), span = hi - lo || 1;
  const pts = values.map((v, i) => `${((i / (values.length - 1)) * 100).toFixed(1)},${(invert ? ((v - lo) / span) * 26 + 2 : 28 - ((v - lo) / span) * 26).toFixed(1)}`).join(" ");
  return (
    <svg viewBox="0 0 100 30" preserveAspectRatio="none" aria-hidden className="h-7 w-full overflow-visible">
      <polyline points={pts} fill="none" stroke={color} strokeWidth={2} strokeLinejoin="round" vectorEffect="non-scaling-stroke" />
    </svg>
  );
}

type Tile = { q: Question; verdict: string; tone: "good" | "warn" | null; value: string; trend: number[]; invert?: boolean; color: string };

/** The four questions answered in one word each, a number and the shape of the curve behind it; a tap jumps to the section. */
function Overview({ tiles }: { tiles: Tile[] }) {
  return (
    <section aria-labelledby="ov-title" className="space-y-2">
      <div className="flex items-baseline justify-between gap-2">
        <h2 id="ov-title" className="text-sm font-medium">{t("progress.ov.title")}</h2>
        <span className="text-xs text-muted-foreground">{t("progress.ov.hint")}</span>
      </div>
      <div className="grid grid-cols-2 gap-2 lg:grid-cols-4">
        {tiles.map((x) => (
          <button key={x.q} type="button" onClick={() => document.getElementById(`q-${x.q}`)?.scrollIntoView({ behavior: "smooth", block: "start" })}
            className="flex flex-col gap-1 rounded-lg border border-border bg-card p-3 text-left transition-colors hover:bg-muted">
            <span className="text-xs text-muted-foreground">{t(`progress.q.${x.q}`)}</span>
            <span className={cn("text-lg font-semibold leading-tight", x.tone === "good" ? "text-success" : x.tone === "warn" ? "text-warning" : undefined)}>{x.verdict}</span>
            <span className="text-xs tabular-nums text-muted-foreground">{x.value}</span>
            <Trend values={x.trend} invert={x.invert} color={x.color} />
          </button>
        ))}
      </div>
    </section>
  );
}

/** Fewer than this many runs in the range and the card waits in "Kommer när det finns data" (the cards' own minimum). */
const MIN_ROWS = 2;
const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

export function ProgressCards({ data, onBlock, today = data.today }: { data: TrendsData; onBlock?: (id: number) => void; today?: ISODate }) {
  const fmt = useFmt(), more = useSettings().settings.sports.length > 0, fitName = t(more ? "tri.home.runFitness" : "load.fitness");
  const [easyTab, setEasyTab] = useState<"pace" | "score">("pace");
  const [bidKey, setBidKey] = useState<string | null>(null);
  const sameData = useSameSessions();
  const light = useLightMode();
  const same = sameSessionProgress(sameData);
  const bare = (s: number) => fmt.pace(s).split("/")[0]!;
  const perKm = (s: number) => `/${fmt.pace(s).split("/")[1]}`;
  const secs = (d: number) => t("progress.s", { n: Math.round(d) });
  const whole = (d: number) => `${Math.round(d)}`;
  const signed = (d: number, unit = "") => `${Math.round(d) === 0 ? "±0" : `${d > 0 ? "+" : "−"}${Math.abs(Math.round(d))}`}${unit}`;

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

  // ---- Threshold: the estimate now against the one at the window's start, pace and HR on one time axis.
  const thr = data.threshold;
  const thrPoints = thr.points.filter((p) => p.date >= data.from);
  const thrNow = thr.current?.paceSecPerKm ?? null;
  const thrStart = [...thr.estimates].filter((e) => e.effectiveDate <= data.from).sort((x, y) => x.effectiveDate.localeCompare(y.effectiveDate)).at(-1)
    ?? [...thr.estimates].sort((x, y) => x.effectiveDate.localeCompare(y.effectiveDate))[0];
  const thrLast = thrPoints.at(-1);
  const thrChanged = !!(thrStart?.paceSecPerKm && thrNow && thrStart.id !== thr.current?.id);
  const thrDelta = thrChanged ? thrNow! - thrStart!.paceSecPerKm! : 0;
  const thrHr = thr.current?.hr ?? thrLast?.hr ?? null;
  const hrEnds = ends(thrPoints.map((p) => ({ date: p.date, value: p.hr })));

  // ---- HRV and resting HR.
  const wellness = data.wellness;
  const hrvPts = wellness.map((w) => ({ date: w.date, value: w.hrvWeeklyAvg }));
  const rhrPts = wellness.map((w) => ({ date: w.date, value: w.restingHr }));
  const rhrMoved = smoothedChange(rhrPts, 7);
  const painRising = data.pain.trends.some((p) => p.trend === "rising");

  // ---- Km per month.
  // Whole months only: not the running one, nor a first month the window starts inside.
  const full = data.monthly.filter((m) => !m.partial && m.month >= data.from);
  const monthMean = full.length ? full.reduce((s, m) => s + m.km, 0) / full.length : null;
  const thisMonth = data.monthly.find((m) => m.partial);

  const easyGood = data.easy.filter((r) => r.score != null && r.score >= EASY_MIN && r.pace);
  const easyPts = easyGood.map((r) => ({ date: r.date, value: r.pace }));
  const easyEnds = ends(easyPts);
  const cadPts = easyGood.filter((r) => r.cadence != null).map((r) => ({ date: r.date, value: r.cadence }));
  const scorePts = data.easy.filter((r) => r.score != null).map((r) => ({ date: r.date, value: r.score }));
  // Every curve shares the window's time axis, so the blocks line up from card to card and a shorter range
  // really zooms in; a measure that only started later shows as a line starting partway along.
  const xDomain: [number, number] = [ms(data.from), ms(today)];
  const chart = { xFormat: dayLabel, xBands, xLines: raceLines, xDomain };
  const power = usePowerTrend();

  // ---- The race bid: the change follows Utveckling's range, as far back as the bid's history goes.
  const bidWant = bidKey ?? data.bid?.raceKey ?? "marathon";
  const bid = data.bid?.items.find((i) => i.key === bidWant) ?? data.bid?.items[0] ?? null;
  const bidLabel = (k: string) => (k === "race" ? t("bid.d.race") : k === "half" ? t("bid.d.half") : k === "marathon" ? t("bid.d.marathon") : k === "10k" ? "10 km" : "5 km");
  const bidChange = bid ? bidSince(bid.history, data.from) : null;
  const bidPoints = bid ? bid.history.flatMap((h) => (h.seconds != null && h.date >= data.from ? [{ x: ms(h.date), y: h.seconds }] : [])) : [];
  const bidSpan = (s: number) => (Math.round(s) < 60 ? secs(s) : `${fmtClock(Math.round(s))} min`);

  // ---- The overview: one answer per question, from the same numbers as the cards below.
  const state = now ? formState(now.tsb, now.ctl) : null;
  const easyD = easyEnds && easyPts.filter((p) => p.value != null).length >= 3 ? easyEnds.last.value - easyEnds.first.value : null;
  const tiles: Tile[] = [
    {
      q: "load", verdict: state ? cap(t(`load.state.${state}`)) : "–", tone: state === "heavy" ? "warn" : null,
      value: now ? t(more ? "tri.activities.runForm" : "progress.ov.form", { form: signedInt(now.formPct), ctl: Math.round(now.ctl) }) : "",
      trend: done.map((p) => p.ctl), color: "var(--metric-fitness)",
    },
    {
      q: "speed",
      verdict: !thrNow ? t("progress.v.soon") : thrDelta <= -1 ? t("progress.v.yes") : thrDelta >= 1 ? t("progress.v.notNow") : t("progress.v.flat"),
      tone: thrDelta <= -1 ? "good" : thrDelta >= 1 ? "warn" : null,
      value: thrNow ? t("progress.ov.thr", { change: signed(thrDelta, " s") }) : t("progress.ov.noThr"),
      trend: thrPoints.map((p) => p.pace), invert: true, color: "var(--metric-pace)",
    },
    {
      q: "body",
      verdict: painRising || (rhrMoved?.d ?? 0) >= 3 ? t("progress.v.watch") : t("progress.v.yes"),
      tone: painRising || (rhrMoved?.d ?? 0) >= 3 ? "warn" : "good",
      value: [rhrMoved ? t("progress.ov.rhr", { change: signed(rhrMoved.d) }) : null, t(painRising ? "progress.ov.painRising" : "progress.ov.painOk")].filter(Boolean).join(" · "),
      trend: rhrPts.flatMap((p) => (p.value == null ? [] : [p.value])), invert: true, color: "var(--metric-hr)",
    },
    {
      q: "long",
      verdict: easyD == null ? t("progress.v.soon") : easyD <= -2 ? t("progress.v.yes") : easyD >= 2 ? t("progress.v.notNow") : t("progress.v.flat"),
      tone: easyD == null ? null : easyD <= -2 ? "good" : easyD >= 2 ? "warn" : null,
      value: easyD == null ? t("progress.ov.noEasy") : t("progress.ov.easy", { change: signed(easyD, " s") }),
      trend: easyPts.flatMap((p) => (p.value == null ? [] : [p.value])), invert: true, color: "var(--metric-pace)",
    },
  ];

  // ---- What waits for data: a card shows once it has its minimum, until then it is a row with a count.
  const durRows = data.log.durability.length, fuelRows = data.log.fuel.length;
  const waiting = [
    durRows < MIN_ROWS && { key: "durability", title: t("durability.title"), n: durRows, of: MIN_ROWS, text: t("progress.wait.durability", { left: MIN_ROWS - durRows }) },
    fuelRows < MIN_ROWS && { key: "fuel", title: t("fuel.title"), n: fuelRows, of: MIN_ROWS, text: t("progress.wait.fuel", { left: MIN_ROWS - fuelRows, g: data.log.fuelAdvice.gPerH }) },
    sameData && !same?.enough && {
      key: "same", title: t("same.title"), n: same?.n ?? 0, of: same?.of ?? sameData.minTimes,
      text: same ? `${outlineLabel(same.outline.work, fmt.units)}: ${t("same.tooEarlyTrends", { left: same.of - same.n })}` : t("same.none"),
    },
  ].filter((x): x is { key: string; title: string; n: number; of: number; text: string } => !!x);

  return (
    <div className="space-y-4">
      {light && <LightModeNote />}
      <Overview tiles={tiles} />
      {xBands.some((b) => b.onClick) && <p className="text-xs text-muted-foreground">{t("progress.blockHint")}</p>}

      <Section q="load">
        <ChartCard data-tour="trends-months" title={t(more ? "tri.activities.monthsRun" : "progress.months.title")} info={t("chartInfo.kmMonths")}
          sub={thisMonth ? t("progress.months.partial", { month: monthLabel(thisMonth.month, true), km: fmt.dist(thisMonth.km) }) : undefined}
          headline={monthMean != null ? { label: t("progress.months.mean"), value: fmt.num(monthMean), unit: fmt.unit } : undefined}>
          <BarChart height={170} yFormat={(v) => `${Math.round(v)}`} color="var(--chart-1)"
            bars={data.monthly.map((m) => ({
              key: m.month, label: monthLabel(m.month), value: fmt.distNum(m.km), current: m.partial,
              tip: <><div className="font-medium">{monthLabel(m.month, true)} {m.month.slice(0, 4)}</div><div>{fmt.dist(m.km)}{m.partial ? ` · ${t("progress.months.soFar")}` : ""}</div></>,
            }))} />
        </ChartCard>
        <ChartCard data-tour="trends-load" title={t("trends.loadTitle")} sub={t("trends.loadSub")}
          info={t("chartInfo.load", { building: FORM.building, heavy: FORM.heavy, fresh: FORM.fresh })}
          headline={now ? {
            label: t("trends.formToday"),
            value: <>{signedInt(now.formPct)}<span className="ml-1 text-2xl">%</span></>,
            tone: formState(now.tsb, now.ctl) === "heavy" ? "danger" : undefined,
            badge: { label: t(`load.state.${formState(now.tsb, now.ctl)}`), tone: FORM_BADGE[formState(now.tsb, now.ctl)] },
            context: t(more ? "tri.activities.runFitFat" : "trends.fitFat", { ctl: Math.round(now.ctl), atl: Math.round(now.atl) }),
          } : undefined}
          stats={now ? [
            { label: fitName, value: Math.round(now.ctl), sub: fit && fit.first.date !== fit.last.date ? <Change from={fit.first.value} to={fit.last.value} better="up" fmt={whole} since={fit.first.date} /> : undefined },
            ...(endPoint ? [{ label: showRace ? data.load.race!.name : t("trends.planEnd"), value: `${Math.round(endPoint.ctl)} · ${signedInt(endPoint.formPct)} %`, sub: t("trends.fitForm") }] : []),
          ] : undefined}>
          <LineChart height={220} {...chart} xDomain={[ms(data.from), Math.max(ms(today), ms(series.at(-1)?.date ?? today))]} yFormat={(v) => `${Math.round(v)}`}
            bands={[{ from: FORM.heavy, to: FORM.building, color: "var(--success)", label: t("trends.buildZone", { heavy: FORM.heavy, building: FORM.building }) }]}
            xLines={[...(projFrom ? [{ x: ms(data.today), label: t("trends.today"), color: "var(--signature)" }] : []), ...raceLines]}
            series={[
              { key: "ctl", label: fitName, color: "var(--metric-fitness)", area: true, points: series.map((p) => ({ x: ms(p.date), y: p.ctl })), dashedFrom: projFrom },
              { key: "atl", label: t("load.fatigue"), color: "var(--metric-fatigue)", points: series.map((p) => ({ x: ms(p.date), y: p.atl })), dashedFrom: projFrom },
              { key: "form", label: t("trends.formPct"), color: "var(--metric-form)", points: series.map((p) => ({ x: ms(p.date), y: p.formPct })), dashedFrom: projFrom },
            ]} />
        </ChartCard>
        <SportFitnessCard from={data.from} today={today} chart={chart} />
        <RampCard data={data} />
        <MonotonyCard data={data} />
        <DistributionCard data={data} />
        <QualityCard q={data.quality} thresholdPace={data.threshold.current?.paceSecPerKm ?? null} />
      </Section>

      <Section q="speed">
        {bid && (
          <WatchOnly light={light}><ChartCard data-tour="trends-bid" title={t("bid.title")} info={<div className="flex flex-col gap-2"><p>{t("bid.info.intro")}</p><p>{t("bid.info.short")}</p><p>{t("bid.info.half")}</p><p>{t("bid.info.marathon")}</p><p>{t("pred.modelBetween")}</p><p>{t("bid.info.caveat")}</p></div>} sub={bid.key === data.bid?.raceKey && data.bid.race ? t("bid.sub", { name: data.bid.race.name, date: dayMonth(data.bid.race.date) }) : t("bid.subDist", { dist: bidLabel(bid.key) })}
            headline={{
              label: t("bid.now"), value: <span className="text-4xl">{fmtClock(bid.seconds)}</span>,
              context: bidChange ? <Change from={bidChange.from} to={bid.seconds} better="down" fmt={(d) => bidSpan(d)} since={bidChange.since} /> : undefined,
            }}>
            <SegmentedControl id="bid-dist" aria-label={t("bid.distance")} className="mb-3 max-w-full self-start overflow-x-auto" value={bid.key} onChange={setBidKey}
              options={data.bid!.items.map((i) => ({ value: i.key, label: bidLabel(i.key) }))} />
            <LineChart height={150} invert yTime {...chart} yFormat={(v) => (v < 3600 ? fmtClock(v) : `${Math.floor(v / 3600)}:${String(Math.round((v % 3600) / 60) % 60).padStart(2, "0")}`)} emptyText={t("bid.empty")}
              series={[{ key: "bid", label: t("bid.title"), color: "var(--metric-pace)", dots: true, points: bidPoints }]} />
          </ChartCard></WatchOnly>
        )}
        <div className="grid gap-4 lg:grid-cols-2">
          <WatchOnly light={light}><ChartCard data-tour="trends-threshold" title={t("progress.thr.title")} info={`${t("chartInfo.thresholdPace")} ${t("chartInfo.thresholdHr")}`} sub={t("threshold.sub")}
            headline={thrNow ? {
              // The HR rides in the label: two big numbers side by side wrap in a half-width card.
              label: thrHr ? `${t("threshold.estimated")} · ${thrHr} bpm` : t("threshold.estimated"),
              value: bare(thrNow),
              unit: perKm(thrNow),
              context: (
                <>
                  {thrChanged
                    ? <Change from={thrStart!.paceSecPerKm!} to={thrNow} better="down" fmt={secs} since={thrStart!.effectiveDate < data.from ? data.from : thrStart!.effectiveDate} />
                    : thr.current ? t("threshold.since", { date: dayMonth(thr.current.effectiveDate) }) : null}
                  {hrEnds && hrEnds.first.date !== hrEnds.last.date && <Change from={hrEnds.first.value} to={hrEnds.last.value} better={null} fmt={(d) => `${Math.round(d)} bpm`} since={hrEnds.first.date} />}
                </>
              ),
            } : undefined}
            stats={[
              ...(thrLast ? [{ label: t("threshold.lastSession"), value: bare(thrLast.pace), sub: <Link className="hover:underline" to={`/activities/${encodeURIComponent(thrLast.activityId)}`}>{dayMonth(thrLast.date)}{Math.abs(thrLast.rawPace - thrLast.pace) >= 2 && ` · ${t("threshold.rawPace", { pace: bare(thrLast.rawPace) })}`}{thrLast.hr && ` · ${thrLast.hr} bpm`}</Link> }] : []),
              ...(thrLast?.inRange != null && thrLast.intervals ? [{ label: t("progress.thr.inBand"), value: t("progress.thr.inBandValue", { n: thrLast.inRange, of: thrLast.intervals }) }] : []),
              { label: t("threshold.basis"), value: t("threshold.sessions", { n: thrPoints.length }) },
            ]}>
            <div>
              <div className="text-xs text-muted-foreground">{t("progress.thr.pace")}</div>
              <LineChart height={150} invert yTime {...chart} yFormat={(v) => bare(v)} emptyText={t("threshold.paceEmpty")}
                refLines={thrNow ? [{ y: thrNow, label: t("threshold.estimate", { pace: fmt.pace(thrNow) }) }] : []}
                series={[{ key: "pace", label: t("threshold.intervalPace"), color: "var(--metric-pace)", dots: true, points: thrPoints.map((p) => ({ x: ms(p.date), y: p.pace })) }]} />
              <div className="mt-2 text-xs text-muted-foreground">{t("progress.thr.hr")}</div>
              <LineChart height={110} {...chart} xBands={xBands.map((b) => ({ ...b, label: undefined }))} xLines={[]} yFormat={(v) => `${Math.round(v)}`} emptyText={t("threshold.hrEmpty")}
                series={[{ key: "hr", label: t("threshold.intervalHr"), color: "var(--metric-hr)", dots: true, points: thrPoints.map((p) => ({ x: ms(p.date), y: p.hr })) }]} />
            </div>
          </ChartCard></WatchOnly>
          <WatchOnly light={light}><LiftCard className="flex flex-col gap-3" data-tour="trends-vo2" title={t("vo2.title")} info={t("chartInfo.vo2")}>
            {({ lifted, infoButton, infoText }) => <>
              <CardTitle className={cn("mb-0", lifted && "pr-10")}><span className="flex items-center gap-1">{t("vo2.title")}{infoButton}</span></CardTitle>
              <Vo2maxBody data={data.vo2max} chart={chart} />
              {infoText}
            </>}
          </LiftCard></WatchOnly>
        </div>
        <WatchOnly light={light}><LiftCard className="flex flex-col gap-3" data-tour="trends-best" title={t("speed.title")} info={`${t("chartInfo.best")} ${t("chartInfo.cs")}`}>
          {({ lifted, infoButton, infoText }) => <>
            <CardTitle className={cn("mb-0", lifted && "pr-10")}><span className="flex items-center gap-1">{t("speed.title")}{infoButton}</span></CardTitle>
            <SpeedCard best={data.best} cs={data.cs.latest} olderTest={data.cs.olderTest} thresholdPace={data.threshold.current?.paceSecPerKm} />
            {infoText}
          </>}
        </LiftCard></WatchOnly>
        {data.hrCurve.allTime.length > 1 && <WatchOnly light={light}><LiftCard className="flex flex-col gap-3" data-tour="trends-hr-curve" title={t("hrCurve.title")} info={t("hrCurve.info")}>
          {({ lifted, infoButton, infoText }) => <>
            <CardTitle className={cn("mb-0", lifted && "pr-10")}><span className="flex items-center gap-1">{t("hrCurve.title")}{infoButton}</span></CardTitle>
            <HrCurveBody data={data.hrCurve} />
            {infoText}
          </>}
        </LiftCard></WatchOnly>}
        {power && <WatchOnly light={light}><LiftCard className="flex flex-col gap-3" data-tour="trends-power" title={t("power.trend.title")} info={t("power.trend.info")}>
          {({ lifted, infoButton, infoText }) => <>
            <CardTitle className={cn("mb-0", lifted && "pr-10")}><span className="flex items-center gap-1">{t("power.trend.title")}{infoButton}</span></CardTitle>
            <PowerTrendBody data={power} xFormat={dayLabel} />
            {infoText}
          </>}
        </LiftCard></WatchOnly>}
        <BikeCurveCard />
      </Section>

      <Section q="body">
        <div className="grid gap-4 lg:grid-cols-2">
          <WatchOnly light={light}><ChartCard data-tour="trends-hrv" title={t("hrv.title")} info={t("chartInfo.hrv", { nights: READINESS.hrv.nights })}
            headline={seriesHead(hrvPts, "up", whole, whole, "ms", 7)}>
            <LineChart height={170} {...chart} yFormat={(v) => `${Math.round(v)}`} emptyText={t("hrv.empty")}
              refLines={wellness.findLast((w) => w.hrvBaselineLow != null) ? [{ y: wellness.findLast((w) => w.hrvBaselineLow != null)!.hrvBaselineLow!, label: t("hrv.baselineLow") }] : []}
              series={[{ key: "hrv", label: "HRV (ms)", color: "var(--chart-1)", points: wellness.map((w) => ({ x: ms(w.date), y: w.hrvWeeklyAvg })) }]} />
          </ChartCard></WatchOnly>
          <WatchOnly light={light}><ChartCard title={t("rhr.title")} info={t("chartInfo.rhr", { per: READINESS.rhr.perBeat.toLocaleString(locale) })}
            headline={seriesHead(rhrPts, "down", whole, whole, "bpm", 7)}>
            <LineChart height={170} {...chart} yFormat={(v) => `${Math.round(v)}`} emptyText={t("rhr.empty")}
              series={[{ key: "rhr", label: t("signal.rhr"), color: "var(--metric-hr)", points: wellness.map((w) => ({ x: ms(w.date), y: w.restingHr })) }]} />
          </ChartCard></WatchOnly>
        </div>
        {data.heat && <WatchOnly light={light}><HeatCard heat={data.heat} /></WatchOnly>}
        <ChartCard title={t("weight.chartTitle")} info={t("weight.chartInfo")}
          sub={data.weights.length ? t("weight.current", { kg: fmtKg(data.weights.at(-1)!.kg) }) : undefined}>
          <LineChart height={170} {...chart} yFormat={fmtKg} emptyText={t("weight.empty")}
            series={[{ key: "kg", label: t("weight.title"), color: "var(--chart-1)", points: data.weights.map((w) => ({ x: ms(w.date), y: w.kg })) }]} />
        </ChartCard>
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

      <Section q="long">
        <div className="grid gap-4 lg:grid-cols-2">
          <ChartCard title={t("easy.title")}
            info={easyTab === "score"
              ? t("chartInfo.easyScore", { min: EASY_MIN * 100, range: t("easy.zones12") })
              : t("chartInfo.easyPace")}
            action={<SegmentedControl aria-label={t("easy.title")} value={easyTab} onChange={setEasyTab} options={[{ value: "pace", label: t("stat.pace") }, { value: "score", label: t("easy.score") }]} />}
            headline={easyTab === "score" ? seriesHead(scorePts, "up", pct, (d) => t("stats.pp", { n: Math.round(d * 100) }))
              : seriesHead(easyPts, "down", bare, secs, easyPts.length ? perKm(easyPts.at(-1)!.value ?? 0) : undefined)}>
            {easyTab === "score" ? (
              <LineChart height={190} {...chart} yFormat={pct} yPad={0.02}
                refLines={[{ y: EASY_MIN, label: pct(EASY_MIN) }]}
                series={[{ key: "score", label: t("easy.score"), color: "var(--chart-1)", dots: true, points: data.easy.filter((r) => r.score != null).map((r) => ({ x: ms(r.date), y: r.score })) }]} />
            ) : (
              <LineChart height={190} invert yTime {...chart} yFormat={(v) => bare(v)} emptyText={t("easy.paceEmpty")}
                series={[{ key: "pace", label: t("easy.pace"), color: "var(--metric-pace)", dots: true, points: easyGood.map((r) => ({ x: ms(r.date), y: r.pace })) }]} />
            )}
            {easyTab === "pace" && <p className="mt-2 text-xs text-muted-foreground">
              {t("easy.chartRule", { min: EASY_MIN * 100, where: t("easy.inZones12") })}
              {" "}{t("easy.chartCount", { n: data.easy.filter((r) => r.score != null && r.score >= EASY_MIN).length, total: data.easy.filter((r) => r.score != null).length })}
            </p>}
          </ChartCard>
          <ChartCard title={t("cadence.title")} sub={t("cadence.sub")} info={t("cadence.info")}
            headline={seriesHead(cadPts, null, whole, whole, t("cadence.unit"))}>
            <LineChart height={190} {...chart} yFormat={(v) => `${Math.round(v)}`} emptyText={t("cadence.empty")}
              series={[{ key: "cad", label: t("cadence.title"), color: "var(--metric-cadence)", dots: true, points: cadPts.map((p) => ({ x: ms(p.date), y: p.value })) }]} />
          </ChartCard>
          {durRows >= MIN_ROWS && <DurabilityCard rows={data.log.durability} info={t("chartInfo.durability")} className="lg:col-span-2" />}
        </div>
        {fuelRows >= MIN_ROWS && (
          <ChartCard title={t("fuel.title")} info={t("chartInfo.fuel")}
            headline={seriesHead(data.log.fuel.map((f) => ({ date: f.date, value: f.gPerH })), "up", whole, whole, "g/h")}>
            <LineChart height={190} {...chart} yFormat={(v) => `${Math.round(v)}`} emptyText={t("fuel.empty")}
              series={[{ key: "gph", label: t("fuel.carbsGh"), color: "var(--chart-1)", dots: true, points: data.log.fuel.map((f) => ({ x: ms(f.date), y: f.gPerH })) }]} />
            <p className="mt-2 text-sm">
              <b>{t("fuel.next", { g: data.log.fuelAdvice.gPerH })}</b> <span className="text-muted-foreground">{tm(data.log.fuelAdvice.reason)}</span>
            </p>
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
          </ChartCard>
        )}
        {same?.enough && <SameSessionTrends data={sameData} />}
        {waiting.length > 0 && (
          <Card id={same?.enough ? undefined : "same"}>
            <CardTitle>{t("progress.wait.title")}</CardTitle>
            <ul className="divide-y divide-border">
              {waiting.map((w) => (
                <li key={w.key} className="space-y-1.5 py-3 first:pt-0 last:pb-0">
                  <div className="flex items-baseline justify-between gap-2 text-sm">
                    <span className="font-medium">{w.title}</span>
                    <span className="text-xs tabular-nums text-muted-foreground">{t("progress.wait.count", { n: w.n, of: w.of })}</span>
                  </div>
                  <div className="h-1.5 overflow-hidden rounded-full bg-muted">
                    <div className="h-full rounded-full bg-chart-1" style={{ width: `${Math.min(100, (w.n / w.of) * 100)}%` }} />
                  </div>
                  <p className="text-xs text-muted-foreground">{w.text}</p>
                </li>
              ))}
            </ul>
          </Card>
        )}
      </Section>
    </div>
  );
}

