/**
 * Statistik (docs/decisions/fartlek-period-stats.md), two tabs that answer two questions:
 * Period ("Vad gjorde jag?") sums a chosen period, stepped through with ‹ ›; Utveckling ("Blir jag
 * bättre?", pages/StatsTrends.tsx) draws the curves over months with its own range. "Jämför" adds
 * another period (B) to the Period cards: a thin lavender bar and a difference chip beside each figure,
 * in neutral colours (the page shows change, it does not judge it).
 */
import { useEffect, useMemo, useState, type CSSProperties, type ReactNode } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { useApi } from "../http";
import { useFmt, useSettings } from "../prefs";
import { StatsSkeleton } from "../skeletons";
import { ProgressStat } from "../progress";
import { BarChart, Button, Card, EmptyState, ErrorText, Field, Glider, Input, LiftCard, SegmentedControl, Spinner, StackedBars, cn, useTour } from "../ui";
import { slide } from "../transitions";
import { trendsTour } from "../guide";
import { ProgressView, type ProgressRange } from "./StatsTrends";
import { KmWeeksChart, KmWeeksLegend } from "../kmweeks";
import { blockName, fmtDay } from "../bits";
import { locale, t, tm, tn } from "../i18n";
import type { BlocksData } from "../types";
import { addDays, toDate, todayIn, type ISODate } from "@/shared/dates";
import { fmtClock } from "@/shared/format";
import { COACH } from "@/shared/coach";
import { formState } from "@/shared/load";
import { NEXT } from "@/shared/nextweek";
import { comparePeriods, presetAvailable, presetOf, PRESETS, stepChoice, type Choice, type Comparison, type PeriodBlock, type PeriodContext, type PeriodLabel, type Preset } from "@/shared/periods";
import { BAND_SHARE, type BandSecs, type Period, type RunRow, type StatsResponse, type StatsWeek } from "@/shared/periodstats";

export type ColorMode = "zone" | "band";
/** Period: how the time of the period was spent. Utveckling: curves over months, with its own range. */
export type View = "period" | "progress";
type Filter = "all" | "thr" | "mp" | "over";

const DEFAULT_CHOICE: Choice = { kind: "preset", preset: "month" };
const STORE = "fartlek.stats";
/** At least this much at threshold for the "≥ 10 min in threshold" filter. */
const THR_FILTER_S = 600;
const RANGES: ProgressRange[] = ["3m", "6m", "1y", "all"];
/** Utveckling opens on half a year: "Allt" can be a decade of watch data, too long to read a curve from. */
const DEFAULT_RANGE: ProgressRange = "6m";
const RANGE_KEY = "fartlek.progressRange";
const storedRange = (): ProgressRange => {
  try { const v = localStorage.getItem(RANGE_KEY) as ProgressRange | null; return v && RANGES.includes(v) ? v : DEFAULT_RANGE; } catch { return DEFAULT_RANGE; }
};

/** The choice and colour mode survive moving between pages (per browser; nothing depends on it). */
interface Prefs { choice: Choice; mode: ColorMode; compare: boolean }
function loadPrefs(): Prefs {
  try {
    const v = JSON.parse(localStorage.getItem(STORE) ?? "null");
    if (v?.choice?.kind) return { choice: v.choice as Choice, mode: v.mode === "band" ? "band" : "zone", compare: v.compare === true };
  } catch { /* private mode or bad JSON: start fresh */ }
  return { choice: DEFAULT_CHOICE, mode: "zone", compare: false };
}
function savePrefs(p: Prefs) {
  try { localStorage.setItem(STORE, JSON.stringify(p)); } catch { /* storage blocked */ }
}

export function Stats() {
  const { settings, loaded } = useSettings();
  // Utveckling is the default and Period the alternative (?view=period). The view lives in the URL, so old
  // ?view=trends and ?view=progress links and links to a card still land on Utveckling.
  const [params, setParams] = useSearchParams();
  const rawView = params.get("view");
  const blockParam = Number(params.get("block")) || null;
  const view: View = rawView === "period" || blockParam ? "period" : "progress";
  const range: ProgressRange = RANGES.includes(params.get("range") as ProgressRange) ? params.get("range") as ProgressRange : storedRange();
  const today = todayIn(settings.timezone);
  const [prefs, setPrefs] = useState(loadPrefs);
  useEffect(() => savePrefs(prefs), [prefs]);

  // ?block=ID (a band tapped on Utveckling) opens the Period tab on that block; ?view=trends is renamed.
  useEffect(() => {
    if (!blockParam && rawView !== "trends") return;
    if (blockParam) setPrefs((p) => ({ ...p, choice: { kind: "block", id: blockParam } }));
    const next = new URLSearchParams(params);
    next.delete("block");
    if (blockParam) next.set("view", "period");
    else next.delete("view"); // ?view=trends: Utveckling is the default now
    setParams(next, { replace: true });
  }, [blockParam, rawView, params, setParams]);

  const onView = (v: View) => setParams(v === "period" ? { view: "period" } : range !== storedRange() ? { range } : {}, { replace: true });
  if (view === "progress") {
    return (
      <ProgressPage onView={onView} range={range} today={today}
        onRange={(r) => {
          // The chosen range is remembered per browser, so the tab opens where it was left.
          try { localStorage.setItem(RANGE_KEY, r); } catch { /* private mode: the URL still carries it */ }
          setParams({}, { replace: true });
        }}
        onBlock={(id) => setParams({ view: "period", block: String(id) })} />
    );
  }
  return <PeriodPage prefs={prefs} setPrefs={setPrefs} today={today} loaded={loaded && !blockParam} weekStart={settings.weekStart} onView={onView} />;
}

function ProgressPage({ onView, range, onRange, onBlock, today }: { onView: (v: View) => void; range: ProgressRange; onRange: (r: ProgressRange) => void; onBlock: (id: number) => void; today: ISODate }) {
  const tour = useTour();
  return (
    <div className="mx-auto max-w-6xl space-y-5">
      <StatsHeader title={t("stats.view.progress")} question={t("stats.q.progress")} view="progress" onView={onView}
        extra={<Button variant="ghost" className="h-9 px-3 text-muted-foreground" onClick={() => tour.start(trendsTour())}>{t("tour.replay")}</Button>} />
      <ProgressView range={range} onRange={onRange} onBlock={onBlock} today={today} />
    </div>
  );
}

