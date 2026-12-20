import { describe, expect, it } from "vitest";
import { addDays } from "./dates";
import { blockWeekCap, raceChunks, RECOVERY } from "./blockplan";
import { tune } from "./tuning";
import { chunkKind, longTrack, otherRacesIn, phaseLengths, phaseOfWeeks, projectSkeleton, RACE_PLAN, raceKindOf, reachOf, suggestedCap, trackShortOf, weeksToReach, wipOf, type PlanPhase, type RaceKind, type SkeletonInput } from "./raceplan";

// docs/decisions/fartlek-race-plan-skeleton.md
const floorHalf = (n: number) => Math.floor(n * 2) / 2;
const RACE = "2027-03-21"; // a Sunday
const TOL = { km: 45, peakKm: 45, peakWeek: null, weeksAgo: 2 };
const golden = (over: Partial<SkeletonInput> = {}): SkeletonInput => ({
  kind: "marathon", race: { date: RACE, distanceKm: 42.195 }, planStart: "2026-11-30", firstWeek: "2026-11-30",
  window: [40, 44, 38], tolerance: TOL, anchorKm: 45, peakKm: 0, longestKm: 18, easyPace: 330, others: [], ...over,
});
const str = (l: { base: number; build: number; specific: number; taper: number }) => `${l.base}/${l.build}/${l.specific}/${l.taper}`;
const LISTS: Record<RaceKind, string> = {
  marathon: "1: 0/0/0/1 · 2: 0/0/0/2 · 3: 0/0/1/2 · 4: 0/0/2/2 · 5: 0/0/3/2 · 6: 0/0/4/2 · 7: 0/0/5/2 · 8: 0/0/6/2 · 9: 0/1/6/2 · 10: 0/2/6/2 · 11: 0/3/6/2 · 12: 0/4/6/2 · 13: 0/5/6/2 · 14: 0/6/6/2 · 15: 1/6/6/2 · 16: 2/6/6/2 · 17: 3/6/6/2 · 18: 4/6/6/2 · 19: 5/6/6/2 · 20: 6/6/6/2 · 21: 7/6/6/2 · 22: 8/6/6/2 · 23: 9/6/6/2 · 24: 9/7/6/2 · 25: 10/7/6/2 · 26: 11/7/6/2 · 27: 12/7/6/2 · 28: 12/8/6/2 · 29: 13/8/6/2 · 30: 14/8/6/2",
  half: "1: 0/0/0/1 · 2: 0/0/0/2 · 3: 0/0/1/2 · 4: 0/0/2/2 · 5: 0/0/3/2 · 6: 0/0/4/2 · 7: 0/0/5/2 · 8: 0/0/6/2 · 9: 0/1/6/2 · 10: 0/2/6/2 · 11: 0/3/6/2 · 12: 1/3/6/2 · 13: 1/4/6/2 · 14: 2/4/6/2 · 15: 3/4/6/2 · 16: 3/5/6/2 · 17: 4/5/6/2 · 18: 5/5/6/2 · 19: 6/5/6/2 · 20: 7/5/6/2",
};

describe("phase lengths", () => {
  it("matches the table in the decision for every week count", () => {
    for (const kind of ["marathon", "half"] as const) {
      for (const part of LISTS[kind].split(" · ")) {
        const [n, l] = part.split(": ");
        expect(str(phaseLengths(Number(n), kind)), `${kind} ${n}`).toBe(l);
      }
    }
  });

  it("adds up, never goes negative and keeps the taper from 2 weeks", () => {
    for (const kind of ["marathon", "half"] as const) {
      for (let n = 1; n <= 30; n++) {
        const l = phaseLengths(n, kind);
        expect(l.base + l.build + l.specific + l.taper).toBe(n);
        for (const v of Object.values(l)) expect(v).toBeGreaterThanOrEqual(0);
        if (n >= 2) expect(l.taper).toBe(2);
      }
    }
  });

  it("keeps the 8-week template (6 specific + 2 taper) for both distances, shortens base first, then build", () => {
    for (const kind of ["marathon", "half"] as const) for (let n = 8; n <= 30; n++) expect(phaseLengths(n, kind)).toMatchObject({ specific: 6, taper: 2 });
    expect(phaseLengths(12, "marathon")).toEqual({ base: 0, build: 4, specific: 6, taper: 2 });
    expect(phaseLengths(16, "marathon")).toEqual({ base: 2, build: 6, specific: 6, taper: 2 });
    // Under 8 weeks the plan takes the template's last weeks.
    expect(phaseLengths(5, "half")).toEqual({ base: 0, build: 0, specific: 3, taper: 2 });
  });

  it("lists one phase per week", () => {
    const p = phaseOfWeeks({ base: 4, build: 6, specific: 4, taper: 2 });
    expect(p).toEqual([...Array(4).fill("base"), ...Array(6).fill("build"), ...Array(4).fill("specific"), "taper", "race"]);
  });
});

