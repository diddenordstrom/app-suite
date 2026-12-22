import { describe, expect, it } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { MemoryRouter } from "react-router-dom";
import { ProgressCards } from "./StatsTrends";
import type { TrendsData } from "../types";
import { addDays, range } from "@/shared/dates";
import { meanRamp, rampWeeks, weekRhythms } from "@/shared/rhythm";

const today = "2026-11-27";
const from = addDays(today, -89);
const days = range(from, today);
const rolling = { kind: "rolling" as const, current: { from, to: today }, previous: { from, to: today }, currentCurve: [], previousCurve: [] };
const series = days.map((d, i) => ({ date: d, load: i % 7 === 2 ? 0 : 30 + (i % 5) * 20, ctl: 40 + i / 10 + (i % 21 > 14 ? -1 : 0), atl: 45, tsb: -5, formPct: -12 }));
const ramp = rampWeeks(series, today);
const data = {
  today, from,
  load: { series, race: null, planEnd: null },
  rhythm: { ramp, mean: meanRamp(ramp, 48), ctlNow: 48, weeks: weekRhythms(series, today) },
  zoneSecs: [1800, 3600, 300, 400, 200],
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
  hrCurve: { recent: [], allTime: [], thresholdHr: null, maxHr: null },
  best: { pending: 0, allTime: [], distances: [], block: null, rolling, gapShare: null },
  vo2max: { points: [], latest: null, change8w: null },
  log: { fuel: [], fuelAdvice: { gPerH: 60, reason: { key: "fuel.reason.start" } }, durability: [] },
  pain: { trends: [], entries: [] },
  wellness: days.map((d) => ({ date: d, hrvWeeklyAvg: d >= "2026-11-01" ? 62 : 58, hrvLastNight: null, hrvBaselineLow: 50, restingHr: d >= "2026-11-01" ? 48 : 50, bodyBatteryMax: null, sleepScore: null })),
  checkins: [],
  weights: [],
  monthly: [{ month: "2026-09-01", km: 150, partial: false }, { month: "2026-10-01", km: 170, partial: false }, { month: "2026-11-01", km: 120, partial: true }],
  quality: { fromKm: 56, needDays: 5, week: { weekStart: "2026-11-16", km: 26.5, days: 4, sessions: 1, share: 0.18 }, sub: null, thirdFromKm: 77, thirdDays: 6, short: null, forecast: { weekStart: "2027-07-05", km: 57, race: "Vårmaran" } },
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
  it("opens on the four questions and groups the cards under them, km per month first", () => {
    const html = render();
    const order = ["Tränar jag lagom\\?|Am I training the right amount\\?", "Blir jag snabbare\\?|Am I getting faster\\?", "Tål kroppen det\\?|Is my body coping\\?", "Håller jag längre\\?|Am I lasting longer\\?"]
      .map((re) => html.search(new RegExp(`<h2[^>]*>(${re})<`)));
    expect(order.every((x) => x >= 0)).toBe(true);
    expect([...order].sort((x, y) => x - y)).toEqual(order);
    // The overview tiles come before the sections and jump to them.
    expect(html.search(/>(Läget|Where you stand)</)).toBeLessThan(order[0]!);
    expect(html).toContain('id="q-speed"');
    expect(html).toMatch(/Km per månad|Km per month/);
    expect(html.search(/Km per månad|Km per month/)).toBeLessThan(html.search(/>(Belastning|Load)</));
    // The mean counts whole months only; the running month is named.
    expect(html).toContain(">160<");
    expect(html).toMatch(/(november pågår|November is still running)/i);
  });

  it("says under the load question when a second quality session comes in, and when the plan gets there", () => {
    const html = render();
    expect(html.search(/Kvalitetspass i veckan|Quality sessions a week/)).toBeGreaterThan(html.search(/>(Belastning|Load)</));
    expect(html.search(/Kvalitetspass i veckan|Quality sessions a week/)).toBeLessThan(html.search(/id="q-speed"/));
    expect(html).toMatch(/(när du når 56 km i veckan och har 5 löpdagar|when you reach 56 km a week and have 5 run days)/);
    expect(html).toMatch(/(Planen mot Vårmaran når 56 km vecka 27|The plan to Vårmaran reaches 56 km in week 27)/);
  });

  it("with two sessions shows undertröskel's rungs and what brings a third one in", () => {
    const two = { ...data, quality: { ...data.quality, week: { ...data.quality.week, km: 66, days: 6, sessions: 2, share: 0.19 }, sub: { at: 1, of: 4 }, forecast: null } };
    const html = renderToStaticMarkup(<MemoryRouter><ProgressCards data={two} /></MemoryRouter>);
    expect(html).toMatch(/6×5 min[\s\S]*4×8 min[\s\S]*3×12 min/);
    expect(html).toMatch(/(när du når 77 km i veckan och har 6 löpdagar|when you reach 77 km a week and have 6 run days)/);
    expect(html).toMatch(/19 % (av högst|of at most) 20 %/);
  });

  it("puts threshold pace and HR in one card and keeps cards without data as rows that wait", () => {
    const html = render();
    expect(html).toMatch(/>(Tröskel|Threshold)</);
    expect(html).toMatch(/>(Tempo|Pace)</);
    expect(html).toMatch(/>(Puls|Heart rate)</);
    // No durability or fuel logged: they wait with a count instead of an empty chart.
    expect(html).toMatch(/(Kommer när det finns data|Coming once there is data)/);
    expect(html).toMatch(/0 (av|of) 2/);
    // Felt effort is gone; critical speed is a line saying what it needs when it can't be trusted.
    expect(html).not.toMatch(/Upplevd ansträngning|Felt effort/);
    expect(html).toMatch(/(Kritisk fart: för få|Critical speed: too few)/);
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
    for (const re of [/Fart och bästa insatser|Speed and best efforts/, /VO2max/, /Lugna pass|Easy runs/, /Uthållighet|Durability/, /Smärta|Pain/, /Energi och mage|Fueling and stomach/, />(Kadens|Cadence)</]) expect(html).toMatch(re);
  });

  it("shows the heart-rate curve once there is one, and says when the threshold setting looks low", () => {
    expect(render()).not.toMatch(/Pulskurva|Heart-rate curve/);
    const e = (durationS: number, bpm: number) => ({ activityId: "r1", date: "2026-12-01", durationS, bpm, startS: 0 });
    const curve = [e(60, 184), e(1200, 178), e(3600, 176)], was = data.hrCurve;
    data.hrCurve = { recent: curve, allTime: curve, thresholdHr: 170, maxHr: 190 };
    try {
      const html = render();
      expect(html).toMatch(/Pulskurva|Heart-rate curve/);
      expect(html).toMatch(/(Du har hållit 176|You have held 176)/);
    } finally { data.hrCurve = was; }
  });

  it("says the block bands open on the Period tab only when they can", () => {
    expect(render(() => {})).toMatch(/(Banden bakom kurvorna|The bands behind the curves)/);
    expect(render()).not.toMatch(/(Banden bakom kurvorna|The bands behind the curves)/);
  });

  it("has Ramp, Variation i veckan and Fördelning right after Belastning, each with a label for what it draws", () => {
    const html = render();
    const at = (re: RegExp) => html.search(re);
    const load = at(/>(Belastning|Load)</), ramp = at(/>Ramp</), mono = at(/>(Variation i veckan|Variety in the week)</), dist = at(/>(Fördelning|Distribution)</);
    expect(load).toBeGreaterThan(-1);
    expect(ramp).toBeGreaterThan(load);
    expect(mono).toBeGreaterThan(ramp);
    expect(dist).toBeGreaterThan(mono);
    expect(dist).toBeLessThan(at(/Kvalitetspass i veckan|Quality sessions a week/));
    expect(html).toMatch(/aria-label="[^"]*(Belastning per dag denna vecka|Load per day this week)/);
    expect(html).toMatch(/aria-label="[^"]*(Tid i zoner|Time in zones)/);
    // 1800+3600 of 6300 s is easy: 86 %; this split is polarized (index 2,2).
    expect(html).toContain("86 %");
    expect(html).toMatch(/>(Polariserad|Polarized)</);
  });
});