function PeriodPage({ prefs, setPrefs, today, loaded, weekStart, onView }: {
  prefs: Prefs; setPrefs: (f: (p: Prefs) => Prefs) => void; today: ISODate; loaded: boolean; weekStart: PeriodContext["weekStart"]; onView: (v: View) => void;
}) {
  const blocksApi = useApi<BlocksData>("/blocks");
  const blocks = useMemo<PeriodBlock[]>(() => (blocksApi.data?.blocks ?? []).map((b) => ({ id: b.id, name: blockName(b), startWeek: b.startWeek, weeks: b.weeks })), [blocksApi.data]);
  const ctx: PeriodContext = { today, weekStart, blocks };

  // Wait for the settings (today's date, week start) and, for a block choice, the blocks.
  const needsBlocks = presetOf(prefs.choice) === "block";
  const ready = loaded && !(needsBlocks && blocksApi.loading);
  const resolved = ready ? comparePeriods(prefs.choice, ctx) : null;
  const choice = resolved ? prefs.choice : DEFAULT_CHOICE;
  const cmp = resolved ?? comparePeriods(DEFAULT_CHOICE, ctx)!;
  const ahead = presetOf(choice) === "block" ? "&ahead=block" : "";
  const path = ready ? `/stats?from=${cmp.a.from}&to=${cmp.a.to}&cmpFrom=${cmp.b.from}&cmpTo=${cmp.b.to}${ahead}` : null;
  const { data, error, loading, reload } = useApi<StatsResponse>(path);

  // Bands still being computed: say so and look again shortly.
  useEffect(() => {
    if (!data?.pending) return;
    const id = setTimeout(() => void reload(), 4000);
    return () => clearTimeout(id);
  }, [data, reload]);

  // Before the first answer the header, the view switch and the compare switch stand already; only the cards wait.
  if (!data) {
    const today = ctx.today;
    return (
      <div className="mx-auto max-w-6xl space-y-5">
        <StatsHeader title={labelText(cmp.labelA, today)} question={t("stats.q.period")} view="period" onView={onView}
          extra={<CompareSwitch on={prefs.compare} name={labelText(cmp.labelB, today, true)} onChange={(compare) => setPrefs((p) => ({ ...p, compare }))} />}
          sub={<span className="text-xs tabular-nums text-muted-foreground">{rangeText(cmp.a)}</span>} />
        {error ? <ErrorText>{error}</ErrorText> : <StatsSkeleton header={false} />}
      </div>
    );
  }
  return (
    <StatsView data={data} cmp={cmp} choice={choice} ctx={ctx} mode={prefs.mode} compare={prefs.compare} loading={loading} onView={onView}
      onMode={(mode) => setPrefs((p) => ({ ...p, mode }))}
      onCompare={(compare) => setPrefs((p) => ({ ...p, compare }))}
      onChoose={(c) => setPrefs((p) => ({ ...p, choice: c }))}
      onStep={(c, dir) => slide(dir, () => setPrefs((p) => ({ ...p, choice: c })))} />
  );
}

// ---- Formatting ------------------------------------------------------------------------------

const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
const dayMonth = (d: ISODate) => fmtDay(d, { day: "numeric", month: "short" });
const rangeFmt = () => new Intl.DateTimeFormat(locale, { day: "numeric", month: "short", timeZone: "UTC" });
export function rangeText(p: Period): string {
  return p.from === p.to ? dayMonth(p.from) : rangeFmt().formatRange(toDate(p.from), toDate(p.to));
}
function monthName(month: ISODate, style: "long" | "short", today: ISODate) {
  const name = toDate(month).toLocaleDateString(locale, { month: style, timeZone: "UTC" }).replace(/\.$/, "");
  return month.slice(0, 4) === today.slice(0, 4) ? name : `${name} ${month.slice(0, 4)}`;
}
function labelText(l: PeriodLabel, today: ISODate, short = false): string {
  switch (l.kind) {
    case "day": return dayMonth(l.date);
    case "week": return short ? t("stats.weekShort", { week: l.week }) : t("stats.week", { week: l.week });
    case "month": return short ? monthName(l.month, "short", today) : cap(monthName(l.month, "long", today));
    case "block": return l.name;
    case "weeks": return short ? t("stats.weeksShort", { from: l.from, to: l.to }) : t("stats.weeks", { from: l.from, to: l.to });
    case "range": return rangeText(l);
  }
}
/** Seconds → `h:mm`. */
const hm = (s: number) => {
  const m = Math.round(s / 60);
  return `${Math.floor(m / 60)}:${String(m % 60).padStart(2, "0")}`;
};
/** A time difference: minutes below an hour, else `h:mm h`. */
const hmDelta = (s: number) => (s < 3600 ? t("stats.min", { n: Math.round(s / 60) }) : `${hm(s)} h`);
const pctOf = (part: number, whole: number) => (whole > 0 ? Math.round((part / whole) * 100) : 0);
const signedInt = (v: number) => Math.round(v).toLocaleString(locale, { signDisplay: "exceptZero" });

// ---- Shared pieces ---------------------------------------------------------------------------

const sumBands = (rs: RunRow[]): BandSecs => rs.reduce<BandSecs>((s, r) => ({
  totalS: s.totalS + r.bands.totalS,
  zones: s.zones.map((z, i) => z + r.bands.zones[i]!) as BandSecs["zones"],
  belowS: s.belowS + r.bands.belowS, atS: s.atS + r.bands.atS, overS: s.overS + r.bands.overS, targetS: s.targetS + r.bands.targetS,
}), { totalS: 0, zones: [0, 0, 0, 0, 0], belowS: 0, atS: 0, overS: 0, targetS: 0 });
const duration = (rs: RunRow[]) => rs.reduce((s, r) => s + r.durationS, 0);

const ZONE_COLORS = [1, 2, 3, 4, 5].map((n) => `var(--zone-${n})`);
const BAND_COLORS = { easy: "var(--band-easy)", mp: "var(--band-mp)", thr: "var(--band-thr)", over: "var(--band-over)" };
interface Part { grow: number; color: string }

/** How a run's (or a day's) time splits, in the chosen colour mode. Target pace is part of "below threshold". */
function partsOf(b: BandSecs, mode: ColorMode): Part[] {
  const parts = mode === "zone"
    ? b.zones.map((s, i) => ({ grow: s, color: ZONE_COLORS[i]! }))
    : [
        { grow: Math.max(0, b.totalS - b.targetS - b.atS - b.overS), color: BAND_COLORS.easy },
        { grow: b.targetS, color: BAND_COLORS.mp },
        { grow: b.atS, color: BAND_COLORS.thr },
        { grow: b.overS, color: BAND_COLORS.over },
      ];
  const shown = parts.filter((p) => p.grow > 0);
  return shown.length ? shown : [{ grow: 1, color: "var(--border)" }];
}

function Weave({ parts, className, style, vertical, reverse, title }: { parts: Part[]; className?: string; title?: string; style?: CSSProperties; vertical?: boolean; reverse?: boolean }) {
  return (
    <div title={title} className={cn("flex overflow-hidden", vertical && (reverse ? "flex-col-reverse" : "flex-col"), className)} style={style}>
      {parts.map((p, i) => <div key={i} style={{ flex: `${p.grow} 1 0`, background: p.color }} />)}
    </div>
  );
}

const Eyebrow = ({ children, className, style }: { children: ReactNode; className?: string; style?: CSSProperties }) =>
  <span className={cn("text-[11px] font-medium uppercase leading-4 tracking-[0.08em] text-muted-foreground", className)} style={style}>{children}</span>;

/** A card title with an ⓘ saying how to read the chart (docs/decisions/metric-info-tips.md); the ⓘ lifts the card. */
function CardHead({ title, infoButton, lifted, sub, action }: { title: string; infoButton?: ReactNode; lifted?: boolean; sub?: ReactNode; action?: ReactNode }) {
  return (
    <div className={cn("flex flex-wrap items-start justify-between gap-2", lifted && "pr-10")}>
      <div className="flex min-w-0 flex-col gap-0.5">
        <h2 className="flex items-center gap-1 text-sm font-semibold">{title}{infoButton}</h2>
        {sub && <span className="text-xs text-muted-foreground">{sub}</span>}
      </div>
      {action}
    </div>
  );
}

