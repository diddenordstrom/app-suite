import { useEffect, useMemo, useState, type PointerEvent } from "react";
import { niceTicks } from "@homelab/ui";
import { fmtDuration, fmtNum } from "../shared/format";
import type { Discipline } from "../shared/types";
import type { ActivityDetail } from "./types";
import { locale, t } from "./i18n";
import { useFmt } from "./prefs";

/*
 * The activity's curves as stacked panels on one time axis (docs/decisions/fartlek-structured-workouts.md):
 * pace with elevation shaded behind it (elevation is what explains a slow stretch), heart rate, and
 * cadence. A ride has watts first and speed for pace; a swim has heart rate and strokes, its pace being in the chart of its
 * lengths. Each panel stays readable on its own; one crosshair runs through all of them, and the line
 * above reads out every value at that moment. The time axis can be zoomed (drag a stretch with the
 * mouse, or use the buttons, which also work on touch); each panel then rescales to what is in view,
 * so a stride or the last kilometres of a marathon fill the panel instead of a sliver of it.
 */

type Point = ActivityDetail["series"][number];
type Key = "pace" | "watts" | "speed" | "res" | "hr" | "cad";

/** Shortest stretch the zoom can show, in seconds. */
const MIN_SPAN = 20;
const ZOOM_BTN = "inline-flex h-7 min-w-7 items-center justify-center rounded-md border border-border px-1 text-xs text-muted-foreground hover:text-foreground disabled:opacity-40 disabled:hover:text-muted-foreground";
const H = 100; // viewBox height of every panel; the box itself sets the drawn height
/** Label column beside each panel: narrower on phones. */
const COLS = "grid grid-cols-[3.25rem_minmax(0,1fr)] sm:grid-cols-[4.5rem_minmax(0,1fr)]";

interface Panel { key: Key; label: string; color: string; height: number; invert: boolean; top: string; bottom: string; d: string; area: string | null; targets: { x: number; w: number; y: number; h: number }[] }

/** A planned step's time span (activity seconds) and, when it is judged on pace, its target (s/km). */
export interface CurveBand { from: number; to: number; pace: [number, number] | null; /** The same for a ride judged on watts. */ watts?: [number, number] | null; /** A stretch the runner came to look at (a best effort), stronger than a step's shading. */ highlight?: boolean }

/** Domain from the 2nd to 98th percentile, padded, so one GPS spike doesn't flatten the curve. */
function domain(vals: number[], pad = 0.08): [number, number] {
  const s = [...vals].sort((a, b) => a - b);
  let lo = s[Math.floor(s.length * 0.02)], hi = s[Math.min(s.length - 1, Math.ceil(s.length * 0.98) - 1)];
  if (hi - lo < 1) { lo -= 1; hi += 1; }
  const p = (hi - lo) * pad;
  return [lo - p, hi + p];
}

/** A line through the points, broken where a value is missing. */
function linePath(series: Point[], x: (t: number) => number, val: (p: Point) => number | null, y: (v: number) => number): string {
  let d = "", open = false;
  for (const p of series) {
    const v = val(p);
    if (v == null) { open = false; continue; }
    d += `${open ? "L" : "M"}${x(p.t).toFixed(1)} ${y(v).toFixed(1)} `;
    open = true;
  }
  return d.trim();
}

/** Index of the first point at or after time `tt` (series is ordered by time). */
function lowerBound(series: Point[], tt: number): number {
  let lo = 0, hi = series.length;
  while (lo < hi) { const mid = (lo + hi) >> 1; if (series[mid].t < tt) lo = mid + 1; else hi = mid; }
  return lo;
}