describe("chunk kinds", () => {
  it("takes the phase most weeks have, a tie to the later", () => {
    expect(chunkKind(["build", "build", "specific", "specific"])).toBe("specific");
    expect(chunkKind(["base", "base", "base", "build"])).toBe("base");
    expect(chunkKind(["specific", "specific", "taper", "race"])).toBe("specific");
    expect(chunkKind(["recovery", "recovery"])).toBe("recovery");
  });

  it("gives the worked chunk kinds of the decision", () => {
    const kinds = (n: number, kind: RaceKind) => {
      const phases = phaseOfWeeks(phaseLengths(n, kind));
      let at = 0;
      return raceChunks(n).map((c) => { const k = chunkKind(phases.slice(at, at + c.weeks) as PlanPhase[]); at += c.weeks; return k; });
    };
    // 12 weeks out the two odd weeks build on into the block into the template (6 + 4 + 2, docs/decisions/fartlek-phased-road.md).
    // The block 10–7 weeks out is half build, half specific (the template starts 8 out): a tie goes to the later, specific.
    expect(kinds(12, "marathon")).toEqual(["build", "specific", "specific"]);
    expect(kinds(16, "marathon")).toEqual(["base", "build", "specific", "specific", "specific"]);
    expect(kinds(20, "marathon")).toEqual(["base", "base", "build", "specific", "specific", "specific"]);
    expect(kinds(28, "marathon")).toEqual(["base", "base", "base", "build", "build", "specific", "specific", "specific"]);
    expect(kinds(30, "marathon")).toEqual(["base", "base", "base", "build", "build", "specific", "specific", "specific"]);
    expect(kinds(8, "half")).toEqual(["specific", "specific", "specific"]);
    expect(kinds(12, "half")).toEqual(["build", "specific", "specific"]);
    expect(kinds(16, "half")).toEqual(["base", "build", "specific", "specific", "specific"]);
  });
});

describe("race kind and weeks to the race", () => {
  it("knows a marathon and a half within 1 km", () => {
    expect([42.195, 41.5, 21.1, 22, 10, 30].map(raceKindOf)).toEqual(["marathon", "marathon", "half", "half", null, null]);
  });

  it("counts the race week as 1", () => {
    expect(wipOf("2027-03-15", RACE)).toBe(1);
    expect(wipOf("2027-03-08", RACE)).toBe(2);
    expect(wipOf("2027-03-22", RACE)).toBe(0);
    expect(wipOf("2026-11-30", RACE)).toBe(16);
  });
});