/** One mirrored measure: B and A and how to print them. */
interface Measure {
  label: string;
  a: number | null;
  b: number | null;
  fmt: (v: number) => string;
  /** The difference, unsigned. Defaults to `fmt`. */
  fmtDelta?: (v: number) => string;
  swatch?: string;
}
const A_FG = "var(--stats-a-foreground)";
const B_FG = "var(--stats-b-foreground)";

function diff(m: Measure) {
  if (m.a == null || m.b == null) return { text: "–", color: "var(--muted-foreground)", title: m.label };
  const d = m.a - m.b;
  const f = m.fmtDelta ?? m.fmt;
  const zero = d === 0 || f(Math.abs(d)) === f(0);
  const sign = d > 0 ? "+" : "−";
  const pct = m.b ? Math.round((d / m.b) * 100) : null;
  return {
    text: zero ? "±0" : sign + f(Math.abs(d)),
    // Neutral: more in the signature's text colour, less in lavender; never green or red.
    color: zero ? "var(--muted-foreground)" : d > 0 ? A_FG : "var(--accent-foreground)",
    title: `${m.label}: ${m.fmt(m.b)} → ${m.fmt(m.a)}${pct ? ` (${pct > 0 ? "+" : "−"}${Math.abs(pct)} %)` : ""}`,
  };
}
/** Bar widths for one row against `scale`, the largest value of the card, so rows can be compared. */
const widths = (m: Measure, scale: number) => ({
  a: scale ? `${((m.a ?? 0) / scale) * 100}%` : "0%",
  b: scale ? `${((m.b ?? 0) / scale) * 100}%` : "0%",
});

/** The difference against B as a small chip, with B's own value after it. */
function DiffChip({ m, name }: { m: Measure; name: string }) {
  const d = diff(m);
  return (
    <span title={d.title} className="inline-flex flex-wrap items-baseline gap-x-1.5 text-xs tabular-nums">
      <span className="rounded-full bg-muted px-1.5 py-px font-semibold" style={{ color: d.color }}>{d.text}</span>
      <span className="text-muted-foreground">{name} {m.b == null ? "–" : m.fmt(m.b)}</span>
    </span>
  );
}

// ---- The page --------------------------------------------------------------------------------

function CompareSwitch({ on, name, onChange }: { on: boolean; name: string; onChange: (on: boolean) => void }) {
  return (
    <button type="button" role="switch" aria-checked={on} onClick={() => onChange(!on)}
      className={cn("inline-flex h-9 items-center gap-2 rounded-full border px-3 text-[13px] font-medium transition",
        on ? "border-ring bg-accent text-accent-foreground" : "border-border bg-card text-foreground hover:bg-accent")}>
      <span aria-hidden className={cn("relative h-4 w-7 rounded-full transition", on ? "bg-primary" : "bg-muted")}>
        <span className={cn("absolute top-0.5 size-3 rounded-full bg-card shadow-control transition-all", on ? "left-[14px]" : "left-0.5")} />
      </span>
      {t("stats.compare", { name })}
    </button>
  );
}

function StatsHeader({ title, question, view, onView, sub, extra }: { title: string; question: string; view: View; onView?: (v: View) => void; sub?: ReactNode; extra?: ReactNode }) {
  return (
    <header className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <SegmentedControl id="stats-view" aria-label={t("stats.view")} value={view} onChange={(v) => onView?.(v)}
          options={[{ value: "progress", label: t("stats.view.progress") }, { value: "period", label: t("stats.view.period") }]} />
        <div className="flex flex-wrap items-center gap-2">{extra}</div>
      </div>
      <div className="flex min-w-0 flex-col gap-0.5">
        <Eyebrow>{t("nav.stats")} · {question}</Eyebrow>
        <h1 className="max-w-full truncate font-display text-3xl tracking-tight sm:text-[40px] sm:leading-[44px]">{title}</h1>
        {sub}
      </div>
    </header>
  );
}

export function StatsView({ data, cmp, choice, ctx, mode, compare = false, loading, onView, onMode, onCompare, onChoose, onStep }: {
  data: StatsResponse;
  cmp: Comparison;
  choice: Choice;
  ctx: PeriodContext;
  mode: ColorMode;
  /** Show period B beside A on every card. */
  compare?: boolean;
  loading?: boolean;
  onView?: (v: View) => void;
  onMode: (m: ColorMode) => void;
  onCompare?: (on: boolean) => void;
  onChoose: (c: Choice) => void;
  /** The ‹ › arrows: a step back or on in time (slides); without it they choose like any other control. */
  onStep?: (c: Choice, dir: "prev" | "next") => void;
}) {
  const { today } = ctx;
  const nameA = labelText(cmp.labelA, today), nameB = labelText(cmp.labelB, today);
  const shortA = labelText(cmp.labelA, today, true), shortB = labelText(cmp.labelB, today, true);
  const sides = { nameA, nameB, shortA, shortB, compare };
  const empty = data.a.runs === 0 && (!compare || data.b.runs === 0);
  const anyPlan = data.a.plan.sessions > 0 || (compare && data.b.plan.sessions > 0);

  return (
    <div className="mx-auto max-w-6xl space-y-5">
      <StatsHeader title={nameA} question={t("stats.q.period")} view="period" onView={onView}
        extra={<CompareSwitch on={compare} name={shortB} onChange={(on) => onCompare?.(on)} />}
        sub={
          <span className="flex flex-wrap items-center gap-x-2 text-xs tabular-nums text-muted-foreground">
            <span>{rangeText(cmp.a)} · {tn("stats.runs", data.a.runs)}</span>
            {compare && (
              <span className="inline-flex items-center gap-1.5">
                <span className="size-2 rounded-[2px]" style={{ background: "var(--stats-b)" }} />
                {t("stats.versusPeriod", { name: nameB, range: rangeText(cmp.b) })} · {tn("stats.runs", data.b.runs)}
              </span>
            )}
            {loading && <Spinner className="size-3" />}
          </span>
        } />

      {data.pending > 0 && (
        <Card className="flex items-center gap-2 py-3 text-sm text-muted-foreground" role="status"><Spinner /> {tn("stats.pending", data.pending)}</Card>
      )}

      <PeriodCard data={data} cmp={cmp} choice={choice} ctx={ctx} mode={mode} sides={sides} onChoose={onChoose} onStep={onStep ?? ((c) => onChoose(c))} />

      <div className="space-y-5" data-slide="rest">
      {empty ? (
        <>
          <EmptyState title={t(compare ? "stats.emptyTitle" : "stats.emptyTitleOne")}>{t("stats.emptyText")}</EmptyState>
          <KmWeeksCard data={data} cmp={cmp} ctx={ctx} onChoose={onChoose} />
        </>
      ) : (
        <>
          <Kpis data={data} sides={sides} today={today} />
          <KmWeeksCard data={data} cmp={cmp} ctx={ctx} onChoose={onChoose} />
          <LongestCard data={data} />
          <div className="grid gap-4 lg:grid-cols-2">
            <ZoneCard data={data} sides={sides} />
            <BandCard data={data} sides={sides} />
          </div>
          <div className={cn("grid gap-4", anyPlan && "lg:grid-cols-2")}>
            <IntensityCard data={data} />
            {anyPlan && <PlanCard data={data} sides={sides} today={today} />}
          </div>
          <DayByDay data={data} cmp={cmp} mode={mode} sides={sides} onMode={onMode} />
          <RunsTable data={data} mode={mode} />
        </>
      )}
      </div>
    </div>
  );
}

