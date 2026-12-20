import { afterAll, beforeAll, expect, it, vi } from "vitest";
import { simulate } from "./simulate";
import { wipOf } from "../shared/racephase";

// The shape of a good marathon road (docs/decisions/fartlek-backward-line.md), checked against an independent coach's plan for this
// kind of runner: about 30–35 km a week over five run days with gym and other sports beside them, a marathon 36 weeks out. Not the
// exact km (the golden net holds those), but what makes the road sound: a late, short peak; a calm winter; a steady climb; long
// runs to 30–32 km. A change to the engine that breaks one of these makes the plan worse for every runner like this one.
beforeAll(() => { vi.useFakeTimers({ toFake: ["Date"] }); vi.setSystemTime(new Date("2026-12-19T10:00:00Z")); });
afterAll(() => { vi.useRealTimers(); });

it("plans a 36-week marathon road that climbs steadily to a late, short peak, with VO2 intervals before the race phase", { timeout: 120_000 }, async () => {
  const r = await simulate({
    history: [22, 26, 18, 28, 30, 24, 32, 35, 28, 36, 34, 30], runDays: [0, 2, 3, 5, 6], longRunDay: 0, qualityDay: 5, gymDays: [1],
    crossDays: [{ day: 4, min: 30 }], threshold: { pace: 290, hr: 180 }, maxHr: 200, start: "2026-12-21",
    race: { inWeeks: 36, distanceKm: 42.195, priority: "A", day: 6 },
  });
  const race = r.race!.date;
  const builds = r.weeks.filter((w) => w.role === "build");
  const peak = Math.max(...builds.map((w) => w.km));
  const firstPeak = builds.find((w) => w.km === peak)!;
  // A late peak: reached in the last 8 weeks, held at most 4 build weeks (the old road held its top for 20).
  expect(wipOf(firstPeak.weekStart, race)).toBeLessThanOrEqual(8);
  expect(builds.filter((w) => w.km >= peak * 0.98).length).toBeLessThanOrEqual(4);
  // Room to grow: the peak well over where the runner started, inside what a careful season allows.
  expect(peak).toBeGreaterThanOrEqual(65);
  expect(peak).toBeLessThanOrEqual(80);
  // A calm first half: no build week ends deeper than −35 % (the old road sat at the plan's −40 % floor in winter).
  const half = builds.filter((w) => wipOf(w.weekStart, race) > 18);
  for (const w of half) expect(w.endPct, w.weekStart).toBeGreaterThanOrEqual(-35);
  // A steady climb: no build week more than 10 % over the build week before it.
  for (let i = 1; i < builds.length; i++) expect(builds[i].km, builds[i].weekStart).toBeLessThanOrEqual(builds[i - 1].km * 1.1 + 0.5);
  // Long runs to 30–32 km before the taper.
  const longest = Math.max(...r.weeks.filter((w) => wipOf(w.weekStart, race) >= 3).map((w) => w.longKm ?? 0));
  expect(longest).toBeGreaterThanOrEqual(30);
  expect(longest).toBeLessThanOrEqual(32);
  // VO2 intervals (docs/decisions/fartlek-vo2-intervals.md, docs/decisions/fartlek-phased-road.md step 5): every other week of the
  // build phase, and base's turn in its rotation; never a lighter week, never in the race phase; a threshold session (or base's
  // rotating session) in the other build weeks.
  const vo2 = r.weeks.filter((w) => /\bV\d/.test(w.sessions));
  expect(vo2.length).toBeGreaterThanOrEqual(4);
  for (const w of vo2) {
    const wip = wipOf(w.weekStart, race);
    expect(w.role, w.weekStart).toBe("build");
    expect(w.phase === "base" || (w.phase === "build" && wip % 2 === 0), `${w.weekStart} ${w.phase}`).toBe(true);
    expect(wip, w.weekStart).toBeGreaterThan(8);
  }
  expect(vo2.some((w) => w.phase === "build")).toBe(true);
  for (const w of builds.filter((x) => !vo2.includes(x) && wipOf(x.weekStart, race) > 8)) expect(w.sessions, w.weekStart).toMatch(/\bT\d/);
});
