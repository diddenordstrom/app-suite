/**
 * Utveckling's Ramp, Variation i veckan and Fördelning cards (docs/decisions/fartlek-ramp-monotony.md). The same
 * card as Statistik's: ⓘ top right, a tap lifts it, the explanation lives in `info` under the chart when lifted.
 */
import { useState, type ReactNode } from "react";
import { ChartCard, SegmentedControl, cn, niceTicks, useWidth, type ChartHeadline } from "./ui";
import { locale, t, WEEKDAY_SHORT } from "./i18n";
import type { TrendsData } from "./types";
import { fmtNum } from "@/shared/format";
import { distributionOf } from "@/shared/distribution";
import { isoWeek, toDate, weekday, type ISODate } from "@/shared/dates";

const num = (v: number, d = 1) => fmtNum(v, d, d, locale);
const signed = (v: number, d = 1) => {
  const s = num(Math.abs(v), d);
  return Number(s.replace(",", ".")) === 0 ? num(0, d) : `${v > 0 ? "+" : "−"}${s}`;
};
const AXIS = "var(--muted-foreground)";
const GRID = "var(--border)";

interface SBar {
  key: string;
  label: string;
  value: number;
  /** Fill colour (a token); the bar is an outline only when `planned`. */
  color: string;
  planned?: boolean;
  /** Now: a signature ring around the bar, never a fill. */
  ring?: boolean;
  tip: ReactNode;
}

/**
 * Bars on one scale, around a zero line when `signed`; planned bars are dashed outlines, the current one has a
 * ring, and an optional quiet dashed reference line. Values over `cap` are drawn to the top (the tip has the number).
 */
function WeekBars({ bars, height, yFormat, aria, signedAxis = false, cap, refLine, legend }: {
  bars: SBar[];
  height: number;
  yFormat: (v: number) => string;
  aria: string;
  signedAxis?: boolean;
  cap?: number;
  refLine?: { y: number; label: string };
  legend?: { label: string; color: string; dashed?: boolean; ring?: boolean }[];
}) {
  const [ref, width] = useWidth<HTMLDivElement>();
  const [hover, setHover] = useState<number | null>(null);
  const m = { l: 34, r: 8, t: 8, b: 20 };
  const vals = bars.map((b) => (cap != null ? Math.min(b.value, cap) : b.value));
  const lo = signedAxis ? Math.min(0, ...vals) : 0;
  const hi = Math.max(signedAxis ? 0 : 1, ...vals, refLine?.y ?? 0);
  const ticks = niceTicks(lo, hi === lo ? lo + 1 : hi, 4);
  const min = Math.min(lo, ticks[0]!), max = Math.max(hi, ticks.at(-1)!);
  const iw = Math.max(width - m.l - m.r, 10), ih = height - m.t - m.b;
  const slot = iw / Math.max(bars.length, 1);
  const bw = Math.max(Math.min(slot - 4, 24), 2);
  const sy = (v: number) => m.t + ih - ((v - min) / (max - min || 1)) * ih;
  const zero = sy(0);
  const every = Math.ceil(bars.length / Math.max(Math.floor(iw / 40), 1));
  return (
    <div>
      {legend && (
        <div className="mb-2 flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted-foreground">
          {legend.map((l) => (
            <span key={l.label} className="inline-flex items-center gap-1.5">
              <span className="inline-block size-2.5 rounded-sm" style={{ background: l.dashed || l.ring ? "none" : l.color, border: l.dashed || l.ring ? `1.5px ${l.dashed ? "dashed" : "solid"} ${l.color}` : undefined }} />{l.label}
            </span>
          ))}
        </div>
      )}
      <div ref={ref} className="relative w-full" style={{ height }}>
        {width > 0 && (
          <svg data-scrub width={width} height={height} role="img" aria-label={aria} onPointerLeave={() => setHover(null)} className="touch-pan-y select-none">
            {ticks.map((v) => (
              <g key={v}>
                <line x1={m.l} x2={width - m.r} y1={sy(v)} y2={sy(v)} stroke={v === 0 && signedAxis ? AXIS : GRID} strokeWidth={v === 0 && signedAxis ? 1.25 : 1} />
                <text x={m.l - 6} y={sy(v)} textAnchor="end" dominantBaseline="middle" fontSize={11} fill={AXIS}>{yFormat(v)}</text>
              </g>
            ))}
            {refLine && (
              <g>
                <line x1={m.l} x2={width - m.r} y1={sy(refLine.y)} y2={sy(refLine.y)} stroke={AXIS} strokeDasharray="4 3" />
                <text x={m.l + 4} y={sy(refLine.y) + 12} textAnchor="start" fontSize={11} fill={AXIS}>{refLine.label}</text>
              </g>
            )}
            {bars.map((b, i) => {
              const cx = m.l + slot * i + slot / 2;
              const v = vals[i]!;
              const y1 = sy(Math.max(v, 0)), y2 = sy(Math.min(v, 0));
              const top = Math.min(y1, y2), h = Math.max(Math.abs(y2 - y1), v === 0 ? 0 : 2);
              const dim = hover != null && hover !== i ? 0.55 : 1;
              return (
                <g key={b.key} onPointerEnter={() => setHover(i)}>
                  <rect x={m.l + slot * i} y={m.t} width={slot} height={ih} fill="transparent" />
                  {b.ring && <rect x={cx - bw / 2 - 3} y={m.t - 2} width={bw + 6} height={ih + 4} rx={5} fill="none" stroke="var(--signature)" strokeWidth={1.5} />}
                  {h > 0 && (b.planned
                    ? <rect x={cx - bw / 2} y={top} width={bw} height={h} rx={3} fill="none" stroke={b.color} strokeWidth={1.5} strokeDasharray="3 2" opacity={dim} />
                    : <rect x={cx - bw / 2} y={top} width={bw} height={h} rx={3} fill={b.color} opacity={dim} />)}
                  {i % every === 0 && <text x={cx} y={height - 5} fontSize={11} fill={AXIS} textAnchor="middle">{b.label}</text>}
                </g>
              );
            })}
            {!signedAxis && <line x1={m.l} x2={width - m.r} y1={zero} y2={zero} stroke={AXIS} strokeWidth={1} />}
          </svg>
        )}
        {hover != null && width > 0 && (
          <div className="pointer-events-none absolute top-2 z-10 min-w-36 rounded-md border border-border bg-card px-2.5 py-1.5 text-xs shadow-md"
            style={{ left: Math.min(Math.max(m.l + slot * hover + slot / 2 + 12, 0), Math.max(width - 190, 0)) }}>
            {bars[hover]!.tip}
          </div>
        )}
      </div>
    </div>
  );
}