type Sides = { nameA: string; nameB: string; shortA: string; shortB: string; compare: boolean };

// ---- Period card: presets, the arrows, the weave ---------------------------------------------

const PRESET_LABEL: Record<Preset, string> = {
  week: "stats.preset.week", month: "stats.preset.month", block: "stats.preset.block", weeks12: "stats.preset.weeks12", custom: "stats.preset.custom",
};

const Chevron = ({ dir }: { dir: -1 | 1 }) => (
  <svg viewBox="0 0 24 24" className="size-4" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" aria-hidden>
    <path d={dir < 0 ? "M15 6l-6 6 6 6" : "M9 6l6 6-6 6"} />
  </svg>
);

function PeriodCard({ data, cmp, choice, ctx, mode, sides, onChoose, onStep }: {
  data: StatsResponse; cmp: Comparison; choice: Choice; ctx: PeriodContext; mode: ColorMode; sides: Sides; onChoose: (c: Choice) => void; onStep: (c: Choice, dir: "prev" | "next") => void;
}) {
  const fmt = useFmt();
  const { today } = ctx;
  const active = presetOf(choice);
  const pickPreset = (p: Preset) => onChoose(p === "custom" ? { kind: "custom", from: cmp.a.from, to: cmp.a.to } : { kind: "preset", preset: p });
  const prev = stepChoice(choice, -1, ctx), next = stepChoice(choice, 1, ctx);

  // The weave: each run a segment as long as the run; B's ribbon as long as B's time against A's.
  const runsA = [...data.runs].reverse(), runsB = [...data.runsB].reverse();
  const totA = duration(runsA), totB = sides.compare ? duration(runsB) : 0;
  const max = Math.max(totA, totB, 1);
  const arrow = "press inline-flex size-9 shrink-0 items-center justify-center rounded-full border border-border bg-card text-foreground transition hover:bg-accent disabled:opacity-35 disabled:hover:bg-card";

  return (
    <Card className="space-y-3.5 px-4 pb-3 pt-3.5" aria-label={t("stats.period")} role="region">
      <div className="flex flex-wrap items-center justify-between gap-2.5">
        <div className="relative flex max-w-full items-center gap-1 overflow-x-auto rounded-full bg-muted p-1" role="group" aria-label={t("stats.period")}>
          <Glider selector='[aria-pressed="true"]' watch={active} className="rounded-full bg-control shadow-control" />
          {PRESETS.map((p) => {
            const on = active === p;
            const ok = presetAvailable(p, ctx);
            return (
              <button key={p} type="button" aria-pressed={on} disabled={!ok} onClick={() => pickPreset(p)}
                title={ok ? undefined : t("stats.noBlock")}
                className={cn("press relative h-[30px] whitespace-nowrap rounded-full px-3 text-[13px] font-medium transition disabled:opacity-40",
                  on ? "text-foreground" : "text-muted-foreground hover:text-foreground")}>
                {t(PRESET_LABEL[p] as Parameters<typeof t>[0])}
              </button>
            );
          })}
        </div>
        <div className="flex flex-wrap gap-1.5 text-xs font-medium">
          {data.threshold && <span className="inline-flex h-[26px] items-center rounded-full bg-muted px-2.5 text-muted-foreground">{t("stats.gapChip")}</span>}
          {data.target && (
            <span className="inline-flex h-[26px] items-center rounded-full bg-muted px-2.5 text-muted-foreground">
              {t("stats.targetChip", { pace: fmt.pace(data.target.pace), race: data.target.raceName })}
            </span>
          )}
        </div>
      </div>

      <div className="flex items-center gap-2">
        <button type="button" className={arrow} disabled={!prev} onClick={() => prev && onStep(prev, "prev")} aria-label={t("stats.prev")} title={t("stats.prev")}><Chevron dir={-1} /></button>
        <div className="flex min-w-0 flex-1 flex-col items-center text-center" data-slide="title">
          <span className="max-w-full truncate text-sm font-semibold">{sides.nameA}</span>
          <span className="text-xs tabular-nums text-muted-foreground">{rangeText(cmp.a)}</span>
        </div>
        <button type="button" className={arrow} disabled={!next} onClick={() => next && onStep(next, "next")} aria-label={t("stats.next")} title={t("stats.next")}><Chevron dir={1} /></button>
      </div>

      {choice.kind === "custom" && (
        <div className="flex flex-wrap items-end gap-3">
          <Field label={t("common.from")} className="w-44">
            <Input type="date" value={choice.from} max={today} onChange={(e) => e.target.value && onChoose({ ...choice, from: e.target.value })} />
          </Field>
          <Field label={t("common.to")} className="w-44">
            <Input type="date" value={choice.to} max={today} onChange={(e) => e.target.value && onChoose({ ...choice, to: e.target.value })} />
          </Field>
        </div>
      )}

      <div className="space-y-3.5" data-slide="body">
      <div className="grid grid-cols-[minmax(2rem,max-content)_minmax(0,1fr)_3rem] items-center gap-x-2.5 gap-y-1.5">
        {sides.compare && <>
          <span className="max-w-24 truncate text-[11px] font-semibold" style={{ color: B_FG }}>{sides.shortB}</span>
          <Ribbon runs={runsB} mode={mode} width={totB / max} />
          <span className="text-right text-xs tabular-nums">{hm(totB)}</span>
        </>}
        <span className="max-w-24 truncate text-[11px] font-semibold" style={{ color: A_FG }}>{sides.shortA}</span>
        <Ribbon runs={runsA} mode={mode} width={totA / max} />
        <span className="text-right text-xs font-semibold tabular-nums">{hm(totA)}</span>
      </div>

      {/* The strip's colours, said once: each run is a slice, coloured by its time per zone or pace band. */}
      <RibbonLegend mode={mode} />

      {sides.compare && <p className="flex items-center gap-1.5 text-xs text-muted-foreground">
        <svg viewBox="0 0 24 24" className="size-3.5 shrink-0" fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" aria-hidden><circle cx="12" cy="12" r="9" /><path d="M12 8v5M12 16h.01" /></svg>
        {tm(cmp.note)}
      </p>}
      </div>
    </Card>
  );
}

function RibbonLegend({ mode }: { mode: ColorMode }) {
  const items = mode === "zone"
    ? ZONE_COLORS.map((color, i) => ({ color, label: t("stats.zone", { n: i + 1 }) }))
    : [
        { color: BAND_COLORS.easy, label: t("stats.bands.below") },
        { color: BAND_COLORS.mp, label: t("stats.bands.atTarget") },
        { color: BAND_COLORS.thr, label: t("stats.bands.at") },
        { color: BAND_COLORS.over, label: t("stats.bands.over") },
      ];
  return (
    <ul aria-label={t("stats.ribbonLegend")} className="flex flex-wrap gap-x-3 gap-y-1 text-[11px] text-muted-foreground">
      {items.map((i) => <li key={i.label} className="inline-flex items-center gap-1.5"><span aria-hidden className="size-2 rounded-sm" style={{ background: i.color }} />{i.label}</li>)}
    </ul>
  );
}