describe("projectSkeleton", () => {
  it("projects the golden marathon (fails loudly when TUNE or the ramp change)", () => {
    const sk = projectSkeleton(golden());
    const got = sk.weeks.map((w) => `${w.wip > 0 ? w.wip : "rec"} ${w.role === "build" ? "b" : w.role === "lighter" ? "l" : w.role} ${w.km} ${w.longKm}`);
    expect(got).toEqual([
      // The long run follows the marathon's track (docs/decisions/fartlek-marathon-long-run-plan.md): 26 km at wip 14, 28 at 12, 30 at
      // 9, 6 and 4 (the week carries what it can at half), 40 % of the week between. Lighter weeks at
      // 14, 11, 7 and 3 weeks out: two 2:1 blocks bring the road in phase (never 1:1, docs/decisions/fartlek-phased-road.md);
      // the one right before the taper keeps 90 % (docs/decisions/fartlek-peak-week.md).
      "16 b 45 20", "15 b 47.5 20", "14 l 33 14", "13 b 52 22", "12 b 56 24", "11 l 39 16.5", "10 b 59 26.5", "9 b 62.5 29", "8 b 66 26.5", "7 l 46 18.5", "6 b 69.5 32", "5 b 70.5 28", "4 b 70.5 32", "3 l 63 29", "2 taper 49 19.5", "1 race 35 null", "rec recovery 10.5 3", "rec recovery 31.5 9", "rec recovery 45.5 13.5", "rec recovery 56 16",
    ]);
    expect(sk.weeks.map((w) => w.phase)).toEqual([...Array(2).fill("base"), ...Array(6).fill("build"), ...Array(6).fill("specific"), "taper", "race", ...Array(4).fill("recovery")]);
    // The line stops 25.5 km over the proven 45 km (RACE_PLAN.lineTop, docs/decisions/fartlek-volume-doubles.md).
    expect(sk.peakKm).toBe(70.5);
    expect(sk.longPeak).toEqual({ weekStart: "2027-02-08", km: 32, wip: 6 });
  });

  it("holds the long run in the weeks before the taper", () => {
    const sk = projectSkeleton(golden());
    const at = (wip: number) => sk.weeks.find((w) => w.wip === wip)!.longKm!;
    expect(at(4)).toBe(at(6));
    // Three weeks out is a lighter week (90 % of the week): the long run steps down to what the week holds, under the peak's.
    expect(at(3)).toBeLessThan(at(4));
    expect(at(3)).toBeGreaterThanOrEqual(18);
  });

  it("takes every cap from the actual tolerance, whatever the anchor", () => {
    const low = projectSkeleton(golden({ window: [20, 20, 20], tolerance: TOL }));
    expect(low.weeks[0].km).toBeLessThanOrEqual(blockWeekCap([20, 20, 20], 45).cap);
    const t30 = { km: 30, peakKm: 30, peakWeek: null, weeksAgo: 2 };
    const lower = projectSkeleton(golden({ window: [20, 20, 20], tolerance: t30, anchorKm: 80 }));
    expect(lower.weeks[0].km).toBeLessThanOrEqual(blockWeekCap([20, 20, 20], 30).cap);
    const high = projectSkeleton(golden({ anchorKm: 80 }));
    expect(high.weeks[0].km).toBeLessThanOrEqual(blockWeekCap([40, 44, 38], 45).cap);
    const win = [40, 44, 38];
    for (const w of high.weeks) {
      // A week at a long-run target straight after a lighter week may go back to the level before it, no further.
      const back = [10, 6].includes(w.wip) ? win.at(-2)! : 0;
      if (w.role === "build") expect(w.km).toBeLessThanOrEqual(Math.max(blockWeekCap(win.slice(-3), 45).cap, back) + 0.01);
      win.push(w.km);
    }
  });

  it("caps the first week after a break of more than 7 days", () => {
    expect(projectSkeleton(golden({ backDays: 10 })).weeks[0].km).toBeLessThanOrEqual(floorHalf(0.7 * 45));
    expect(projectSkeleton(golden({ backDays: 7 })).weeks).toEqual(projectSkeleton(golden()).weeks);
  });

  it("honours other races: a B half as a race week with recovery, one in the taper keeps the taper", () => {
    const half = { date: "2027-01-17", distanceKm: 21.1, name: "Vinterhalvan" };
    const sk = projectSkeleton(golden({ others: [half] }));
    const i = sk.weeks.findIndex((w) => w.wip === 10);
    expect(sk.weeks[i].role).toBe("race");
    expect(sk.weeks[i].km).toBe(floorHalf(sk.weeks[i - 1].km * tune().taper.bRace));
    expect(sk.weeks[i + 1].role).toBe("recovery");
    const peakSoFar = Math.max(...sk.weeks.slice(0, i).filter((w) => w.role === "build").map((w) => w.km));
    expect(sk.weeks[i + 1].km).toBe(floorHalf(peakSoFar * RECOVERY.B.half.volume[0]));

    // In the taper week (wip 2): the taper keeps its role and km, no recovery weeks replace it.
    const late = { date: "2027-03-13", distanceKm: 10, name: "Vårmilen" };
    const plain = projectSkeleton(golden());
    const close = projectSkeleton(golden({ others: [late] }));
    const t = (s: typeof plain) => s.weeks.map((w) => [w.wip, w.role, w.km]);
    expect(t(close)).toEqual(t(plain));
    // In a build week of the peak block (wip 3): a race week, still honoured.
    const wip3 = projectSkeleton(golden({ others: [{ ...late, date: "2027-03-06" }] }));
    expect(wip3.weeks.find((w) => w.wip === 3)!.role).toBe("race");
    expect(wip3.weeks.find((w) => w.wip === 2)!.role).toBe("taper");
    expect(otherRacesIn([late, half], RACE, ["2026-11-30"]).close).toEqual([late]);
    expect(otherRacesIn([late, half], RACE, ["2026-11-30"]).honoured).toEqual([half, late]);
  });

  it("projects a half: lengths, recovery and the long-run peak", () => {
    const sk = projectSkeleton({ kind: "half", race: { date: RACE, distanceKm: 21.1 }, planStart: addDays("2027-03-15", -11 * 7), firstWeek: addDays("2027-03-15", -11 * 7),
      window: [30, 34, 28], tolerance: { km: 35, peakKm: 35, peakWeek: null, weeksAgo: 2 }, anchorKm: 35, peakKm: 0, longestKm: 14, easyPace: 330, others: [] });
    expect(sk.lengths).toEqual({ base: 1, build: 3, specific: 6, taper: 2 });
    expect(sk.weeks.filter((w) => w.role === "recovery")).toHaveLength(RECOVERY.A.half.weeks);
    expect(sk.longPeak!.wip).toBeGreaterThanOrEqual(4);
    expect(sk.weeks.find((w) => w.wip === 3)!.longKm!).toBeLessThanOrEqual(sk.longPeak!.km);
  });

  it("gives only the recovery weeks once the race week is behind", () => {
    const sk = projectSkeleton(golden({ firstWeek: "2027-03-22", peakKm: 62.5 }));
    expect(sk.weeks.map((w) => w.role)).toEqual(["recovery", "recovery", "recovery", "recovery"]);
    expect(sk.weeks[0].km).toBe(floorHalf(62.5 * 0.15));
  });

  it("is cheap: 200 projections of a 30-week marathon in under a second", () => {
    const t0 = performance.now();
    for (let k = 0; k < 200; k++) projectSkeleton(golden({ planStart: addDays("2027-03-15", -29 * 7), firstWeek: addDays("2027-03-15", -29 * 7) }));
    expect(performance.now() - t0).toBeLessThan(1000);
  });
});

