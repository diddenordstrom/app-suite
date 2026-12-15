import { describe, expect, it } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { MemoryRouter } from "react-router-dom";
import { StatsView, runFilters } from "./Stats";
import { comparePeriods } from "@/shared/periods";
import { addDays } from "@/shared/dates";
import type { BandSecs, PeriodTotals, RunRow, StatsResponse } from "@/shared/periodstats";

const today = "2026-11-26";
const ctx = { today, blocks: [] };
const cmp = comparePeriods({ kind: "preset", preset: "week" }, ctx)!;

const bands = (min: number, at = 0, target = 0, over = 0): BandSecs => ({
  totalS: min * 60, zones: [min * 6, min * 42, min * 6, min * 6, 0], belowS: min * 60 - at - over, atS: at, overS: over, targetS: target,
});
const run = (id: string, date: string, min: number, b: BandSecs, name = "Run"): RunRow =>
  ({ id, date, name, distanceKm: min / 5, durationS: min * 60, kind: null, bands: b });
const totals = (period: { from: string; to: string }, runs: RunRow[]): PeriodTotals => {
  const s = runs.reduce((x, r) => x + r.durationS, 0);
  return {
    period, runs: runs.length, durationS: runs.reduce((x, r) => x + r.durationS, 0), distanceKm: runs.reduce((x, r) => x + r.distanceKm, 0), longestKm: Math.max(0, ...runs.map((r) => r.distanceKm)),
    easyShare: runs.length ? 0.8 : null, totalS: s, zones: [s * 0.1, s * 0.7, s * 0.1, s * 0.1, 0],
    belowS: runs.reduce((x, r) => x + r.bands.belowS, 0), atS: runs.reduce((x, r) => x + r.bands.atS, 0),
    overS: runs.reduce((x, r) => x + r.bands.overS, 0), targetS: runs.reduce((x, r) => x + r.bands.targetS, 0),
    plan: { km: 40, doneKm: 30, sessions: 4, doneSessions: 3, key: 2, doneKey: 1, long: 1, doneLong: 0, soFar: { km: 32, sessions: 3, key: 1, long: 1 } },
    form: { date: period.to, ctl: 50, atl: 55, tsb: -6, formPct: -12 },
  };
};

const runsA = [run("a2", "2026-11-25", 70, bands(70, 1800, 240, 80), "Threshold 3×10 min"), run("a1", "2026-11-23", 45, bands(45))];
const runsB = [run("b1", "2026-11-18", 60, bands(60, 300))];
const data: StatsResponse = {
  a: totals(cmp.a, runsA), b: totals(cmp.b, runsB),
  threshold: { pace: 285, low: 275, high: 295 },
  target: { pace: 306, low: 296, high: 317, raceName: "Marathon", distanceKm: 42.195, goalSeconds: 12900 },
  runs: runsA, runsB,
  // Eight weeks to week 48 (this one), then two planned ahead; the last (50 km) is over the engine's cap of 44.
  weeks: Array.from({ length: 10 }, (_, i) => {
    const weekStart = addDays("2026-10-05", 7 * i);
    const future = i > 7, current = i === 7;
    return {
      weekStart, week: 41 + i, km: future ? 0 : current ? 20 : 40 + i, plannedKm: i >= 4 ? (i === 9 ? 50 : 40) : null, current, future,
      longestKm: future ? 0 : 16 + i, intensity: future ? { low: 0, mid: 0, high: 0 } : { low: 3600 * 4, mid: 1800, high: 900 }, overCap: i === 9 ? 44 : null,
    };
  }),
  blocks: [{ id: 3, name: "Build", startWeek: "2026-11-09", weeks: 6 }],
  pending: 0,
};

const render = (d: StatsResponse, compare = false) => renderToStaticMarkup(
  <MemoryRouter><StatsView data={d} cmp={cmp} choice={{ kind: "preset", preset: "week" }} ctx={ctx} mode="zone" compare={compare} onMode={() => {}} onChoose={() => {}} /></MemoryRouter>,
);