const week = (d: ISODate) => isoWeek(d);

// ---- Ramp ------------------------------------------------------------------------------------

export function RampCard({ data }: { data: TrendsData }) {
  const { ramp, mean, ctlNow } = data.rhythm;
  if (ramp.filter((w) => !w.planned).length < 2) return null;
  const headline: ChartHeadline | undefined = mean ? {
    value: signed(mean.mean),
    label: mean.pct != null ? t("rhythm.ramp.label", { pct: signed(mean.pct) }) : t("rhythm.ramp.labelNoPct"),
  } : undefined;
  const bars: SBar[] = ramp.map((w) => ({
    key: w.weekStart, label: `${week(w.weekStart)}`, value: w.ramp,
    // Lighter weeks are the ones that dipped; the plan's own lighter weeks are not stored per week.
    color: w.ramp < 0 ? "var(--phase-recovery)" : "var(--metric-fitness)",
    planned: w.planned, ring: w.current,
    tip: <>
      <div className="font-medium">{t("rhythm.ramp.tip", { week: week(w.weekStart), ramp: signed(w.ramp) })}</div>
      <div className="text-muted-foreground">{t("rhythm.ramp.tipFit", { ctl: num(w.ctlEnd) })}{w.planned ? ` · ${t("rhythm.ramp.tipPlanned")}` : w.current && !w.complete ? ` · ${t("rhythm.ramp.tipSoFar")}` : ""}</div>
    </>,
  }));
  const done = ramp.filter((w) => !w.planned);
  const own = mean ? t("rhythm.ramp.info.own", { mean: signed(mean.mean), pct: mean.pct != null ? signed(mean.pct) : "–", ctl: Math.round(ctlNow) }) : null;
  const info = (
    <div className="flex flex-col gap-2">
      <p>{t("rhythm.ramp.info.what")}</p>
      <p>{t("rhythm.ramp.info.form")}</p>
      <p>{t("rhythm.ramp.info.tp")}</p>
      {own && <p className="font-medium">{own}</p>}
    </div>
  );
  return (
    <ChartCard data-tour="trends-ramp" title={t("rhythm.ramp.title")} sub={t("rhythm.ramp.sub")} info={info} headline={headline}>
      <WeekBars bars={bars} height={170} signedAxis yFormat={(v) => signed(v, 0)}
        aria={t("rhythm.ramp.aria", { n: done.length, up: done.filter((w) => w.ramp >= 0).length, down: done.filter((w) => w.ramp < 0).length })}
        legend={[
          { label: t("rhythm.ramp.build"), color: "var(--metric-fitness)" },
          { label: t("rhythm.ramp.lighter"), color: "var(--phase-recovery)" },
          ...(ramp.some((w) => w.planned) ? [{ label: t("rhythm.ramp.planned"), color: "var(--metric-fitness)", dashed: true }] : []),
          { label: t("rhythm.ramp.now"), color: "var(--signature)", ring: true },
        ]} />
    </ChartCard>
  );
}

