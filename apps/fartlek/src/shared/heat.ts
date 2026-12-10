/*
 * Heat and the runner (docs/decisions/fartlek-heat.md): what warm weather costs on easy runs, and whether that
 * cost shrinks over a warm spell (heat acclimatisation). The measure is heartbeats per kilometre (average heart
 * rate × grade-adjusted pace), so a slower easy run at the same pulse isn't read as "cheaper". Each run is read
 * against the runner's own cool runs, as a percentage.
 */

export const HEAT = {
  /** Runs below this (°C) make the baseline, where heat costs nothing. */
  coolBelow: 15,
  /** At least this many cool runs for a baseline; fewer and every run's median is used. */
  minCool: 3,
  /** The line is fitted on runs at or above this, since cold has its own (smaller) cost. */
  fitFrom: 10,
  /** At least this many runs from `fitFrom` up, spread over this many degrees, before a line is drawn. */
  minFit: 6,
  minSpread: 8,
  /** Warm runs for the acclimatisation view. */
  warm: 18,
  /** Runs shorter than this are left out: the first minutes' rising pulse weighs too much on them. */
  minKm: 3,
  /** The window, independent of Utveckling's range: a summer has to be in it even in December. */
  days: 365,
  /** Runs averaged at each end of the warm runs for "now" against "then". */
  ends: 3,
};

export interface HeatInput { id: string; date: string; tempC: number; dewC: number | null; hr: number; paceSecPerKm: number; km: number }
export interface HeatPoint extends HeatInput {
  /** Heartbeats per km. */
  beatsPerKm: number;
  /** Beats per km against the baseline, in % (+5 = five per cent more heartbeats per km than on cool runs). */
  costPct: number;
}
export interface HeatView {
  points: HeatPoint[];
  /** Median beats per km of the cool runs (or all runs when there are too few cool ones). */
  baseline: number;
  baselineFrom: "cool" | "all";
  coolRuns: number;
  /** Least-squares line through the runs from `fitFrom` up: cost % = a + b × °C. Null when they are too few or too alike. */
  fit: { a: number; b: number; from: number; to: number; n: number } | null;
  /** Warm runs oldest first, with the mean cost of the first and last few. */
  warm: { points: HeatPoint[]; first: number | null; last: number | null };
}

const med = (xs: number[]) => {
  const s = [...xs].sort((a, b) => a - b), m = Math.floor(s.length / 2);
  return s.length % 2 ? s[m]! : (s[m - 1]! + s[m]!) / 2;
};
const mean = (xs: number[]) => xs.reduce((a, b) => a + b, 0) / xs.length;

export function heatView(runs: HeatInput[]): HeatView | null {
  const ok = runs.filter((r) => r.km >= HEAT.minKm && r.hr > 0 && r.paceSecPerKm > 0).sort((x, y) => x.date.localeCompare(y.date));
  if (!ok.length) return null;
  const bpk = (r: HeatInput) => (r.hr * r.paceSecPerKm) / 60;
  const cool = ok.filter((r) => r.tempC < HEAT.coolBelow);
  const baselineFrom = cool.length >= HEAT.minCool ? "cool" : "all";
  const baseline = med((baselineFrom === "cool" ? cool : ok).map(bpk));
  const points: HeatPoint[] = ok.map((r) => ({ ...r, beatsPerKm: Math.round(bpk(r)), costPct: Math.round((bpk(r) / baseline - 1) * 1000) / 10 }));

  const fitPts = points.filter((p) => p.tempC >= HEAT.fitFrom);
  let fit: HeatView["fit"] = null;
  if (fitPts.length >= HEAT.minFit) {
    const xs = fitPts.map((p) => p.tempC), ys = fitPts.map((p) => p.costPct);
    const lo = Math.min(...xs), hi = Math.max(...xs);
    if (hi - lo >= HEAT.minSpread) {
      const mx = mean(xs), my = mean(ys);
      const b = xs.reduce((s, x, i) => s + (x - mx) * (ys[i]! - my), 0) / xs.reduce((s, x) => s + (x - mx) ** 2, 0);
      fit = { a: my - b * mx, b, from: lo, to: hi, n: fitPts.length };
    }
  }

  const warmPts = points.filter((p) => p.tempC >= HEAT.warm);
  const enough = warmPts.length >= HEAT.ends * 2;
  return {
    points, baseline: Math.round(baseline), baselineFrom, coolRuns: cool.length, fit,
    warm: {
      points: warmPts,
      first: enough ? mean(warmPts.slice(0, HEAT.ends).map((p) => p.costPct)) : null,
      last: enough ? mean(warmPts.slice(-HEAT.ends).map((p) => p.costPct)) : null,
    },
  };
}

/** The line's cost at a temperature, in %. */
export const heatCostAt = (fit: NonNullable<HeatView["fit"]>, tempC: number) => fit.a + fit.b * tempC;
