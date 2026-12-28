import { RACE_PLAN } from "../shared/raceplan";
import { COACH } from "../shared/coach";
import { afterAll, beforeAll, describe as group, expect, it, vi } from "vitest";
import { describe, runScenario, SCENARIOS, type ScenarioResult } from "./scenarios";
import { weekKm } from "../shared/blockplan";
import { RACE_PHASE } from "../shared/racephase";

// Real-looking histories through the real app: what "Föreslå veckan" and "Föreslå block" make of them.
// Run `npm run scenarios -w apps/fartlek` to print them all.
// A fixed Wednesday: the current week is part run, part planned, and the result can't change with the day the tests run
// (the app reads the clock, so the date alone isn't enough). A run planned is counted lighter than the same run done.
const TODAY = "2026-11-18";
group("planning scenarios", () => {
  const results = new Map<string, ScenarioResult>();
  beforeAll(async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date(`${TODAY}T10:00:00Z`));
    for (const sc of SCENARIOS) results.set(sc.name, await runScenario(sc, TODAY));
    // Takes about 5 s alone, and more than the usual 10 s beside the other suites on a busy machine.
  }, 60_000);
  afterAll(() => { vi.useRealTimers(); });
  const r = (name: string) => results.get(name)!;

  it("starts a block no higher than the week button's week, and at most a fifth lower", () => {
    // The block ramps up from a little under the proven load (BLOCK.ramp), so its first week may sit below the week button's.
    for (const x of results.values()) {
      if (x.scenario.race || x.scenario.raceAgo) continue;
      expect(x.blocks[0].km[0], describe(x)).toBeLessThanOrEqual(x.week.km + 0.5);
      expect(x.blocks[0].km[0], describe(x)).toBeGreaterThanOrEqual(x.week.km * 0.8);
    }
  });

  it("starts the block after a 10 km+ race with recovery weeks (docs/decisions/fartlek-post-race-recovery.md)", () => {
    const m = r("after a marathon");
    expect(m.race!.roles, describe(m)).toBe("rrrr");
    // 15 · 45 · 65 · 80 % of the pre-race peak, never more.
    expect(m.race!.km[0], describe(m)).toBeLessThan(m.race!.km[1]);
    expect(m.race!.km[3], describe(m)).toBeLessThanOrEqual(0.8 * 46 + 0.5);
    const h = r("after a half, late");
    // Ten days after the race: the second recovery week (75 %) is the only one left, then the build.
    expect(h.race!.roles, describe(h)).toBe("rbbb");
    expect(h.race!.km[0], describe(h)).toBeLessThanOrEqual(0.75 * 41 + 0.5);
    expect(h.race!.km[1], describe(h)).toBeGreaterThan(h.race!.km[0]);
  });

  it("projects the road to an A marathon or half (docs/decisions/fartlek-race-plan-skeleton.md)", () => {
    const m20 = r("marathon in 20"), m28 = r("marathon in 28"), h12 = r("half in 12"), m10 = r("marathon in 10");
    expect(m20.road!.lengths, describe(m20)).toEqual({ base: 6, build: 6, specific: 6, taper: 2 });
    expect(m28.road!.lengths, describe(m28)).toEqual({ base: 12, build: 8, specific: 6, taper: 2 });
    expect(h12.road!.lengths, describe(h12)).toEqual({ base: 1, build: 3, specific: 6, taper: 2 });
    expect(m10.road!.short?.minWeeks, describe(m10)).toBe(12);
    expect(m10.road!.lengths, describe(m10)).toEqual({ base: 0, build: 2, specific: 6, taper: 2 });
    // The long-run peak lands 9 to 4 weeks before a marathon; every week to the end of recovery has a target.
    for (const x of [m20, m28]) {
      // The longest run is held from where it is first reached: its last week is 4–9 weeks out (docs/decisions/fartlek-peak-line.md).
      const top = x.road!.longPeak!.km;
      const lastTop = x.road!.weeks.filter((w) => w.wip >= 2 && w.longKm === top).at(-1)!;
      expect(lastTop.wip, describe(x)).toBeGreaterThanOrEqual(4);
      expect(lastTop.wip, describe(x)).toBeLessThanOrEqual(9);
      expect(x.road!.weeks.filter((w) => w.phase === "recovery"), describe(x)).toHaveLength(4);
      expect(x.road!.weeks.every((w) => (w.km ?? 0) > 0), describe(x)).toBe(true);
    }
  });

  it("starts a block from today without also making the running week lighter: the days that are over are its easing", () => {
    // Heavy form and an A marathon 27 weeks out: the runner's own 3:1 first (docs/decisions/fartlek-phased-road.md). From a Wednesday with nothing run on
    // Monday and Tuesday, the first week keeps its build target and loses only those days; a fresh week still starts lighter.
    const none = r("from today, heavy"), run = r("from today, heavy, run"), fresh = r("heavy, next week");
    for (const x of [none, run]) {
      expect(x.race!.startPct, describe(x)).toBeLessThan(-25);
      expect(x.race!.roles, describe(x)).toBe("bbbl");
      expect(x.race!.weeks[0].items.every((it) => it.date >= TODAY), describe(x)).toBe(true);
    }
    const target = none.race!.weeks[0].targetKm;
    expect(none.race!.doneKm).toBe(0);
    // Not lighter and clipped (70 % of the week, less two days): the build week less what Monday and Tuesday held.
    expect(none.race!.km[0], describe(none)).toBeGreaterThan(0.65 * target);
    expect(none.race!.km[0], describe(none)).toBeLessThanOrEqual(target);
    // With Monday and Tuesday run, what was run and what is planned come to about the target, never past it.
    const w0 = run.race!.weeks[0];
    expect(run.race!.doneKm, describe(run)).toBeGreaterThan(5);
    expect(run.race!.doneKm + run.race!.km[0], describe(run)).toBeLessThanOrEqual(w0.targetKm + 0.5);
    expect(run.race!.doneKm + run.race!.km[0], describe(run)).toBeGreaterThan(w0.targetKm - 5);
    // The runs already done count in the form and fitness of the block.
    expect(run.race!.ctl[1], describe(run)).toBeGreaterThan(none.race!.ctl[1]);
    expect(fresh.race!.roles[0], describe(fresh)).toBe("l");
  });

  it("brings a runner returning from a dip back towards the 35 km run before, not a lighter week", () => {
    const x = r("dip and return");
    expect(x.week.chosen, describe(x)).toBe("volume");
    expect(x.week.km).toBeGreaterThan(23.3 * 1.2);
    expect(x.week.why).toMatch(/re-entry/);
    expect(x.blocks[1].km[1]).toBeGreaterThan(x.blocks[1].km[0]);
  });

  it("grows a steady runner and gives no lighter week", () => {
    // The week is the block engine with one week: a lone build week sits in the middle of the block's ramp (+5 % on the
    // tolerated load, 31.5 km), where the old week button went to the +10 % cap (33 km). Changed 2026-11-16.
    const x = r("steady");
    expect(x.week.chosen, describe(x)).toBe("volume");
    expect(x.week.km).toBeCloseTo(31.5, 0);
  });

  it("builds on after weeks of building when form isn't heavy: the lighter week is the block's own, at its end", () => {
    const x = r("building");
    expect(x.week.chosen, describe(x)).not.toBe("backoff");
    expect(x.week.km, describe(x)).toBeGreaterThan(38);
    const four = x.blocks[1].km;
    expect(four.at(-1)!, describe(x)).toBeLessThan(Math.max(...four) * 0.8);
  });

  it("lets a comeback after a break grow faster than 10 % towards the load run before", () => {
    const x = r("comeback");
    expect(x.week.km, describe(x)).toBeGreaterThan(15 * 1.2);
    expect(x.week.state).not.toBe("over");
  });

  it("keeps a new runner's small week mostly easy, with no lighter week", () => {
    const x = r("beginner");
    expect(x.week.chosen, describe(x)).not.toBe("backoff");
    const thr = Number(/T([\d.]+)/.exec(x.week.items)?.[1] ?? 0);
    expect(thr).toBeLessThanOrEqual(x.week.km * 0.5);
  });

  it("plans toward an A race: the lighter week 3 weeks out, then the taper; race-day form lands in the window, never two lighter weeks in a row", () => {
    for (const name of ["race in 5", "race in 8", "race at peak"]) {
      const x = r(name).race!;
      expect(x.roles, describe(r(name))).toMatch(/tr$/);
      expect(x.raceForm).toBeGreaterThanOrEqual(COACH.race.low);
      expect(x.raceForm).toBeLessThanOrEqual(COACH.race.high);
    }
    for (const x of results.values()) if (x.race) expect(x.race.roles, describe(x)).not.toMatch(/ll/);
    expect(r("race in 8").race!.roles).toBe("blbbbltr");
  });

  it("creates only the first block when the race is further than eight weeks out", () => {
    const x = r("race in 14").race!;
    expect(x.now, describe(r("race in 14"))).toBe(1);
    expect(x.chunks).toBe("build:4 + build:4 + peak:4 + taper:2");
    expect(x.roles).toHaveLength(4);
  });

  it("tapers a runner back from a break as close to the window as the weeks allow", () => {
    const x = r("race after a break").race!;
    expect(x.roles, describe(r("race after a break"))).toBe("blbbbltr");
    expect(x.raceForm).toBeGreaterThan(0);
  });

  it("plans the race phase through the real app: tagged sessions, the ladder held every other week, race-day form in the window", () => {
    const tagged = (x: ScenarioResult) => x.race!.weeks.map((w) => w.items.filter((it) => it.blueprint));
    for (const name of ["marathon in 8 at 45", "marathon in 8 at 70", "half in 6"]) {
      const x = r(name);
      expect(x.race!.raceForm, describe(x)).toBeGreaterThanOrEqual(COACH.race.low);
      expect(x.race!.raceForm, describe(x)).toBeLessThanOrEqual(COACH.race.high);
      for (const w of x.race!.weeks) {
        expect(w.items.filter((it) => it.type === "long"), describe(x)).toHaveLength(w.role === "race" ? 0 : 1);
        for (const it of w.items) if (it.type === "long") expect(it.km, describe(x)).toBeLessThanOrEqual(32);
      }
      expect(tagged(x).flat().length, describe(x)).toBeGreaterThan(6);
    }
    const ladder = (x: ScenarioResult) => x.race!.weeks.filter((w) => w.role === "build").map((w) => w.items.filter((it) => it.type === "threshold" && !it.blueprint).length);
    // The ladder is held as maintenance every other phase week at any volume, never more than one such session a week
    // (docs/decisions/fartlek-phased-road.md, step 4).
    const low = r("marathon in 8 at 45").race!.weeks.filter((w) => w.role === "build" && weekKm(w.items) < RACE_PHASE.highKm);
    expect(low.length).toBeGreaterThan(0);
    expect(ladder(r("marathon in 8 at 45")).some((n) => n === 1), describe(r("marathon in 8 at 45"))).toBe(true);
    for (const name of ["marathon in 8 at 45", "marathon in 8 at 70"]) expect(ladder(r(name)).every((n) => n <= 1), describe(r(name))).toBe(true);
    // A marathon's dress rehearsal sits 9–13 days before the race (the race is on a Saturday here).
    const x = r("marathon in 8 at 45").race!;
    const race = x.weeks.at(-1)!.weekStart;
    const dress = x.weeks.flatMap((w) => w.items).find((it) => it.blueprint?.startsWith("dress-rehearsal"))!;
    const out = Math.round((Date.parse(race) - Date.parse(dress.date)) / 864e5) + 5;
    expect(out).toBeGreaterThanOrEqual(9);
    expect(out).toBeLessThanOrEqual(13);
  });

  // The marathon's long-run track (docs/decisions/fartlek-marathon-long-run-plan.md), through the real app: the road is the block
  // planned now (the real engine) and the skeleton after it, the same track in both.
  const track = (name: string) => {
    const x = r(name), weeks = x.road!.weeks;
    // Runs in the weeks to the taper (the taper's own and the race week's runs are not counted).
    const longs = weeks.filter((w) => w.wip >= 3 && w.role === "build" && w.longKm != null);
    const km = (min: number) => longs.filter((w) => w.longKm! >= min);
    return { x, weeks, longs, km, peak: Math.max(...weeks.filter((w) => w.role === "build").map((w) => w.km ?? 0)) };
  };

  it("gets a marathon from a proven 35 km to three runs of 30 km and two more of 26 km, in 38 and 28 weeks", () => {
    for (const name of ["marathon in 38 from 35", "marathon in 28 from 35"]) {
      const t = track(name);
      // 28 weeks from 35 km is at the edge since the lighter weeks moved to 3, 7, 11 … weeks out (docs/decisions/fartlek-peak-week.md):
      // the week 9 out carries 29.5 km, so the road says so instead of promising a third 30.
      const edge = name === "marathon in 28 from 35";
      const reached = t.km(30).length >= 3 && t.km(26).length >= 5;
      expect(reached || (edge && t.x.road!.warnings.includes("longTrackShort") && t.km(30).length >= 2 && t.km(26).length >= 4), describe(t.x)).toBe(true);
      // The cap holds, no run passes 32 km, and no run on the track takes more than half of its week.
      expect(t.peak, describe(t.x)).toBeLessThanOrEqual(60);
      expect(Math.max(...t.longs.map((w) => w.longKm!)), describe(t.x)).toBeLessThanOrEqual(32);
      for (const w of t.longs.filter((x) => x.wip <= 12)) expect(w.longKm!, `${w.weekStart} ${describe(t.x)}`).toBeLessThanOrEqual(w.km! * 0.5);
      if (!edge) expect(t.x.road!.warnings, describe(t.x)).not.toContain("longTrackShort");
      // The 30 km runs sit at 9, 6 and 4 weeks out (at 9 only where the week carries it); the lighter week three weeks out keeps a run of 28 km at most.
      for (const wip of edge ? [6, 4] : [9, 6, 4]) expect(t.weeks.find((w) => w.wip === wip)!.longKm, describe(t.x)).toBeGreaterThanOrEqual(30);
      expect(t.weeks.find((w) => w.wip === 3)!.longKm!, describe(t.x)).toBeLessThanOrEqual(28);
    }
  });

  it("says so when 20 weeks from 35 km are too few to reach the runs safely", () => {
    const t = track("marathon in 20 from 35");
    const reached = t.km(30).length >= 3 && t.km(26).length >= 5;
    expect(reached || t.x.road!.warnings.includes("longTrackShort"), describe(t.x)).toBe(true);
    expect(t.peak, describe(t.x)).toBeLessThanOrEqual(60);
    expect(Math.max(...t.longs.map((w) => w.longKm!)), describe(t.x)).toBeLessThanOrEqual(32);
    for (const w of t.longs.filter((x) => x.wip <= 12)) expect(w.longKm!, `${w.weekStart} ${describe(t.x)}`).toBeLessThanOrEqual(w.km! * 0.5);
  });

  it("plans the same runs from a proven 55 km, with 32 km only in a week of 64 km or more", () => {
    for (const name of ["marathon in 38 from 55", "marathon in 28 from 55", "marathon in 20 from 55"]) {
      const t = track(name);
      expect(t.km(30).length, describe(t.x)).toBeGreaterThanOrEqual(3);
      // Four more of 26 km, not five: the line's top (35 km proven → 61.5 km, docs/decisions/fartlek-volume-doubles.md) carries fewer.
    expect(t.km(26).length, describe(t.x)).toBeGreaterThanOrEqual(4);
      expect(t.peak, describe(t.x)).toBeLessThanOrEqual(70);
      for (const w of t.longs.filter((x) => x.wip <= 12)) expect(w.longKm!, `${w.weekStart} ${describe(t.x)}`).toBeLessThanOrEqual(w.km! * 0.5);
      for (const w of t.longs.filter((x) => x.longKm! > 30)) expect(w.km!, describe(t.x)).toBeGreaterThanOrEqual(64);
    }
  });

  it("lets a B half on the way to a marathon ease the build without costing the long runs", () => {
    // The half and its recovery week are the easing: no lighter week right after them, and the week after goes back to the
    // level before the race (re-entry), so the long runs still reach their targets.
    const t = track("marathon in 38 from 25, half in 24");
    const i = t.weeks.findIndex((w) => w.role === "race" && w.wip > 1);
    const [before, race, rec, after] = t.weeks.slice(i - 1, i + 3);
    expect([race.role, rec.role, after.role], describe(t.x)).toEqual(["race", "recovery", "build"]);
    expect(after.km!, describe(t.x)).toBeGreaterThanOrEqual(before.km! - 0.5);
    expect(t.x.road!.warnings, describe(t.x)).not.toContain("longTrackShort");
    expect(t.x.road!.trackShortRace).toBeNull();
    expect(t.km(30).length, describe(t.x)).toBeGreaterThanOrEqual(3);
    // Four more of 26 km, not five: the line's top (35 km proven → 61.5 km, docs/decisions/fartlek-volume-doubles.md) carries fewer.
    expect(t.km(26).length, describe(t.x)).toBeGreaterThanOrEqual(4);
    // Closer to the marathon the half lands right before the first targets: the warning names it, not the road or a cap.
    const near = r("marathon in 24 from 25, half in 10").road!;
    expect(near.warnings, describe(r("marathon in 24 from 25, half in 10"))).toContain("longTrackShort");
    expect(near.trackShortRace).toBe("Halvan");
  });

  it("leaves a half marathon's road as it was: the long run stays short of the marathon track", () => {
    const h = r("half in 12").road!;
    expect(h.warnings).not.toContain("longTrackShort");
    expect(h.trackShort).toEqual([]);
    // The steady climb (docs/decisions/fartlek-peak-line.md) gives a 35 km runner a little more by the race phase, under the half's ceiling.
    expect(h.longPeak!.km).toBeGreaterThanOrEqual(18.5);
    expect(h.longPeak!.km).toBeLessThanOrEqual(RACE_PLAN.halfLongMaxKm);
    expect(h.weeks.every((w) => (w.longKm ?? 0) <= RACE_PLAN.halfLongMaxKm)).toBe(true);
  });
});