// ---- Variation i veckan ------------------------------------------------------------------------

/** Foster's 2,0, drawn as a quiet reference line and never as a limit. */
const FOSTER = 2;
/** Bars past this are drawn to the top; the tip has the number. */
const MONO_CAP = 4;

function DayBars({ week: w }: { week: TrendsData["rhythm"]["weeks"][number] }) {
  const max = Math.max(1, ...w.loads.map((l) => l ?? 0));
  const names = w.loads.map((_, i) => WEEKDAY_SHORT[(weekday(w.weekStart) + i) % 7]!);
  const aria = t("rhythm.mono.dailyAria", { days: w.loads.map((l, i) => `${names[i]} ${l == null ? "–" : Math.round(l)}`).join(", ") });
  return (
    <div>
      <div className="mb-1 text-xs text-muted-foreground">{t("rhythm.mono.daily")}</div>
      <div role="img" aria-label={aria} className="flex h-12 items-end gap-1.5">
        {w.loads.map((l, i) => (
          <div key={i} className="flex h-full min-w-0 flex-1 flex-col items-center justify-end gap-0.5">
            <div className={cn("w-full max-w-6 rounded-[3px]", l == null && "border border-dashed border-border")}
              style={{ height: l == null ? 3 : Math.max(l > 0 ? 3 : 1, (l / max) * 34), background: l == null ? undefined : l > 0 ? "var(--metric-cost)" : "var(--border)" }} />
            <span aria-hidden className="text-[10px] leading-none text-muted-foreground">{names[i]!.slice(0, 2)}</span>
          </div>
        ))}
      </div>
    </div>
  );
}

export function MonotonyCard({ data }: { data: TrendsData }) {
  const weeks = data.rhythm.weeks;
  // The running week once it has enough days to say something, else the last full one.
  const cur = weeks.at(-1);
  const shown = cur && cur.monotony != null ? cur : [...weeks].reverse().find((w) => w.complete && w.monotony != null);
  if (!shown || weeks.every((w) => w.monotony == null)) return null;
  const ring = weeks.at(-1)!.weekStart;
  const bars: SBar[] = weeks.map((w) => ({
    key: w.weekStart, label: `${week(w.weekStart)}`, value: w.monotony ?? 0, color: "var(--metric-cost)", ring: w.weekStart === ring,
    tip: w.monotony == null
      ? <div className="font-medium">{t("rhythm.mono.tipNone", { week: week(w.weekStart) })}</div>
      : <div className="font-medium">{t("rhythm.mono.tip", { week: week(w.weekStart), mono: num(w.monotony), strain: Math.round(w.strain ?? 0) })}</div>,
  }));
  const big = (v: string, label: string) => (
    <span className="inline-flex flex-col"><span>{v}</span><span className="font-sans text-xs font-normal text-muted-foreground">{label}</span></span>
  );
  const headline: ChartHeadline = {
    label: shown === cur ? t("rhythm.mono.soFar") : t("rhythm.mono.last"),
    value: <span className="flex items-end gap-8">{big(num(shown.monotony!), t("rhythm.mono.monotony"))}{big(`${Math.round(shown.strain ?? 0)}`, t("rhythm.mono.strain"))}</span>,
  };
  const mono = num(shown.monotony!);
  const info = (
    <div className="flex flex-col gap-2">
      <p>{t("rhythm.mono.info.calc")}</p>
      <p className="font-medium">{t("rhythm.mono.info.own", { mean: Math.round(shown.mean), sd: Math.round(shown.sd), mono, total: Math.round(shown.total), strain: Math.round(shown.strain ?? 0) })}</p>
      <p>{t("rhythm.mono.info.shape")}</p>
      <p>{t("rhythm.mono.info.foster")}</p>
    </div>
  );
  return (
    <ChartCard data-tour="trends-monotony" title={t("rhythm.mono.title")} sub={t("rhythm.mono.sub")} info={info} headline={headline}>
      <div className="flex flex-col gap-4">
        {cur && <DayBars week={cur} />}
        <WeekBars bars={bars} height={150} cap={MONO_CAP} yFormat={(v) => num(v, 1)} refLine={{ y: FOSTER, label: t("rhythm.mono.ref") }}
          aria={t("rhythm.mono.aria", { n: weeks.length })}
          legend={[{ label: t("rhythm.mono.monotony"), color: "var(--metric-cost)" }, { label: t("rhythm.mono.now"), color: "var(--signature)", ring: true }]} />
      </div>
    </ChartCard>
  );
}