function Ribbon({ runs, mode, width }: { runs: RunRow[]; mode: ColorMode; width: number }) {
  if (!runs.length) return <div className="h-3 rounded-sm bg-muted" />;
  return (
    <div className="flex h-3 gap-0.5" style={{ width: `${width * 100}%` }}>
      {runs.map((r) => (
        <Weave key={r.id} title={`${fmtDay(r.date)} · ${r.name} · ${hm(r.durationS)}`} parts={partsOf(r.bands, mode)} className="min-w-0 rounded-sm" style={{ flex: `${r.durationS} 1 0` }} />
      ))}
    </div>
  );
}

// ---- Key figures -----------------------------------------------------------------------------

function Kpis({ data, sides, today }: { data: StatsResponse; sides: Sides; today: ISODate }) {
  const fmt = useFmt();
  const { a, b } = data;
  const form = a.form;
  const state = form ? formState(form.tsb, form.ctl) : null;
  // Numbers against a plan read done / the plan so far, the whole period under it (docs/decisions/fartlek-numbers.md).
  const finished = a.period.to < today, finishedB = b.period.to < today;
  const vsB = (p: typeof a.plan, over: boolean, f: (n: number) => string, of: "km" | "sessions") =>
    sides.compare && p.sessions > 0 ? ` · ${t("stats.plan.vs", { name: sides.shortB, done: f(of === "km" ? p.doneKm : p.doneSessions), of: f(over ? p[of] : p.soFar[of]) })}` : "";
  const kpis: (Measure & { sub?: ReactNode; tone?: string })[] = [
    { label: t("stats.kpi.time"), a: a.durationS, b: b.durationS, fmt: (v) => `${hm(v)} h`, fmtDelta: hmDelta, sub: tn("stats.runs", a.runs) },
    { label: t("stats.kpi.form"), a: form?.formPct ?? null, b: b.form?.formPct ?? null, fmt: (v) => `${signedInt(v)} %`, fmtDelta: (v) => t("stats.pp", { n: Math.round(v) }),
      sub: form && state ? `${t(`load.state.${state}`)} · ${dayMonth(form.date)}` : undefined, tone: state === "heavy" ? "text-danger" : undefined },
  ];
  const plain = (k: Measure & { sub?: ReactNode; tone?: string }) => (
    <Card key={k.label} className="flex min-w-0 flex-col gap-1 px-3.5 py-3">
      <Eyebrow>{k.label}</Eyebrow>
      <span className={cn("font-display text-[26px] font-medium leading-[30px] tabular-nums", k.tone)}>{k.a == null ? "–" : k.fmt(k.a)}</span>
      {k.sub && <span className="truncate text-xs text-muted-foreground">{k.sub}</span>}
      {sides.compare && <DiffChip m={k} name={sides.shortB} />}
    </Card>
  );
  const [time, formKpi] = kpis;
  return (
    <section aria-label={t("stats.kpis")} className="grid grid-cols-2 gap-3 lg:grid-cols-4">
      {a.plan.km > 0 ? (
        <dl className="contents">
          <ProgressStat label={t("stats.kpi.distance")} done={a.distanceKm} soFar={a.plan.soFar.km} total={a.plan.km} unit={fmt.unit} fmt={(n) => fmt.num(n)} finished={finished}
            totalText={`${t("stats.ofPeriod", { n: `${fmt.num(a.plan.km)} ${fmt.unit}` })}${vsB(b.plan, finishedB, (n) => fmt.num(n), "km")}`} />
        </dl>
      ) : plain({ label: t("stats.kpi.distance"), a: a.distanceKm, b: b.distanceKm, fmt: (v) => fmt.dist(v) })}
      {plain(time)}
      {a.plan.sessions > 0 ? (
        <dl className="contents">
          <ProgressStat label={t("stats.kpi.plan")} done={a.plan.doneSessions} soFar={a.plan.soFar.sessions} total={a.plan.sessions} finished={finished}
            totalText={`${t("stats.ofPeriod", { n: a.plan.sessions })}${vsB(b.plan, finishedB, String, "sessions")}`} />
        </dl>
      ) : plain({ label: t("stats.kpi.plan"), a: null, b: null, fmt: String, sub: t("stats.kpi.noPlan") })}
      {plain(formKpi)}
    </section>
  );
}

// ---- Weeks: km, longest run, intensity -------------------------------------------------------

function KmWeeksCard({ data, cmp, ctx, onChoose }: { data: StatsResponse; cmp: Comparison; ctx: PeriodContext; onChoose: (c: Choice) => void }) {
  const fmt = useFmt();
  const weeks = data.weeks;
  if (!weeks.length) return null;
  const inA = (w: StatsWeek) => w.weekStart <= cmp.a.to && addDays(w.weekStart, 6) >= cmp.a.from;
  const own = weeks.filter(inA);
  const done = own.filter((w) => !w.current);
  const forMean = done.length ? done : own;
  const mean = forMean.length ? forMean.reduce((s, w) => s + w.km, 0) / forMean.length : 0;
  const biggest = own.reduce<StatsWeek | null>((m, w) => (!m || w.km > m.km ? w : m), null);
  const ahead = weeks.filter((w) => w.future).at(-1);
  const sub = [
    t("stats.weeks.mean", { km: fmt.dist(mean) }),
    biggest && biggest.km > 0 ? t("stats.weeks.biggest", { km: fmt.dist(biggest.km), week: biggest.week }) : null,
    ahead ? t("stats.weeks.plannedTo", { week: ahead.week }) : null,
  ].filter(Boolean).join(" · ");
  const ramps = weeks.filter((w) => w.overCap != null);
  // The engine's growth rules the ▲ checks against (`engineWeekCap`), from its own constants.
  const growPct = (f: number) => Math.round((f - 1) * 1000) / 10;
  const rules = { growth: growPct(COACH.weekGrowth), low: fmt.dist(NEXT.lowStepKm), reentry: growPct(NEXT.reentryGrowth), marathon: growPct(COACH.marathonGrowth) };
  const known = new Set((ctx.blocks ?? []).map((b) => b.id));
  const blocks = data.blocks.map((b) => ({
    ...b, known: known.has(b.id), ongoing: b.startWeek <= ctx.today && addDays(b.startWeek, b.weeks * 7 - 1) >= ctx.today,
  }));
  return (
    <LiftCard className="flex flex-col gap-3 px-4 py-4 sm:px-5" data-tour="stats-weeks" title={t("stats.weeks.title")} info={t("chartInfo.kmWeeks", rules)}>
      {({ lifted, infoButton, infoText }) => <>
        <CardHead title={t("stats.weeks.title")} infoButton={infoButton} lifted={lifted} sub={sub} />
        <KmWeeksLegend weeks={weeks} period={cmp.a} />
        <KmWeeksChart weeks={weeks} period={cmp.a} blocks={blocks} onBlock={(id) => onChoose({ kind: "block", id })} />
        {ramps.length > 0 && (
          <ul className="flex flex-col gap-1 rounded-lg border border-warning/60 bg-warning/15 px-3 py-2 text-xs text-foreground">
            {ramps.map((w) => (
              <li key={w.weekStart} className="flex gap-1.5"><span aria-hidden className="text-warning">▲</span><span>{t("stats.weeks.ramp", { week: w.week, km: fmt.dist(w.plannedKm ?? 0), cap: fmt.dist(w.overCap!) })}</span></li>
            ))}
          </ul>
        )}
        {infoText}
      </>}
    </LiftCard>
  );
}

