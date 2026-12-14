/**
 * Statistik's "Km per vecka" (docs/decisions/fartlek-period-stats.md): done km per week with the plan as
 * a dashed outline behind it, the week in progress as done-so-far plus the rest of its plan dashed, planned weeks ahead as
 * dashed bars, a ▲ where the plan grows faster than the ramp rule, and the blocks as a strip under the
 * week labels. Weeks inside the chosen period carry the signature colour, the weeks around it are muted.
 */
import { useState } from "react";
import { cn, niceTicks, useWidth } from "./ui";
import { useFmt } from "./prefs";
import { t } from "./i18n";
import { fmtDay } from "./bits";
import { addDays, daysBetween, type ISODate } from "@/shared/dates";
import type { Period, StatsWeek } from "@/shared/periodstats";

const AXIS = "var(--muted-foreground)";
const DONE = "var(--signature)";
const CONTEXT = "var(--muted-foreground)";
const M = { l: 32, r: 6, t: 16, b: 20 };

export interface ChartBlock { id: number; name: string; startWeek: ISODate; weeks: number; ongoing: boolean; known: boolean }

export function KmWeeksChart({ weeks, period, blocks, height = 200, onBlock }: {
  weeks: StatsWeek[];
  period: Period;
  blocks: ChartBlock[];
  height?: number;
  onBlock?: (id: number) => void;
}) {
  const fmt = useFmt();
  const [ref, width] = useWidth<HTMLDivElement>();
  const [hover, setHover] = useState<number | null>(null);
  const n = weeks.length;
  if (!n) return null;
  const inPeriod = (w: StatsWeek) => w.weekStart <= period.to && addDays(w.weekStart, 6) >= period.from;
  const max = Math.max(1, ...weeks.map((w) => Math.max(fmt.distNum(w.km), fmt.distNum(w.plannedKm ?? 0))));
  const ticks = niceTicks(0, max);
  const top = Math.max(max, ticks.at(-1)!);
  const iw = Math.max(width - M.l - M.r, 10), ih = height - M.t - M.b;
  const slot = iw / n;
  const bw = Math.max(Math.min(slot * 0.62, 26), 3);
  const sy = (v: number) => M.t + ih - (v / top) * ih;
  const every = Math.ceil(n / Math.max(Math.floor(iw / 34), 1));
  const cols = { gridTemplateColumns: `repeat(${n}, minmax(0, 1fr))`, paddingLeft: M.l, paddingRight: M.r };
  const first = weeks[0]!.weekStart;
  const blockCols = blocks.map((b) => {
    const start = Math.round(daysBetween(first, b.startWeek) / 7);
    const s = Math.max(0, start), e = Math.min(n - 1, start + b.weeks - 1);
    return e < s ? null : { ...b, col: `${s + 1} / span ${e - s + 1}` };
  }).filter((b) => !!b);
  const h = hover != null ? weeks[hover] : null;

  return (
    <div className="flex flex-col gap-1">
      <div ref={ref} className="relative w-full" style={{ height }}>
        {width > 0 && (
          <svg width={width} height={height} onPointerLeave={() => setHover(null)} role="img" aria-label={t("stats.weeks.title")} className="touch-pan-y select-none">
            {ticks.map((v) => (
              <g key={v}>
                <line x1={M.l} x2={width - M.r} y1={sy(v)} y2={sy(v)} stroke="var(--border)" />
                <text x={M.l - 6} y={sy(v)} textAnchor="end" dominantBaseline="middle" fontSize={11} fill={AXIS}>{v}</text>
              </g>
            ))}
            {weeks.map((w, i) => {
              const cx = M.l + slot * i + slot / 2, x = cx - bw / 2;
              const km = fmt.distNum(w.km), plan = w.plannedKm != null ? fmt.distNum(w.plannedKm) : null;
              const fill = inPeriod(w) || w.current ? DONE : CONTEXT;
              const yKm = sy(km), base = M.t + ih;
              const dim = hover != null && hover !== i ? 0.55 : 1;
              const rest = plan != null && plan > km;
              return (
                <g key={w.weekStart} onPointerEnter={() => setHover(i)} onClick={() => setHover(i)} opacity={dim}>
                  <rect x={M.l + slot * i} y={M.t} width={slot} height={ih} fill="transparent" />
                  {/* Planned is dashed, done is filled, as everywhere in Fartlek (docs/decisions/fartlek-chart-roles.md):
                      a done week's plan is a quiet dashed outline behind its bar. */}
                  {!w.future && !w.current && plan != null && plan > 0 && (
                    <rect x={x + 0.75} y={sy(plan)} width={bw - 1.5} height={Math.max(base - sy(plan), 0)} rx={Math.min(3, bw / 2)}
                      fill="none" stroke="var(--muted-foreground)" strokeWidth={1.5} strokeDasharray="3 2" />
                  )}
                  {!w.future && km > 0 && <rect x={x} y={yKm} width={bw} height={Math.max(base - yKm, 2)} rx={Math.min(3, bw / 2)} fill={fill} />}
                  {(w.future || w.current) && rest && (
                    <rect x={x + 0.75} y={sy(plan)} width={bw - 1.5} height={Math.max((w.current ? yKm : base) - sy(plan), 0)} rx={Math.min(3, bw / 2)}
                      fill="none" stroke={DONE} strokeWidth={1.5} strokeDasharray="3 2" />
                  )}
                  {w.overCap != null && plan != null && (
                    <text x={cx} y={sy(Math.max(plan, km)) - 4} textAnchor="middle" fontSize={11} fill="var(--warning)" aria-hidden>▲</text>
                  )}
                  {i % every === 0 && (
                    <text x={cx} y={height - 5} fontSize={11} textAnchor="middle" fill={w.current ? "var(--foreground)" : AXIS} fontWeight={w.current ? 600 : undefined}>
                      {t("plan.weekShort", { week: w.week })}
                    </text>
                  )}
                </g>
              );
            })}
          </svg>
        )}
        {h && hover != null && width > 0 && (
          <div className="pointer-events-none absolute top-0 z-10 min-w-36 rounded-md border border-border bg-card px-2.5 py-1.5 text-xs shadow-md"
            style={{ left: Math.min(Math.max(M.l + slot * hover + slot / 2 + 10, 0), Math.max(width - 170, 0)) }}>
            <div className="font-medium">{t("plan.weekOf", { week: h.week })} · {fmtDay(h.weekStart, { day: "numeric", month: "short" })}</div>
            {!h.future && <div>{t("stats.weeks.tipDone", { km: fmt.dist(h.km) })}</div>}
            {h.plannedKm != null && <div className="text-muted-foreground">{t("stats.weeks.tipPlan", { km: fmt.dist(h.plannedKm) })}</div>}
            {h.longestKm > 0 && <div className="text-muted-foreground">{t("stats.weeks.tipLongest", { km: fmt.dist(h.longestKm) })}</div>}
            {h.overCap != null && <div className="text-warning">▲ {t("stats.weeks.tipCap", { km: fmt.dist(h.overCap) })}</div>}
          </div>
        )}
      </div>
      {blockCols.length > 0 && (
        <div className="grid gap-px" style={cols}>
          {blockCols.map((b) => (
            <button key={b.id} type="button" disabled={!b.known || !onBlock} style={{ gridColumn: b.col }} onClick={() => onBlock?.(b.id)}
              title={b.name}
              className={cn("truncate border-t-2 pt-[3px] text-left text-[11px] disabled:cursor-default",
                b.ongoing ? "border-signature font-medium text-signature-foreground" : "border-border text-muted-foreground enabled:hover:border-ring enabled:hover:text-foreground")}>
              {b.ongoing ? t("stats.blockOngoing", { name: b.name }) : b.name}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

/** The chart's legend: only the marks it actually draws. */
export function KmWeeksLegend({ weeks, period }: { weeks: StatsWeek[]; period: Period }) {
  const inPeriod = (w: StatsWeek) => w.weekStart <= period.to && addDays(w.weekStart, 6) >= period.from;
  const items = [
    { key: "done", show: true, mark: <span className="inline-block size-2.5 rounded-sm" style={{ background: DONE }} />, label: t("stats.weeks.done") },
    { key: "context", show: weeks.some((w) => !inPeriod(w) && !w.future && !w.current), mark: <span className="inline-block size-2.5 rounded-sm" style={{ background: CONTEXT }} />, label: t("stats.weeks.context") },
    { key: "plan", show: weeks.some((w) => !w.future && !w.current && w.plannedKm), mark: <span className="inline-block h-2.5 w-2.5 rounded-sm border-[1.5px] border-dashed border-muted-foreground" />, label: t("stats.weeks.plan") },
    { key: "ahead", show: weeks.some((w) => (w.future || w.current) && (w.plannedKm ?? 0) > w.km), mark: <span className="inline-block h-2.5 w-2.5 rounded-sm border-[1.5px] border-dashed border-signature" />, label: t("stats.weeks.ahead") },
    { key: "ramp", show: weeks.some((w) => w.overCap != null), mark: <span className="text-warning">▲</span>, label: t("stats.weeks.rampLegend") },
  ];
  return (
    <div className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted-foreground">
      {items.filter((i) => i.show).map((i) => <span key={i.key} className="inline-flex items-center gap-1.5">{i.mark}{i.label}</span>)}
    </div>
  );
}
