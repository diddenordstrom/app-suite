import { useId, useRef, useState, type KeyboardEvent, type PointerEvent, type ReactNode } from "react";
import { chartScale, nearestIndex, pointX, pointY } from "../statsFormat";

export interface ChartPoint {
  key: string;
  value: number;
  /** What the callout says when this point is tapped. */
  tip: { value: string; meta: string };
}

interface Props {
  points: ChartPoint[];
  /** The gang's figure for the same game and period: a dashed line. */
  reference: number | null;
  referenceLabel: string;
  /** The player's name for the legend. */
  seriesLabel: string;
  /** Gridline step and the lowest value the axis may reach. */
  step: number;
  floor?: number;
  /** Gridline labels. */
  axisFmt: (n: number) => string;
  firstDate: string;
  lastDate: string;
  label: string;
  /** Shown in the callout's place while nothing is selected. */
  idle: ReactNode;
}

const W = 326;
const LEFT = 34;
const RIGHT = 318;
const TOP = 12;
const BOTTOM = 148;

/**
 * Value per match as a brass line with the gang's figure dashed behind it. Plain SVG; tapping or dragging
 * snaps to the nearest match and shows it in the callout above (arrow keys do the same). Points are equally
 * spaced in time order, so matches played on one day do not pile up.
 */
export function StatChart({ points, reference, referenceLabel, seriesLabel, step, floor, axisFmt, firstDate, lastDate, label, idle }: Props) {
  const [sel, setSel] = useState<number | null>(null);
  const svg = useRef<SVGSVGElement>(null);
  const id = useId();
  const n = points.length;
  const values = points.map((p) => p.value);
  const { lo, hi, ticks } = chartScale(reference ? [...values, reference] : values, step, floor);
  const xs = points.map((_, i) => pointX(i, n, LEFT, RIGHT));
  const y = (v: number) => pointY(v, lo, hi, TOP, BOTTOM);
  const line = points.map((p, i) => `${i ? "L" : "M"}${xs[i].toFixed(1)} ${y(p.value).toFixed(1)}`).join(" ");
  const selected = sel !== null && sel < n ? sel : null;
  const tip = selected !== null ? points[selected].tip : null;
  const refY = reference ? y(reference) : 0;

  function pick(e: PointerEvent<SVGSVGElement>) {
    const r = svg.current?.getBoundingClientRect();
    if (!r?.width) return;
    const i = nearestIndex(xs, ((e.clientX - r.left) / r.width) * W);
    if (i >= 0) setSel(i);
  }

  function key(e: KeyboardEvent<SVGSVGElement>) {
    if (e.key === "Escape") return setSel(null);
    const d = e.key === "ArrowLeft" ? -1 : e.key === "ArrowRight" ? 1 : 0;
    if (!d) return;
    e.preventDefault();
    setSel(Math.min(n - 1, Math.max(0, (selected ?? (d > 0 ? -1 : n)) + d)));
  }

  return (
    <div className="flex flex-col gap-1.5">
      <div className="flex flex-wrap items-center gap-x-4 gap-y-0.5 text-xs text-muted-foreground" aria-hidden="true">
        <span className="inline-flex items-center gap-1.5"><svg width="18" height="4" aria-hidden="true"><line x1="1" x2="17" y1="2" y2="2" stroke="var(--signature)" strokeWidth="2" strokeLinecap="round" /></svg>{seriesLabel}</span>
        {reference ? <span className="inline-flex items-center gap-1.5"><svg width="18" height="4" aria-hidden="true"><line x1="0" x2="18" y1="2" y2="2" stroke="var(--muted-foreground)" strokeWidth="1.5" strokeDasharray="4 3" /></svg>{referenceLabel}</span> : null}
      </div>
      <div className="flex min-h-10 items-center" aria-live="polite">
        {tip ? (
          <div className="rounded-[10px] bg-foreground px-2.5 py-1 text-[13px] leading-4 text-background"><b className="tabular-nums">{tip.value}</b> · {tip.meta}</div>
        ) : (
          <div className="text-[13px] text-muted-foreground">{idle}</div>
        )}
      </div>
      <svg
        ref={svg}
        viewBox={`0 0 ${W} 170`}
        className="block w-full touch-pan-y select-none rounded-md outline-none focus-visible:ring-2 focus-visible:ring-ring"
        role="img"
        aria-label={label}
        aria-describedby={id}
        tabIndex={0}
        onPointerDown={pick}
        onPointerMove={(e) => { if (e.pointerType === "mouse" || e.buttons) pick(e); }}
        onPointerLeave={(e) => { if (e.pointerType === "mouse") setSel(null); }}
        onKeyDown={key}
      >
        <desc id={id}>{label}</desc>
        {ticks.map((v) => (
          <g key={v}>
            <line x1={LEFT} x2={W} y1={y(v)} y2={y(v)} stroke="var(--border)" strokeWidth={1} />
            <text x={0} y={y(v)} dominantBaseline="central" fontSize={10} fill="var(--muted-foreground)">{axisFmt(v)}</text>
          </g>
        ))}
        {reference ? <line x1={LEFT} x2={W} y1={refY} y2={refY} stroke="var(--muted-foreground)" strokeWidth={1.5} strokeDasharray="4 4" /> : null}
        {n > 1 && <path d={line} fill="none" stroke="var(--signature)" strokeWidth={2} strokeLinejoin="round" strokeLinecap="round" />}
        {selected !== null && <line x1={xs[selected]} x2={xs[selected]} y1={TOP - 4} y2={BOTTOM} stroke="var(--muted-foreground)" strokeWidth={1} />}
        {points.map((p, i) => {
          const r = selected === i ? 6 : n <= 24 || i === n - 1 ? 4 : 0;
          return r ? <circle key={p.key} cx={xs[i]} cy={y(p.value)} r={r} fill="var(--signature)" stroke="var(--card)" strokeWidth={2} /> : null;
        })}
        <text x={LEFT} y={166} fontSize={10} fill="var(--muted-foreground)">{firstDate}</text>
        <text x={RIGHT + 4} y={166} textAnchor="end" fontSize={10} fill="var(--muted-foreground)">{lastDate}</text>
      </svg>
    </div>
  );
}