describe("long-run ceiling and the peak-week cap (docs/decisions/fartlek-long-run-ceiling.md)", () => {
  it("holds every build week of the road under the runner's cap", () => {
    const sk = projectSkeleton(golden({ capKm: 55 }));
    for (const w of sk.weeks.filter((x) => x.role === "build")) expect(w.km).toBeLessThanOrEqual(55);
    expect(sk.peakKm).toBe(55);
    // Taper and recovery follow the capped peak.
    expect(sk.weeks.find((w) => w.role === "taper")!.km).toBeLessThan(projectSkeleton(golden()).weeks.find((w) => w.role === "taper")!.km);
  });

  it("suggests 1.75 × the proven peak week for a marathon and 1.5 × for a half, to 5 km", () => {
    expect(suggestedCap(35)).toBe(60);
    expect(suggestedCap(55)).toBe(95);
    expect(suggestedCap(55, "half")).toBe(80);
    expect(suggestedCap(44, "half")).toBe(65);
    expect(suggestedCap(0)).toBeNull();
  });

  it("keeps a marathon road's long run to one ceiling of 32 km, reached only where the week carries it at half", () => {
    const big = projectSkeleton(golden({ window: [70, 74, 72], tolerance: { km: 75, peakKm: 75, peakWeek: null, weeksAgo: 1 }, anchorKm: 75, longestKm: 26, capKm: 78 }));
    const longs = big.weeks.filter((w) => w.role === "build").map((w) => ({ wip: w.wip, long: w.longKm!, km: w.km }));
    expect(Math.max(...longs.map((l) => l.long))).toBeGreaterThanOrEqual(30);
    for (const l of longs) expect(l.long).toBeLessThanOrEqual(32);
    for (const l of longs.filter((x) => x.long > 30)) expect(l.km).toBeGreaterThanOrEqual(2 * l.long);
  });
});