function LongestCard({ data }: { data: StatsResponse }) {
  const fmt = useFmt();
  const weeks = data.weeks.filter((w) => !w.future);
  const top = weeks.reduce<StatsWeek | null>((m, w) => (!m || w.longestKm > m.longestKm ? w : m), null);
  if (!top || top.longestKm <= 0) return null;
  return (
    <LiftCard className="flex flex-col gap-2 px-4 py-4 sm:px-5" title={t("stats.longest.title")} info={t("chartInfo.longestWeeks")}>
      {({ lifted, infoButton, infoText }) => <>
        <CardHead title={t("stats.longest.title")} infoButton={infoButton} lifted={lifted} sub={t("stats.longest.sub", { km: fmt.dist(top.longestKm), week: top.week })} />
        <BarChart height={120} color="var(--metric-fitness)" yFormat={(v) => `${Math.round(v)}`}
          bars={weeks.map((w) => ({
            key: w.weekStart, label: t("plan.weekShort", { week: w.week }), value: fmt.distNum(w.longestKm), current: false,
            tip: <><div className="font-medium">{t("plan.weekOf", { week: w.week })}</div><div>{w.longestKm > 0 ? fmt.dist(w.longestKm) : t("stats.rest")}</div></>,
          }))} />
        {infoText}
      </>}
    </LiftCard>
  );
}

function IntensityCard({ data }: { data: StatsResponse }) {
  const weeks = data.weeks.filter((w) => !w.future);
  const pct = (v: number, of: number) => (of ? Math.round((v / of) * 100) : 0);
  return (
    <LiftCard className="flex flex-col gap-2 px-4 py-4 sm:px-5" data-tour="stats-intensity" title={t("stats.intensity.title")} info={t("chartInfo.intensityWeeks")}>
      {({ lifted, infoButton, infoText }) => <>
        <CardHead title={t("stats.intensity.title")} infoButton={infoButton} lifted={lifted} sub={t("stats.intensity.sub")} />
        <StackedBars height={150}
          parts={[{ label: t("stats.intensity.low"), color: "var(--seq-1)" }, { label: t("stats.intensity.mid"), color: "var(--seq-2)" }, { label: t("stats.intensity.high"), color: "var(--seq-3)" }]}
          bars={weeks.map((w) => {
            const { low, mid, high } = w.intensity;
            const tot = low + mid + high;
            return {
              key: w.weekStart, label: t("plan.weekShort", { week: w.week }), values: [low, mid, high],
              tip: <><div className="font-medium">{t("plan.weekOf", { week: w.week })}</div>
                <div>{tot ? t("stats.intensity.tip", { low: pct(low, tot), mid: pct(mid, tot), high: pct(high, tot) }) : t("stats.intensity.noHr")}</div></>,
            };
          })} />
        {infoText}
      </>}
    </LiftCard>
  );
}

// ---- Time per zone and per pace band -------------------------------------------------------

/**
 * A row per measure: A's time as a bar in the measure's own colour (one scale for the whole card, so
 * 7 minutes never look like 6 hours), its time and share of the run time. Comparing adds B as a thin
 * lavender bar under it and the difference.
 */
function BarCard({ title, sub, sides, rows, total, foot, children }: { title: string; sub: ReactNode; sides: Sides; rows: Measure[]; total: number; foot?: ReactNode; children?: ReactNode }) {
  const scale = Math.max(0, ...rows.flatMap((r) => [r.a ?? 0, sides.compare ? r.b ?? 0 : 0]));
  return (
    <Card className="flex flex-col gap-3 px-5 pb-3 pt-4">
      <div className="flex flex-col gap-0.5">
        <h2 className="text-sm font-semibold">{title}</h2>
        <span className="text-xs text-muted-foreground">{sub}</span>
      </div>
      {children ?? (
        <div className="flex flex-col">
          {rows.map((r) => {
            const w = widths(r, scale);
            return (
              <div key={r.label} className="grid grid-cols-[minmax(5.5rem,auto)_minmax(0,1fr)_auto] items-center gap-x-3 border-t border-border/50 py-2 first:border-t-0">
                <span className="inline-flex items-center gap-1.5 whitespace-nowrap text-[13px] font-medium">
                  <span className="size-2.5 rounded-[3px]" style={{ background: r.swatch ?? "var(--stats-a)" }} />{r.label}
                </span>
                <div className="flex flex-col gap-1">
                  <div className="h-3 rounded-[3px]" style={{ width: w.a, minWidth: r.a ? 2 : 0, background: r.swatch ?? "var(--stats-a)" }} />
                  {sides.compare && <div className="h-1.5 rounded-[2px]" style={{ width: w.b, minWidth: r.b ? 2 : 0, background: "var(--stats-b)" }} />}
                </div>
                <div className="flex flex-col items-end">
                  <span className="whitespace-nowrap text-sm font-semibold tabular-nums">
                    {r.a == null ? "–" : r.fmt(r.a)} <span className="text-xs font-normal text-muted-foreground">{pctOf(r.a ?? 0, total)} %</span>
                  </span>
                  {sides.compare && <DiffChip m={r} name={sides.shortB} />}
                </div>
              </div>
            );
          })}
        </div>
      )}
      {foot && <span className="text-xs text-muted-foreground">{foot}</span>}
    </Card>
  );
}

function ZoneCard({ data, sides }: { data: StatsResponse; sides: Sides }) {
  const { a, b } = data;
  const zt = (z: BandSecs["zones"]) => z.reduce((s, v) => s + v, 0);
  const has = zt(a.zones) > 0 || (sides.compare && zt(b.zones) > 0);
  const rows: Measure[] = a.zones.map((s, i) => ({ label: t("stats.zone", { n: i + 1 }), a: s, b: b.zones[i]!, fmt: hm, fmtDelta: hmDelta, swatch: ZONE_COLORS[i] }));
  const hard = (z: BandSecs["zones"]) => pctOf(z[3] + z[4], zt(z));
  const easy = (z: BandSecs["zones"]) => pctOf(z[0] + z[1], zt(z));
  return (
    <BarCard title={t("stats.zones.title")} sub={t("stats.zones.sub")} sides={sides} rows={rows} total={zt(a.zones)}
      foot={has ? (sides.compare ? t("stats.zones.foot", { a: easy(a.zones), h: hard(a.zones), name: sides.shortB, b: easy(b.zones), hb: hard(b.zones) }) : t("stats.zones.footOne", { a: easy(a.zones), h: hard(a.zones) })) : undefined}>
      {has ? undefined : <p className="py-2 text-sm text-muted-foreground">{t("stats.zones.none")}</p>}
    </BarCard>
  );
}