describe("Statistik page", () => {
  it("renders both sides, the run table with links, and the target row", () => {
    const html = render(data);
    expect(html).toMatch(/48/);
    expect(html).toMatch(/47/);
    expect(html).toContain('href="/activities/a2"');
    expect(html).toContain("Threshold 3×10 min");
    // Target pace is shown: its filter chip and its column.
    expect(html).toMatch(/målfart|target pace/i);
  });

  it("hides the target rows without a target and says when nothing was run", () => {
    const noTarget = render({ ...data, target: null });
    expect(noTarget).not.toMatch(/I målfart|At target pace/);
    const empty = render({ ...data, runs: [], runsB: [], a: totals(cmp.a, []), b: totals(cmp.b, []) }, true);
    expect(empty).toMatch(/Inga pass i någon av perioderna|No runs in either period/);
  });

  it("shows the key figures: distance against plan, time and runs, plan followed and form at the end", () => {
    const html = render(data);
    // Done against the plan so far, the whole period under it: 30 / 32 km of 40, 3 / 3 sessions of 4.
    expect(html).toMatch(/av 40,0 km i perioden|of 40.0 km in the period/);
    expect(html).toMatch(/av 4 i perioden|of 4 in the period/);
    expect(html).toMatch(/\/ 32,0 km|\/ 32.0 km/);
    expect(html).not.toMatch(/75 %/);
    expect(html).toMatch(/1:55 h/);
    expect(html).toMatch(/−12 %|-12 %/);
    // Arrows: back is possible, forward is not (this week).
    expect(html).toMatch(/aria-label="(Föregående period|Previous period)"/);
    expect(html).toMatch(/disabled="" aria-label="(Nästa period|Next period)"/);
  });

  it("draws km per week with the planned weeks ahead, a ramp warning and the blocks, plus the weekly cards", () => {
    const html = render(data);
    expect(html).toMatch(/Km per vecka|Km per week/);
    expect(html).toMatch(/planerat till v50|planned to w50/);
    expect(html).toMatch(/v50: planen har 50,0 km, mer än de 44,0 km|w50: the plan has 50.0 km, more than the 44.0 km/);
    expect(html).toMatch(/Build · (pågår|ongoing)/);
    expect(html).toMatch(/Längsta pass per vecka|Longest run per week/);
    expect(html).toMatch(/Fördelning per vecka|Split per week/);
    expect(html).toMatch(/Lätt \(Z1–2\)|Easy \(Z1–2\)/);
  });

  it("shows plain totals by default and adds the other period only when comparing", () => {
    const one = render(data);
    expect(one).not.toMatch(/Dag mot dag|mirrored below/);
    expect(one).toMatch(/Dag för dag|Day by day/);
    expect(one).toContain('aria-checked="false"');
    expect(one).not.toContain("▼");
    const both = render(data, true);
    expect(both).toContain('aria-checked="true"');
    expect(both).toMatch(/Dag mot dag|mirrored below/);
    expect(both).toContain("▼");
    // A difference chip: 1:55 h run against 1:00 h.
    expect(both).toMatch(/\+55 min/);
  });

  it("says when nothing was run in a single period", () => {
    const empty = { ...data, runs: [], a: totals(cmp.a, []) };
    expect(render(empty)).toMatch(/Inga pass i perioden|No runs in this period/);
    expect(render(empty, true)).not.toMatch(/Inga pass i perioden|No runs in this period/);
  });

  it("says when stats are still being worked out", () => {
    expect(render({ ...data, pending: 3 })).toMatch(/Räknar statistik|Working out the stats/);
  });

  it("filters runs by the bands", () => {
    expect(runsA.filter(runFilters.thr).map((r) => r.id)).toEqual(["a2"]);
    expect(runsA.filter(runFilters.mp).map((r) => r.id)).toEqual(["a2"]);
    expect(runsA.filter(runFilters.over).map((r) => r.id)).toEqual(["a2"]);
  });
});
