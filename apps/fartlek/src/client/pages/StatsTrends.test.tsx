import { describe, expect, it } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { MemoryRouter } from "react-router-dom";
import { ProgressCards } from "./StatsTrends";
import type { TrendsData } from "../types";
import { addDays, range } from "@/shared/dates";

const today = "2026-11-27";
const from = addDays(today, -89);
const days = range(from, today);
const rolling = { kind: "rolling" as const, current: { from, to: today }, previous: { from, to: today }, currentCurve: [], previousCurve: [] };
const data = {
  today, from,
  load: { series: days.map((d, i) => ({ date: d, load: 50, ctl: 40 + i / 10, atl: 45, tsb: -5, formPct: -12 })), race: null, planEnd: null },
  easy: [],
  threshold: {
    points: [{ date: "2026-11-20", pace: 280, hr: 168, intervals: 3, activityId: "a1", name: "Tröskel", inRange: 3 }],
    estimates: [
      { id: 1, effectiveDate: "2026-09-01", paceSecPerKm: 290, hr: 170 },
      { id: 2, effectiveDate: "2026-11-15", paceSecPerKm: 284, hr: 169 },
    ],
    current: { id: 2, effectiveDate: "2026-11-15", paceSecPerKm: 284, hr: 169 },
    proposal: null,
  },
  cs: { tests: [], latest: null, olderTest: null },
  best: { pending: 0, allTime: [], block: null, rolling, gapShare: null },
  vo2max: { points: [], latest: null, change8w: null },
  log: { fuel: [], fuelAdvice: { gPerH: 60, reason: { key: "fuel.reason.start" } }, srpe: [], durability: [] },
  pain: { trends: [], entries: [] },
  wellness: days.map((d) => ({ date: d, hrvWeeklyAvg: d >= "2026-11-01" ? 62 : 58, hrvLastNight: null, hrvBaselineLow: 50, restingHr: d >= "2026-11-01" ? 48 : 50, bodyBatteryMax: null, sleepScore: null })),
  checkins: [],
  monthly: [{ month: "2026-09-01", km: 150, partial: false }, { month: "2026-10-01", km: 170, partial: false }, { month: "2026-11-01", km: 120, partial: true }],
  blocks: [
    { id: 1, kind: "base", name: "Base", startWeek: "2026-09-07", weeks: 8, note: null },
    { id: 2, kind: "build", name: "Build", startWeek: "2026-11-02", weeks: 6, note: null },
  ],
  races: [{ id: 1, name: "Autumn 10k", date: "2026-10-18", priority: "B" }],
} as unknown as TrendsData;

const render = (onBlock?: (id: number) => void) => renderToStaticMarkup(
  <MemoryRouter><ProgressCards data={data} onBlock={onBlock} /></MemoryRouter>,
);

describe("Statistik, Utveckling tab", () => {
  it("groups the cards and puts km per month first", () => {
    const html = render();
    const order = ["Volym|Volume", "Belastning och form|Load and form", "Prestation|Performance", "Återhämtning|Recovery", "Löpekonomi och bränsle|Running economy and fuel"]
      .map((re) => html.search(new RegExp(`>(${re})<`)));
    expect(order.every((x) => x >= 0)).toBe(true);
    expect([...order].sort((x, y) => x - y)).toEqual(order);
    expect(html).toMatch(/Km per månad|Km per month/);
    expect(html.search(/Km per månad|Km per month/)).toBeLessThan(html.search(/Belastning|Load/));
    // The mean counts whole months only; the running month is named.
    expect(html).toContain(">160<");
    expect(html).toMatch(/(november pågår|November is still running)/i);
  });

  it("shows the value now and the change since the window's start, coloured by which way is better", () => {
    const html = render();
    expect(html).toMatch(/Form (idag|today)/);
    // HRV rose 58 → 62 (better), resting HR fell 50 → 48 (better): both green.
    expect(html).toMatch(/text-success[^"]*">\+4 (sedan|since)/);
    expect(html).toMatch(/text-success[^"]*">−2 (sedan|since)/);
    // Threshold 4:50 → 4:44: six seconds faster, better.
    expect(html).toMatch(/text-success[^"]*">−6 s (sedan|since)/);
    // Every existing card is still there.
    for (const re of [/Kritisk fart|Critical speed/, /VO2max/, /Lugna pass|Easy runs/, /Uthållighet|Durability/, /Smärta|Pain/, /Upplevd|Felt effort/]) expect(html).toMatch(re);
  });

  it("says the block bands open on the Period tab only when they can", () => {
    expect(render(() => {})).toMatch(/(Banden bakom kurvorna|The bands behind the curves)/);
    expect(render()).not.toMatch(/(Banden bakom kurvorna|The bands behind the curves)/);
  });
});