// ---- Fördelning --------------------------------------------------------------------------------

const KIND_TONE = "text-foreground";

type DistSource = "hr" | "pace" | "power";

export function DistributionCard({ data }: { data: TrendsData }) {
  const [picked, setSource] = useState<DistSource>("hr");
  const secs = { hr: data.zoneSecs, pace: data.paceZoneSecs, power: data.powerZoneSecs };
  // Tempo and Effekt show only when they have time in the range; a source that empties falls back to heart rate.
  const sources = (["hr", "pace", "power"] as const).filter((k) => k === "hr" || (secs[k]?.some((v) => v > 0) ?? false));
  const source: DistSource = sources.includes(picked) ? picked : "hr";
  const dist = distributionOf(secs[source] ?? data.zoneSecs);
  if (!dist) return null;
  const pct = (v: number) => Math.round(v * 100);
  const parts = [
    { key: "easy", label: t("stats.intensity.low"), color: "var(--seq-1)", v: dist.easy },
    { key: "mid", label: t("stats.intensity.mid"), color: "var(--seq-2)", v: dist.mid },
    { key: "hard", label: t("stats.intensity.high"), color: "var(--seq-3)", v: dist.hard },
  ];
  const pi = dist.pi != null ? num(dist.pi) : null;
  const info = (
    <div className="flex flex-col gap-2">
      <p>{t(`rhythm.dist.info.zones.${source}`)}</p>
      <p>{t("rhythm.dist.info.kinds")}</p>
      <p className="font-medium">{t("rhythm.dist.info.own", { easy: pct(dist.easy), mid: pct(dist.mid), hard: pct(dist.hard), pi: pi ? t("rhythm.dist.info.piOwn", { pi }) : t("rhythm.dist.info.piNone") })}</p>
      <p>{t("rhythm.dist.info.both")}</p>
    </div>
  );
  const from = toDate(data.from).toLocaleDateString(locale, { day: "numeric", month: "short", timeZone: "UTC" });
  return (
    <ChartCard data-tour="trends-distribution" title={t("rhythm.dist.title")} sub={t(`rhythm.dist.sub.${source}`, { date: from })} info={info}
      headline={{ value: pi ?? "–", label: t("rhythm.dist.pi") }}>
      <div className="flex flex-col gap-3">
        {sources.length > 1 && (
          <SegmentedControl aria-label={t("rhythm.dist.source")} className="w-full" value={source} onChange={setSource}
            options={sources.map((k) => ({ value: k, label: t(`rhythm.dist.src.${k}`) }))} />
        )}
        <p className={cn("font-display text-2xl leading-tight italic", KIND_TONE)}>{t(`rhythm.dist.v.${dist.kind}`)}</p>
        <div role="img" aria-label={t("rhythm.dist.aria", { easy: pct(dist.easy), mid: pct(dist.mid), hard: pct(dist.hard) })} className="flex h-3 gap-0.5 overflow-hidden rounded-full">
          {parts.map((p) => <div key={p.key} style={{ width: `${p.v * 100}%`, background: p.color, minWidth: p.v > 0 ? 2 : 0 }} />)}
        </div>
        <div className="grid grid-cols-3 gap-2">
          {parts.map((p) => (
            <div key={p.key} className="min-w-0 rounded-lg border border-border px-3 py-2">
              <div className="flex items-center gap-1.5 truncate text-xs text-muted-foreground"><span className="size-2.5 shrink-0 rounded-[3px]" style={{ background: p.color }} />{p.label}</div>
              <div className="text-lg font-semibold tabular-nums">{pct(p.v)} %</div>
            </div>
          ))}
        </div>
        {dist.pi == null && <p className="text-xs text-muted-foreground">{t("rhythm.dist.noPi")}</p>}
      </div>
    </ChartCard>
  );
}
