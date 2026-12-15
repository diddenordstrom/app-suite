import type { ReactNode } from "react";
import { cn } from "./ui";
import { t } from "./i18n";

/**
 * How numbers against a plan read everywhere (decision "Numbers: done against the plan so far"):
 * the big figure is done against what the plan asked for up to now, the line under it the whole
 * period, and the bar shows all three: fill done, tick so far, full width the total.
 * Status is an icon only: green check, yellow arrow; never red.
 */
export type Mark = "ok" | "low" | "high" | null;

/** Behind or ahead once the gap passes 10 % of what was due; a check only once the period is over. */
export function markOf(done: number, soFar: number, finished: boolean): Mark {
  if (soFar <= 0) return null;
  const r = done / soFar;
  if (r < 0.9) return "low";
  if (finished) return r > 1.1 ? "high" : "ok";
  return null;
}

export function MarkIcon({ mark, className }: { mark: Mark; className?: string }) {
  if (!mark) return null;
  return (
    <span className={cn(mark === "ok" ? "text-success" : "text-warning", className)} role="img"
      aria-label={t(`num.mark.${mark}`)}>{mark === "ok" ? "✓" : mark === "low" ? "↓" : "↑"}</span>
  );
}

/** A bar: fill is done, the tick is the plan so far, the full width the whole period. */
export function SoFarBar({ done, soFar, total, color, className }: { done: number; soFar: number; total: number; color?: string; className?: string }) {
  const max = Math.max(total, done, 1);
  return (
    <span aria-hidden className={cn("relative block h-1.5 rounded-full bg-muted", className)}>
      {done > 0 && <span className="absolute inset-y-0 left-0 rounded-full bg-primary" style={{ width: `${Math.min(100, (done / max) * 100)}%`, background: color }} />}
      {total > 0 && <span className="absolute -inset-y-[3px] w-0.5 rounded-full bg-foreground" style={{ left: `min(${(soFar / max) * 100}%, calc(100% - 2px))` }} />}
    </span>
  );
}

/** A tile: label, done / so far, the bar, and the whole period under it. */
export function ProgressStat({ label, done, soFar, total, unit, totalText, finished, color, fmt = String }: {
  label: string; done: number; soFar: number; total: number; unit?: string; totalText: ReactNode; finished: boolean; color?: string; fmt?: (n: number) => string;
}) {
  const mark = markOf(done, finished ? total : soFar, finished);
  const of = finished ? total : soFar;
  return (
    <div className="rounded-xl bg-card px-3.5 py-3">
      <dt className="text-xs text-muted-foreground">{label}</dt>
      <dd className="mt-0.5 tabular-nums">
        <span className="text-xl font-bold">{fmt(done)}</span>
        <span className="text-sm font-medium text-muted-foreground"> / {fmt(of)}{unit && ` ${unit}`}</span>
        <SoFarBar done={done} soFar={of} total={total} color={color} className="my-2" />
        <span className="flex items-center gap-1 text-xs text-muted-foreground"><MarkIcon mark={mark} />{totalText}</span>
      </dd>
    </div>
  );
}

/** A plain tile in the same grid, for numbers that are not progress toward a plan. */
export function PlainStat({ label, value, sub, mark }: { label: string; value: ReactNode; sub?: ReactNode; mark?: Mark }) {
  return (
    <div className="rounded-xl bg-card px-3.5 py-3">
      <dt className="text-xs text-muted-foreground">{label}</dt>
      <dd className="mt-0.5 tabular-nums">
        <span className="text-xl font-bold">{value}</span>
        {sub && <span className="mt-1 flex items-center gap-1 text-xs text-muted-foreground"><MarkIcon mark={mark ?? null} />{sub}</span>}
      </dd>
    </div>
  );
}

/** The verdict card shared by the pass sheet, a block and a month: a coloured head and a line or two. */
export function VerdictCard({ head, tone, children }: { head: string; tone: "success" | "warning" | "muted"; children?: ReactNode }) {
  return (
    <section className="rounded-xl bg-card px-4 py-3.5">
      <h3 className={cn("text-sm font-semibold", tone === "success" ? "text-success" : tone === "warning" ? "text-warning" : "text-muted-foreground")}>{head}</h3>
      {children && <div className="mt-1 text-[15px] leading-[22px]">{children}</div>}
    </section>
  );
}