describe("the marathon's long-run track (docs/decisions/fartlek-marathon-long-run-plan.md)", () => {
  const RACE_WEEK = "2027-03-15";

  it("has targets 14, 12, 9, 6 and 4 weeks out, 32 km a stretch only at 6 and 4, and none in a lighter week (11, 7, 3)", () => {
    const t = longTrack(RACE_WEEK, []);
    expect([14, 12, 9, 6, 4].map((w) => t.at(w)?.km)).toEqual([26, 28, 30, 30, 30]);
    expect([14, 12, 9, 6, 4].map((w) => t.at(w)?.stretchKm ?? null)).toEqual([null, null, null, 32, 32]);
    expect([13, 11, 10, 8, 7, 5, 3].map((w) => t.at(w))).toEqual([null, null, null, null, null, null, null]);
  });

  it("counts the rungs back with the long run's growth rule, skipping lighter weeks", () => {
    const t = longTrack(RACE_WEEK, []);
    // 30 km needs 27.5 the week before it (+10 %), then 25, and so on down to the floor of the rungs; wip 11 and 7 are lighter weeks.
    expect(t.stepNeed(5)).toBe(27.5);
    expect(t.stepNeed(8)).toBe(27.5);
    expect(t.stepNeed(10)).toBe(27.5);
    expect(t.stepNeed(11)).toBe(0);
    expect(t.stepNeed(13)).toBe(25.5);
    // Weeks far out have no rung: the base's own ladder serves.
    expect(t.stepNeed(30)).toBe(0);
  });

  it("carries a target's run at half of the week, and grows toward it", () => {
    const t = longTrack(RACE_WEEK, []);
    expect(t.carryKm(9)).toBe(60);
    expect(t.carryKm(14)).toBeLessThan(t.carryKm(12));
    expect(t.carryKm(30)).toBeLessThan(t.carryKm(14));
  });

  it("keeps a target under 30 km within two weeks of a B race, and drops it in the race's own week", () => {
    // The B half is in wip 9's week (the week of 2027-01-18): no target there.
    expect(longTrack(RACE_WEEK, [{ date: "2027-01-19", distanceKm: 21.1 }]).at(9)).toBeNull();
    const two = longTrack(RACE_WEEK, [{ date: "2027-01-26", distanceKm: 21.1 }]);
    // wip 8: wip 9 is a week before it, so 30 becomes 28; wip 6 is two weeks after, so 28 as well.
    expect(two.at(9)?.km).toBe(28);
    expect(two.at(6)?.km).toBe(28);
    expect(two.at(4)?.km).toBe(30);
  });

  it("makes the lighter week right after a B race and its recovery a build week, with a rung of its own", () => {
    // A B half in wip 13's week (the week of 2026-12-21), one recovery week (wip 12): wip 11 is not lighter, wip 15 and 7 still are.
    const t = longTrack(RACE_WEEK, [{ date: "2026-12-26", distanceKm: 21.1 }]);
    expect([15, 11, 7].map((w) => t.lighter(w))).toEqual([true, false, true]);
    expect(t.stepNeed(11)).toBe(25);
    expect(t.stepNeed(12)).toBe(0);
    expect(longTrack(RACE_WEEK, []).lighter(11)).toBe(true);
  });

  it("reports the targets a road falls short of", () => {
    const weeks = (long6: number) => [
      { weekStart: "2027-02-08", wip: 6, role: "build", source: "skeleton", longKm: long6 },
      { weekStart: "2027-02-22", wip: 4, role: "build", source: "now", longKm: 30 },
      { weekStart: "2027-03-08", wip: 2, role: "taper", source: "skeleton", longKm: 18 },
      { weekStart: RACE_WEEK, wip: 1, role: "race", source: "skeleton", longKm: null },
    ];
    expect(trackShortOf(weeks(30), [])).toEqual([]);
    expect(trackShortOf(weeks(26), [])).toEqual([{ wip: 6, target: 30, reached: 26 }]);
    // A week already run is not judged.
    expect(trackShortOf(weeks(26).map((w) => ({ ...w, source: "done" })), [])).toEqual([]);
  });
});

describe("reach (docs/decisions/fartlek-reach.md)", () => {
  const road = (km: number, longKm: number, n: number) => Array.from({ length: n }, (_, i) => ({ km: i === n - 3 ? km : km * 0.8, longKm: i === n - 3 ? longKm : longKm * 0.8 }));

  it("counts the weeks a runner needs from their level, on the engine's growth", () => {
    // From nothing, a marathon takes about 31 weeks and a half about 19; a 40 km runner with 15 km long runs needs about 15.
    expect(weeksToReach("marathon", 0, 0)).toBeGreaterThanOrEqual(28);
    expect(weeksToReach("half", 0, 0)).toBeGreaterThanOrEqual(16);
    expect(weeksToReach("marathon", 40, 15.5)).toBeLessThanOrEqual(16);
    // Already there: only the weeks to hold the long-run peak before the race.
    expect(weeksToReach("marathon", 60, 30)).toBe(RACE_PLAN.longPeak.marathon.by);
  });

  it("says so when the road falls short and the race is too close, not when the count says it is near enough", () => {
    const short = reachOf("marathon", road(33, 11.5, 16), 16);
    expect(short).toMatchObject({ kind: "marathon", peakKm: 33, longKm: 11.5, need: RACE_PLAN.reach.marathon });
    expect(short!.weeksNeeded).toBeGreaterThan(16);
    // Reached: nothing to say.
    expect(reachOf("marathon", road(61, 30, 16), 16)).toBeNull();
    // Short in the projection, but a 40 km runner 16 weeks out has the time: the blocks get there.
    expect(reachOf("marathon", [{ km: 40, longKm: 15.5 }, { km: 55, longKm: 22 }], 16)).toBeNull();
  });
});