function BandCard({ data, sides }: { data: StatsResponse; sides: Sides }) {
  const fmt = useFmt();
  const { a, b, threshold, target } = data;
  const bare = (s: number) => fmt.pace(s).split("/")[0]!;
  const share = (BAND_SHARE * 100).toLocaleString(locale, { maximumFractionDigits: 1 });
  const band = (p: { pace: number; low: number; high: number }) =>
    t("stats.band", { pace: bare(p.pace), share, low: bare(Math.min(p.low, p.high)), high: bare(Math.max(p.low, p.high)) });
  const sub = [t("stats.gap"),
    threshold && `${t("stats.bands.threshold")} ${band(threshold)}`,
    target && `${t("stats.bands.target")} ${band(target)}`].filter(Boolean).join(" · ");
  const rows: Measure[] = [
    ...(threshold ? [
      { label: t("stats.bands.below"), a: a.belowS, b: b.belowS, fmt: hm, fmtDelta: hmDelta, swatch: BAND_COLORS.easy },
      { label: t("stats.bands.at"), a: a.atS, b: b.atS, fmt: hm, fmtDelta: hmDelta, swatch: BAND_COLORS.thr },
      { label: t("stats.bands.over"), a: a.overS, b: b.overS, fmt: hm, fmtDelta: hmDelta, swatch: BAND_COLORS.over },
    ] : []),
    ...(target ? [{ label: t("stats.bands.atTarget"), a: a.targetS, b: b.targetS, fmt: hm, fmtDelta: hmDelta, swatch: BAND_COLORS.mp }] : []),
  ];
  const foot = target ? t(threshold ? "stats.bands.foot" : "stats.bands.footNoThreshold") : threshold ? t("stats.bands.noTarget") : undefined;
  return (
    <BarCard title={t("stats.bands.title")} sub={sub} sides={sides} rows={rows} total={a.totalS} foot={foot}>
      {rows.length ? undefined : <p className="py-2 text-sm text-muted-foreground">{t("stats.bands.none")}</p>}
    </BarCard>
  );
}

// ---- Day by day ------------------------------------------------------------------------------

function byDate(runs: RunRow[]) {
  const m = new Map<ISODate, RunRow[]>();
  for (const r of runs) m.set(r.date, [...(m.get(r.date) ?? []), r]);
  return m;
}

function DayByDay({ data, cmp, mode, sides, onMode }: { data: StatsResponse; cmp: Comparison; mode: ColorMode; sides: Sides; onMode: (m: ColorMode) => void }) {
  const n = cmp.days;
  const mapA = byDate(data.runs), mapB = byDate(data.runsB);
  const day = (from: ISODate, m: Map<ISODate, RunRow[]>, i: number) => {
    const date = addDays(from, i);
    const rs = m.get(date) ?? [];
    return { date, runs: rs, dur: duration(rs), bands: sumBands(rs) };
  };
  const daysA = Array.from({ length: n }, (_, i) => day(cmp.a.from, mapA, i));
  const daysB = Array.from({ length: n }, (_, i) => day(cmp.b.from, mapB, i));
  const max = Math.max(1, ...daysA.map((d) => d.dur), ...(sides.compare ? daysB.map((d) => d.dur) : []));
  const cols = { gridTemplateColumns: `repeat(${n}, minmax(0, 1fr))`, gap: n > 40 ? 1 : 3 };
  const title = (d: (typeof daysA)[number]) =>
    `${fmtDay(d.date)} · ${d.runs.length ? `${d.runs.map((r) => r.name).join(", ")} · ${hm(d.dur)}` : t("stats.rest")}`;
  const every = n <= 31 ? 1 : 7;
  const legend = mode === "zone"
    ? ZONE_COLORS.map((color, i) => ({ color, label: t("stats.zone", { n: i + 1 }) }))
    : [{ color: BAND_COLORS.easy, label: t("stats.legend.easy") }, { color: BAND_COLORS.mp, label: t("stats.legend.target") },
       { color: BAND_COLORS.thr, label: t("stats.legend.threshold") }, { color: BAND_COLORS.over, label: t("stats.bands.over") }];

  return (
    <Card className="flex flex-col gap-3 px-5 py-4">
      <div className="flex flex-wrap items-start justify-between gap-2.5">
        <div className="flex flex-col gap-0.5">
          <h2 className="text-sm font-semibold">{t(sides.compare ? "stats.days.title" : "stats.days.titleOne")}</h2>
          <span className="text-xs text-muted-foreground">{sides.compare ? t("stats.days.sub", { n, a: sides.shortA, b: sides.shortB }) : t("stats.days.subOne", { n })}</span>
        </div>
        <SegmentedControl aria-label={t("stats.colorBy")} value={mode} onChange={onMode}
          options={[{ value: "zone", label: t("stats.mode.zone") }, { value: "band", label: t("stats.mode.band") }]} />
      </div>
      <div className="flex flex-wrap gap-3 text-xs text-muted-foreground">
        {legend.map((l) => <span key={l.label} className="inline-flex items-center gap-1.5"><span className="size-2.5 rounded-[3px]" style={{ background: l.color }} />{l.label}</span>)}
      </div>
      <div className="flex flex-col">
        <div className="grid h-[92px] items-end" style={cols}>
          {daysA.map((d) => d.dur
            ? <Weave key={d.date} title={title(d)} vertical reverse parts={partsOf(d.bands, mode)} className="min-h-0.5 rounded-t-[3px] bg-muted" style={{ height: `${(d.dur / max) * 100}%` }} />
            : <div key={d.date} title={title(d)} className="h-0.5 bg-muted" />)}
        </div>
        <div className="my-[3px] h-px bg-foreground opacity-35" />
        {sides.compare && (
          <div className="grid h-[92px] items-start opacity-80" style={cols}>
            {daysB.map((d) => d.dur
              ? <Weave key={d.date} title={title(d)} vertical parts={partsOf(d.bands, mode)} className="min-h-0.5 rounded-b-[3px] bg-muted" style={{ height: `${(d.dur / max) * 100}%` }} />
              : <div key={d.date} title={title(d)} className="h-0.5 bg-muted" />)}
          </div>
        )}
        <div className="grid pt-1 text-center text-[10px] tabular-nums text-muted-foreground" style={cols}>
          {daysA.map((d, i) => (
            // Every day on wide screens (up to a month); on phones day 1 and every fifth day once it gets crowded.
            <span key={d.date} title={sides.compare ? `${title(d)}\n${title(daysB[i]!)}` : title(d)} className={cn(every === 1 && n > 14 && i > 0 && (i + 1) % 5 !== 0 && "invisible sm:visible")}>
              {i % every === 0 ? i + 1 : ""}
            </span>
          ))}
        </div>
      </div>
      {sides.compare && (
        <div className="flex justify-between text-xs font-semibold">
          <span style={{ color: A_FG }}>▲ {sides.shortA}</span>
          <span style={{ color: B_FG }}>▼ {sides.shortB}</span>
        </div>
      )}
    </Card>
  );
}

// ---- Plan against actual ---------------------------------------------------------------------