export function Curves({ series: seriesAll, bands: bandsIn = [], sport = "run" }: { series: Point[]; bands?: CurveBand[]; sport?: Discipline }) {
  // The caller builds bands on every render; keep the same array while they are the same, so the
  // paths aren't rebuilt on every pointer move.
  const bandsKey = JSON.stringify(bandsIn);
  const bands = useMemo(() => JSON.parse(bandsKey) as CurveBand[], [bandsKey]);
  const fmt = useFmt();
  const [hover, setHover] = useState<number | null>(null);
  // Zoom window in activity seconds (null = whole activity) and a drag selection in progress (fractions of the view).
  const [win, setWin] = useState<[number, number] | null>(null);
  const [drag, setDrag] = useState<[number, number] | null>(null);
  useEffect(() => { setWin(null); setDrag(null); }, [seriesAll]);
  const T0 = seriesAll[0]?.t ?? 0, T1 = seriesAll.at(-1)?.t ?? 1;
  const w0 = win?.[0] ?? T0, w1 = win?.[1] ?? T1;
  const imperial = fmt.units === "imperial";
  const elev = (m: number) => `${Math.round(imperial ? m * 3.28084 : m)} ${imperial ? "ft" : "m"}`;
  const run = sport === "run", bike = sport === "bike";
  const { paceOf, speedOf, cadOf, cadLabel } = useMemo(() => {
    const paceOf = (p: Point) => (run && p.pace && p.pace < 900 ? p.pace : null);
    /** A ride's speed in the runner's unit an hour. */
    const speedOf = (p: Point) => (bike && p.pace ? (3600 / p.pace) * (imperial ? 1 / 1.609344 : 1) : null);
    // Cadence below 100 spm is standing or walking; leaving it out keeps the running range readable. On a bike it is coasting at 0.
    const cadOf = (p: Point) => (p.cad != null && p.cad > (run ? 100 : 0) ? p.cad : null);
    const cadLabel = t(bike ? "tri.activities.rpm" : run ? "stat.cadence" : "tri.activities.strokeRate");
    return { paceOf, speedOf, cadOf, cadLabel };
  }, [run, bike, imperial]);

  const view = useMemo(() => {
    const t0 = w0, t1 = w1;
    // Only what is in view, plus one point either side so lines run to the edges.
    const series = seriesAll.slice(Math.max(0, lowerBound(seriesAll, t0) - 1), lowerBound(seriesAll, t1 + 1e-6) + 1);
    const x = (tt: number) => ((tt - t0) / Math.max(1, t1 - t0)) * 1000;
    const scale = ([lo, hi]: [number, number], invert: boolean) => (v: number) => Math.min(H, Math.max(0, (invert ? (v - lo) / (hi - lo) : 1 - (v - lo) / (hi - lo)) * H));
    const panels: Panel[] = [];

    /** Elevation in the lower 60 % of a panel, so it stays behind the line, not on it. */
    const altArea = (): string | null => {
      const alts = series.map((p) => p.alt).filter((v): v is number => v != null);
      if (alts.length < 2) return null;
      const [alo, ahi] = domain(alts, 0);
      const top = linePath(series, x, (p) => p.alt, (v) => H - ((v - alo) / Math.max(1, ahi - alo)) * H * 0.6);
      return top ? `${top} L1000 ${H} L0 ${H} Z` : null;
    };
    const targetsOf = (of: (b: CurveBand) => [number, number] | null | undefined, y: (v: number) => number) => bands.flatMap((b) => {
      const goal = of(b);
      if (!goal) return [];
      const top = y(goal[0]), bottom = y(goal[1]);
      return [{ x: x(b.from), w: x(b.to) - x(b.from), y: Math.min(top, bottom), h: Math.max(1.5, Math.abs(bottom - top)) }];
    });
    const watts = bike ? series.map((p) => p.w).filter((v): v is number => v != null) : [];
    if (watts.length > 1) {
      const dom = domain(watts), y = scale(dom, false);
      panels.push({ key: "watts", label: t("tri.sessions.col.power"), color: "var(--sport-bike-foreground)", height: 140, invert: false,
        top: String(Math.round(dom[1])), bottom: String(Math.max(0, Math.round(dom[0]))), d: linePath(series, x, (p) => p.w ?? null, y), area: null, targets: targetsOf((b) => b.watts, y) });
    }
    const paces = series.map(paceOf).filter((v): v is number => v != null);
    if (paces.length > 1) {
      const dom = domain(paces);
      const y = scale(dom, true);
      panels.push({ key: "pace", label: t("stat.pace"), color: "var(--metric-pace)", height: 140, invert: true,
        top: fmt.pace(dom[0]).split("/")[0], bottom: fmt.pace(dom[1]).split("/")[0], d: linePath(series, x, paceOf, y), area: altArea(), targets: targetsOf((b) => b.pace, y) });
    }
    // The reserve above critical speed or power, always on its whole 0–100 % so empty looks empty.
    if (seriesAll.some((p) => p.res != null)) {
      panels.push({ key: "res", label: t("reserve.label"), color: "var(--metric-form)", height: 72, invert: false,
        top: "100 %", bottom: "0 %", d: linePath(series, x, (p) => p.res ?? null, scale([0, 100], false)), area: null, targets: [] });
    }
    const hrs = series.map((p) => p.hr).filter((v): v is number => v != null);
    if (hrs.length > 1) {
      const dom = domain(hrs);
      panels.push({ key: "hr", label: t("stat.heartRate"), color: "var(--metric-hr)", height: 96, invert: false,
        top: String(Math.round(dom[1])), bottom: String(Math.round(dom[0])), d: linePath(series, x, (p) => p.hr, scale(dom, false)), area: null, targets: [] });
    }
    const speeds = series.map(speedOf).filter((v): v is number => v != null);
    if (speeds.length > 1) {
      const dom = domain(speeds);
      panels.push({ key: "speed", label: t("tri.activities.speed"), color: "var(--metric-pace)", height: 96, invert: false,
        top: String(Math.round(dom[1])), bottom: String(Math.max(0, Math.round(dom[0]))), d: linePath(series, x, speedOf, scale(dom, false)), area: altArea(), targets: [] });
    }
    const cads = series.map(cadOf).filter((v): v is number => v != null);
    if (cads.length > 1) {
      const dom = domain(cads);
      panels.push({ key: "cad", label: cadLabel, color: "var(--metric-cadence)", height: 72, invert: false,
        top: String(Math.round(dom[1])), bottom: String(Math.round(dom[0])), d: linePath(series, x, cadOf, scale(dom, false)), area: null, targets: [] });
    }
    const ticks = niceTicks(t0 / 60, t1 / 60, 5).map((m) => ({ left: (x(m * 60) / 10), label: fmtDuration(m * 60) }));
    const spans = bands.map((b) => ({ x: x(b.from), w: x(b.to) - x(b.from), highlight: !!b.highlight }));
    return { panels, ticks, spans, hasAlt: panels.some((p) => p.area != null) };
  }, [seriesAll, fmt, bands, bike, paceOf, speedOf, cadOf, cadLabel, w0, w1]);

  if (!view.panels.length) return null;

  const full = T1 - T0, span = w1 - w0, zoomed = win != null;
  const timeAt = (f: number) => w0 + f * span;
  const fracOf = (e: PointerEvent<HTMLDivElement>) => {
    const r = e.currentTarget.getBoundingClientRect();
    return Math.min(1, Math.max(0, (e.clientX - r.left) / r.width));
  };
  /** Show [a, b] (seconds), kept inside the activity and no tighter than MIN_SPAN; the whole activity clears the zoom. */
  const zoomTo = (a: number, b: number) => {
    const sp = Math.min(full, Math.max(MIN_SPAN, b - a));
    if (sp >= full - 0.5) { setWin(null); return; }
    const lo = Math.min(T1 - sp, Math.max(T0, (a + b) / 2 - sp / 2));
    setWin([lo, lo + sp]);
  };
  const mid = (w0 + w1) / 2;
  const canZoomIn = span > MIN_SPAN + 0.5;
  const reset = () => { setWin(null); setDrag(null); };

  // A mouse (or pen) drag selects a stretch to zoom into; a finger keeps scrubbing, and zooms with the buttons.
  const onDown = (e: PointerEvent<HTMLDivElement>) => {
    const f = fracOf(e);
    setHover(f);
    if (e.pointerType === "touch" || e.button !== 0) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    setDrag([f, f]);
  };
  const onMove = (e: PointerEvent<HTMLDivElement>) => {
    const f = fracOf(e);
    setHover(f);
    setDrag((d) => (d ? [d[0], f] : d));
  };
  const onUp = () => {
    if (!drag) return;
    const [a, b] = [Math.min(...drag), Math.max(...drag)];
    setDrag(null);
    // Ignore a plain click or a sliver.
    if ((b - a) * span >= 3 && b - a > 0.01) zoomTo(timeAt(a), timeAt(b));
  };

  const idx = hover == null ? null : Math.min(seriesAll.length - 1, lowerBound(seriesAll, timeAt(hover)));
  const p = idx == null ? null : seriesAll[idx];
  const readout = p ? [
    fmtDuration(p.t),
    paceOf(p) != null ? `${t("stat.pace").toLowerCase()} ${fmt.pace(paceOf(p))}` : null,
    bike && p.w != null ? fmt.watts(p.w) : null,
    speedOf(p) != null ? `${fmtNum(speedOf(p)!, 1, 1, locale)} ${imperial ? "mph" : "km/h"}` : null,
    p.res != null ? `${t("reserve.label").toLowerCase()} ${Math.round(p.res)} %` : null,
    p.hr != null ? `${t("stat.hr").toLowerCase()} ${Math.round(p.hr)}` : null,
    cadOf(p) != null ? `${cadLabel.toLowerCase()} ${Math.round(p.cad!)}` : null,
    p.alt != null ? `${t("stat.elevation").toLowerCase()} ${elev(p.alt)}` : null,
  ].filter(Boolean).join(" · ") : null;

  const hint = [t("activity.curvesHint"), t("activity.zoomHint"), view.hasAlt ? t(run ? "activity.elevationBehind" : "tri.activities.elevationBehind") : null, bands.some((b) => !b.highlight) ? t(run ? "pva.bandsLegend" : "tri.activities.bandsLegend") : null].filter(Boolean).join(" ");

  return (
    <div className="space-y-1.5">
      <div className="flex items-start justify-between gap-2 text-xs sm:text-sm">
        {/* Hint and readout share one cell, so the header keeps the taller of the two and the charts never jump on hover. */}
        <div aria-live="polite" className="grid min-w-0 flex-1 tabular-nums">
          <span className={`col-start-1 row-start-1 text-muted-foreground ${readout ? "invisible" : ""}`} aria-hidden={readout ? true : undefined}>{hint}</span>
          <span className={`col-start-1 row-start-1 ${readout ? "" : "invisible"}`}>{readout}</span>
        </div>
        <div className="flex shrink-0 gap-1" role="group" aria-label={t("activity.zoom")}>
          {zoomed && <button type="button" className={ZOOM_BTN} aria-label={t("activity.panLeft")} disabled={w0 <= T0 + 0.5} onClick={() => zoomTo(w0 - span / 2, w1 - span / 2)}>‹</button>}
          {zoomed && <button type="button" className={ZOOM_BTN} aria-label={t("activity.panRight")} disabled={w1 >= T1 - 0.5} onClick={() => zoomTo(w0 + span / 2, w1 + span / 2)}>›</button>}
          <button type="button" className={ZOOM_BTN} aria-label={t("activity.zoomIn")} disabled={!canZoomIn} onClick={() => zoomTo(mid - span / 4, mid + span / 4)}>+</button>
          <button type="button" className={ZOOM_BTN} aria-label={t("activity.zoomOut")} disabled={!zoomed} onClick={() => zoomTo(mid - span, mid + span)}>−</button>
          {zoomed && <button type="button" className={`${ZOOM_BTN} px-2`} onClick={reset}>{t("activity.zoomReset")}</button>}
        </div>
      </div>
      {view.panels.map((pn) => (
        <div key={pn.key} className={`${COLS} gap-2`}>
          <div className="flex flex-col justify-between py-0.5 text-right text-[11px] tabular-nums text-muted-foreground">
            <span>{pn.top}</span>
            <span className="text-xs font-semibold" style={{ color: pn.color }}>{pn.label}</span>
            <span>{pn.bottom}</span>
          </div>
          <div className="relative cursor-crosshair touch-pan-y select-none border-b border-border" style={{ height: pn.height }}
            onPointerMove={onMove} onPointerDown={onDown} onPointerUp={onUp} onPointerCancel={() => setDrag(null)} onDoubleClick={reset}
            onPointerLeave={() => { if (!drag) setHover(null); }}>
            <svg role="img" aria-label={t("activity.curveOver", { metric: pn.label })} viewBox={`0 0 1000 ${H}`} preserveAspectRatio="none" className="absolute inset-0 h-full w-full">
              {view.spans.map((b, k) => <rect key={k} x={b.x} y={0} width={b.w} height={H} fill="var(--signature)" opacity={b.highlight ? 0.22 : 0.08} />)}
              {pn.area && <path d={pn.area} fill="var(--muted-foreground)" opacity={0.16} />}
              {pn.targets.map((b, k) => <rect key={k} x={b.x} y={b.y} width={b.w} height={b.h} fill="var(--signature)" opacity={0.22} />)}
              <path d={pn.d} fill="none" stroke={pn.color} strokeWidth={1.6} vectorEffect="non-scaling-stroke" strokeLinejoin="round" />
            </svg>
            {drag && <div aria-hidden className="pointer-events-none absolute inset-y-0 bg-foreground/10" style={{ left: `${Math.min(...drag) * 100}%`, width: `${Math.abs(drag[1] - drag[0]) * 100}%` }} />}
            {hover != null && <div aria-hidden className="pointer-events-none absolute inset-y-0 w-px bg-foreground/60" style={{ left: `${hover * 100}%` }} />}
          </div>
        </div>
      ))}
      <div className={`${COLS} gap-2 text-[11px] tabular-nums text-muted-foreground`}>
        <span />
        <div className="relative h-4">
          {view.ticks.map((tk) => <span key={tk.label} className="absolute -translate-x-1/2 first:translate-x-0 last:-translate-x-full" style={{ left: `${tk.left}%` }}>{tk.label}</span>)}
        </div>
      </div>
    </div>
  );
}