function PlanCard({ data, sides, today }: { data: StatsResponse; sides: Sides; today: ISODate }) {
  const fmt = useFmt();
  const pa = data.a.plan, pb = data.b.plan;
  const finished = data.a.period.to < today, finishedB = data.b.period.to < today;
  const num = (n: number) => fmt.num(n);
  // Each row reads done against the plan so far; the bar's tick is that plan and its full width the whole period.
  const rows = [
    { label: t("stats.plan.km"), done: pa.doneKm, soFar: pa.soFar.km, planned: pa.km, doneB: pb.doneKm, ofB: finishedB ? pb.km : pb.soFar.km, plannedB: pb.km, f: num, unit: fmt.unit },
    { label: t("stats.plan.sessions"), done: pa.doneSessions, soFar: pa.soFar.sessions, planned: pa.sessions, doneB: pb.doneSessions, ofB: finishedB ? pb.sessions : pb.soFar.sessions, plannedB: pb.sessions, f: String },
    { label: t("stats.plan.key"), done: pa.doneKey, soFar: pa.soFar.key, planned: pa.key, doneB: pb.doneKey, ofB: finishedB ? pb.key : pb.soFar.key, plannedB: pb.key, f: String },
    { label: t("stats.plan.long"), done: pa.doneLong, soFar: pa.soFar.long, planned: pa.long, doneB: pb.doneLong, ofB: finishedB ? pb.long : pb.soFar.long, plannedB: pb.long, f: String },
  ].filter((r) => r.planned > 0 || (sides.compare && r.plannedB > 0));
  return (
    <Card className="flex flex-col gap-3.5 px-5 py-4">
      <div className="flex flex-col gap-0.5">
        <h2 className="text-sm font-semibold">{t("stats.plan.title")}</h2>
        {sides.compare && <span className="text-xs text-muted-foreground">{t("stats.plan.sub", { a: sides.shortA, b: sides.shortB })}</span>}
      </div>
      {!rows.length && <p className="text-sm text-muted-foreground">{t("stats.plan.none")}</p>}
      {rows.length > 0 && (
        <dl className="grid grid-cols-2 gap-2">
          {rows.map((r) => {
            const vs = sides.compare ? (r.plannedB > 0 ? t("stats.plan.vs", { name: sides.shortB, done: r.f(r.doneB), of: r.f(r.ofB) }) : t("stats.plan.vsNone", { name: sides.shortB })) : "";
            const whole = r.planned > 0 ? t("stats.ofPeriod", { n: r.unit ? `${r.f(r.planned)} ${r.unit}` : r.planned }) : t("stats.plan.notPlannedOne");
            return <ProgressStat key={r.label} label={r.label} done={r.done} soFar={r.soFar} total={r.planned} unit={r.unit} fmt={r.f} finished={finished}
              totalText={vs ? `${whole} · ${vs}` : whole} />;
          })}
        </dl>
      )}
    </Card>
  );
}

// ---- Runs in the period ----------------------------------------------------------------------

export const runFilters: Record<Filter, (r: RunRow) => boolean> = {
  all: () => true,
  thr: (r) => r.bands.atS >= THR_FILTER_S,
  mp: (r) => r.bands.targetS > 0,
  over: (r) => r.bands.overS > 0,
};

function RunsTable({ data, mode }: { data: StatsResponse; mode: ColorMode }) {
  const fmt = useFmt();
  const navigate = useNavigate();
  const [filter, setFilter] = useState<Filter>("all");
  const hasThr = !!data.threshold, hasTarget = !!data.target;
  const filters = (["all", "thr", "mp", "over"] as const).filter((f) => (f === "mp" ? hasTarget : f === "all" ? true : hasThr));
  const f = filters.includes(filter) ? filter : "all";
  const runs = data.runs.filter(runFilters[f]);
  const maxDur = Math.max(1, ...data.runs.map((r) => r.durationS));
  const cell = (s: number, hi: boolean, tone: "thr" | "mp") =>
    <span className={cn(hi ? "rounded px-1.5 py-0.5 font-semibold" : s === 0 && "text-muted-foreground", hi && (tone === "thr" ? "bg-accent text-accent-foreground" : "bg-signature-soft text-signature-foreground"))}>{fmtClock(s)}</span>;
  const th = "whitespace-nowrap border-b border-border px-3 py-2 text-right text-[11px] font-medium uppercase tracking-[0.06em] text-muted-foreground";
  const td = "whitespace-nowrap border-b border-border px-3 py-2.5 text-right tabular-nums";

  return (
    <Card className="flex flex-col gap-3 px-0 pb-2 pt-4">
      <div className="flex flex-wrap items-center justify-between gap-3 px-5">
        <div className="flex flex-col gap-0.5">
          <h2 className="text-sm font-semibold">{t("stats.runsTitle")}</h2>
          <span className="text-xs text-muted-foreground">
            {f === "all" ? tn("stats.runCount", data.runs.length) : t("stats.runCountOf", { n: runs.length, count: data.runs.length })} · {t("stats.weaveHint")}
          </span>
        </div>
        <div role="group" aria-label={t("stats.filter")} className="flex flex-wrap gap-1.5">
          {filters.map((id) => (
            <button key={id} type="button" aria-pressed={f === id} onClick={() => setFilter(id)}
              className={cn("inline-flex h-[30px] items-center whitespace-nowrap rounded-md border px-3 text-[13px] font-medium",
                f === id ? "border-ring bg-accent text-accent-foreground" : "border-border bg-card text-foreground hover:bg-accent")}>
              {t(`stats.filter.${id}`)}
            </button>
          ))}
        </div>
      </div>
      {runs.length === 0 ? <p className="px-5 py-3 text-sm text-muted-foreground">{t("stats.noRuns")}</p> : (
        <div className="overflow-x-auto">
          <table className="w-full border-collapse text-[13px]">
            <thead>
              <tr>
                <th className={cn(th, "pl-5 text-left")}>{t("common.date")}</th>
                <th className={cn(th, "text-left")}>{t("stats.col.run")}</th>
                <th className={cn(th, "min-w-[180px] text-left")}>{t("stats.col.weave")}</th>
                <th className={th}>{t("stats.kpi.distance")}</th>
                <th className={th}>{t("stats.col.time")}</th>
                {hasThr && <th className={th}>{t("stats.bands.at")}</th>}
                {hasThr && <th className={th}>{t("stats.bands.over")}</th>}
                {hasTarget && <th className={th}>{t("stats.bands.atTarget")}</th>}
              </tr>
            </thead>
            <tbody>
              {runs.map((r) => (
                <tr key={r.id} className="cursor-pointer hover:bg-accent"
                  onClick={(e) => {
                    // Let real links and modified clicks (new tab etc.) behave natively.
                    if ((e.target as HTMLElement).closest("a") || e.metaKey || e.ctrlKey || e.shiftKey) return;
                    navigate(`/activities/${encodeURIComponent(r.id)}`);
                  }}>
                  <td className={cn(td, "pl-5 text-left text-muted-foreground")}>{fmtDay(r.date)}</td>
                  <td className={cn(td, "text-left")}><Link to={`/activities/${encodeURIComponent(r.id)}`} className="font-medium hover:underline">{r.name}</Link></td>
                  <td className={cn(td, "text-left")}><Weave parts={partsOf(r.bands, mode)} className="h-2.5 rounded-[3px]" style={{ width: `${(r.durationS / maxDur) * 100}%` }} /></td>
                  <td className={td}>{fmt.dist(r.distanceKm)}</td>
                  <td className={td}>{fmtClock(r.durationS)}</td>
                  {hasThr && <td className={td}>{cell(r.bands.atS, runFilters.thr(r), "thr")}</td>}
                  {hasThr && <td className={td}>{cell(r.bands.overS, false, "thr")}</td>}
                  {hasTarget && <td className={td}>{cell(r.bands.targetS, runFilters.mp(r), "mp")}</td>}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </Card>
  );
}
