import { describe, expect, it } from "vitest";
import { addDays, daysBetween } from "./dates";
import { BLUEPRINTS, parseBlueprintTag } from "./blueprints";
import { suggestBlock, raceRoles, weekKm, type BlockSeed } from "./blockplan";
import { COACH } from "./coach";
import { NEXT, thresholdReps } from "./nextweek";
import { RACE_PHASE, type PhaseSeed } from "./racephase";
import { TAPER, tune } from "./tuning";
import type { StepRefs } from "./steps";

// The race phase in the planner (docs/decisions/fartlek-race-specific-phase.md, build plan step 4).
const REFS: StepRefs = { thresholdPace: 255, thresholdHr: 169, zones: null, easyPace: 330 };
const MONDAY = "2026-11-16";

const phase = (race: string, kind: "marathon" | "half" = "marathon", over: Partial<PhaseSeed> = {}, step = 0): PhaseSeed => ({
  race: { date: race, kind }, paces: { mp: 300, hmp: 285 }, paceSource: "prediction", backOff: false, injury: false,
  steps: Object.fromEntries(BLUEPRINTS.map((b) => [b.id, step])) as PhaseSeed["steps"], ...over,
});

/** A runner at `km` a week, an A race `weeks` weeks out (the race on the given weekday of the last week, Monday = 0). */
function plan(km: number, o: { weeks?: number; raceDay?: number; kind?: "marathon" | "half"; runDays?: number[]; injury?: boolean; backOff?: boolean; step?: number; tired?: boolean } = {}) {
  const weeks = o.weeks ?? 8;
  const race = addDays(MONDAY, (weeks - 1) * 7 + (o.raceDay ?? 5));
  const seed: BlockSeed = {
    // Tired: heavy form at the start and a tolerance above the last weeks, so the build weeks climb into the red.
    startWeek: MONDAY, weeks, ctl: km * 0.9, atl: km * (o.tired ? 1.4 : 0.95), kmBefore: o.tired ? [km, km * 1.1, km * 1.15] : [km, km, km], past: [],
    tolerance: { km: km * (o.tired ? 1.25 : 1), peakKm: km * (o.tired ? 1.25 : 1), peakWeek: "2026-10-05", weeksAgo: 3 },
    runDays: o.runDays ?? [1, 2, 4, 6, 0], longRunDay: 0,
    threshold: { id: 1, effectiveDate: "2026-01-01", paceSecPerKm: 255, hr: 169 }, refs: REFS,
    crossMin: 0, lighterLast: false, goalKm: null, buildWeeksDone: 0, hardBefore: false,
    longestKm: Math.round(km * (o.tired ? 0.4 : 0.34)), rung: 0, tempoPace: 275,
    roles: raceRoles(weeks, "A"), race: { date: race, priority: "A" }, phase: phase(race, o.kind, { injury: !!o.injury, backOff: !!o.backOff }, o.step ?? 0),
  };
  return { seed, race, s: suggestBlock(seed) };
}

const tagged = (items: { blueprint?: string | null; type: string }[]) => items.filter((it) => it.blueprint);

describe("the race phase in the plan", () => {
  // docs/decisions/fartlek-phased-road.md, step 4: the threshold ladder is held at its top rung as maintenance every other phase week
  // (8, 6 and 4 weeks out), at any volume, never climbing; the other build weeks have the blueprint's one session.
  const maintained = (race: string, weekStart: string) => (Math.floor(daysBetween(weekStart, race) / 7) + 1) % 2 === 0;
  for (const km of [45, 70]) {
    it(`at ${km} km a week: one long run and one tagged quality session in each build week, the ladder held every other week`, () => {
      const { s, race } = plan(km);
      for (const w of s.weeks.filter((x) => x.role === "build")) {
        expect(w.items.filter((it) => it.type === "long"), w.weekStart).toHaveLength(1);
        const thr = w.items.filter((it) => it.type === "threshold");
        expect(thr.filter((it) => it.blueprint), w.weekStart).toHaveLength(1);
        expect(thr.filter((it) => !it.blueprint), w.weekStart).toHaveLength(maintained(race, w.weekStart) ? 1 : 0);
      }
      // The long run is a blueprint on the weeks the schedule says so, and every tag reads back.
      for (const it of s.weeks.flatMap((w) => w.items)) if (it.blueprint) expect(parseBlueprintTag(it.blueprint)).not.toBeNull();
      expect(s.weeks.flatMap((w) => w.items).some((it) => it.type === "long" && it.blueprint)).toBe(true);
      // A lighter week and the taper keep to the blueprint's one session.
      for (const w of s.weeks.filter((x) => x.role === "lighter" || x.role === "taper")) expect(w.items.filter((it) => it.type === "threshold" && !it.blueprint)).toHaveLength(0);
    });
  }

  it("never plans a lighter week bigger than the build week before it, nor the taper bigger than that lighter week, as planned (items)", () => {
    // The pre-taper lighter week of a high-volume half runner came from a target its build week could not reach (`lighterUp`).
    const km = (w: { items: { type: string; km: number }[] }) => w.items.filter((it) => it.type !== "cross" && it.type !== "strength").reduce((a, it) => a + it.km, 0);
    for (const kind of ["half", "marathon"] as const) for (const total of [20, 45, 80, 95]) for (const weeks of [8, 10, 12]) {
      const { s } = plan(total, { kind, weeks });
      s.weeks.forEach((w, i) => {
        const prev = s.weeks[i - 1];
        if (!prev) return;
        const at = `${kind} ${total} km ${weeks} weeks ${w.weekStart}`;
        if (w.role === "lighter" && prev.role === "build") expect(km(w), at).toBeLessThanOrEqual(km(prev) + 0.5);
        if (w.role === "taper" && prev.role === "lighter") expect(km(w), at).toBeLessThanOrEqual(km(prev) + 0.5);
      });
    }
  });

  it("drops threshold maintenance first when the run days can't hold a third key session", () => {
    const { s } = plan(70, { runDays: [2, 4, 0] });
    for (const w of s.weeks.filter((x) => x.role === "build")) {
      expect(w.items.filter((it) => it.type === "long"), w.weekStart).toHaveLength(1);
      expect(w.items.filter((it) => it.type === "threshold" && it.blueprint), w.weekStart).toHaveLength(1);
      expect(w.items.filter((it) => it.type === "threshold" && !it.blueprint), w.weekStart).toHaveLength(0);
    }
  });

  it("says why threshold maintenance went: the run days, in the weeks it would have been held, and nowhere else", () => {
    const { s, race } = plan(70, { runDays: [2, 4, 0] });
    for (const w of s.weeks) {
      const held = w.role === "build" && maintained(race, w.weekStart);
      expect(w.went ?? null, w.weekStart).toEqual(held ? { sessions: ["maintenance"], why: "runDays", phase: true, days: 3 } : null);
    }
    expect(s.weeks.some((w) => w.went)).toBe(true);
    // With the days to hold it, nothing went.
    expect(plan(70).s.weeks.some((w) => w.went)).toBe(false);
  });

  it("in a block that starts before the phase, the ladder climbs up to it and is then held at the top rung reached, never lower", () => {
    const { s, race } = plan(70, { weeks: 10 });
    const at = s.weeks.filter((w) => w.role === "build").map((w) => {
      const r = thresholdReps(w.items.find((it) => it.type === "threshold" && !it.blueprint)?.steps ?? null);
      return { inPhase: Math.floor(daysBetween(w.weekStart, race) / 7) + 1 <= RACE_PHASE.weeks, i: r ? NEXT.ladder.findIndex((x) => x.reps === r.reps && x.min === r.min) : -1 };
    }).filter((x) => x.i >= 0);
    const before = at.filter((x) => !x.inPhase).map((x) => x.i), held = at.filter((x) => x.inPhase).map((x) => x.i);
    expect(before.length).toBeGreaterThan(0);
    expect(held.length).toBeGreaterThan(1);
    for (const h of held) expect(h, `ladder ${before.join(", ")} | ${held.join(", ")}`).toBe(Math.max(...before));
  });

  it("steps each blueprint on along the plan, and a held session in the lighter week never advances", () => {
    const { s } = plan(45);
    const step = (tag: string) => parseBlueprintTag(tag)!;
    const tempo = s.weeks.flatMap((w) => w.items).map((it) => it.blueprint).filter((b): b is string => !!b && b.startsWith("mp-tempo")).map(step);
    expect(tempo.map((x) => x.step)).toEqual([0, 0, 1, 2]);
    expect(tempo.map((x) => x.held)).toEqual([false, true, false, true]);
  });

  it("places a marathon's dress rehearsal 9–13 days before the race, whatever weekday it is on", () => {
    for (let day = 0; day < 7; day++) {
      const { race, s } = plan(45, { raceDay: day });
      const d = s.weeks.flatMap((w) => w.items).filter((it) => it.blueprint?.startsWith("dress-rehearsal"));
      expect(d, `race on weekday ${day}`).toHaveLength(1);
      const out = daysBetween(d[0].date, race);
      expect(out, `race on weekday ${day}`).toBeGreaterThanOrEqual(9);
      expect(out, `race on weekday ${day}`).toBeLessThanOrEqual(13);
      // Never beside the long run.
      expect(s.weeks.flatMap((w) => w.items).filter((it) => it.type === "long").map((it) => it.date)).not.toContain(d[0].date);
    }
  });

  it("leaves a half marathon without a dress rehearsal", () => {
    const { s } = plan(45, { kind: "half" });
    expect(s.weeks.flatMap((w) => w.items).some((it) => it.blueprint?.startsWith("dress-rehearsal"))).toBe(false);
    expect(tagged(s.weeks.flatMap((w) => w.items)).length).toBeGreaterThan(0);
  });

  it("keeps every long run under the ceiling and the 30-day rule, at any volume", () => {
    for (const km of [35, 45, 70]) {
      const { s } = plan(km);
      for (const w of s.eval.weeks) expect(w.spike, `${km} km, ${w.weekStart}`).toBeNull();
      for (const it of s.weeks.flatMap((w) => w.items)) {
        if (it.type !== "long") continue;
        expect(it.km).toBeLessThanOrEqual(Math.min(NEXT.longCeiling.km, (NEXT.longCeiling.min * 60) / REFS.easyPace!) + 0.05);
      }
    }
  });

  it("warns at 35 km a week and never refuses", () => {
    const { s } = plan(35);
    expect(s.weeks.length).toBe(8);
    expect(s.phaseWarnings?.lowWeek).not.toBeNull();
    expect(s.phaseWarnings?.lowWeek?.km).toBeLessThan(RACE_PHASE.warn.weekKm);
    expect(s.phaseWarnings?.shortLong).not.toBeNull();
    expect(plan(70).s.phaseWarnings?.lowWeek).toBeNull();
  });

  it("lands race-day form in the window", () => {
    for (const km of [35, 45, 70]) {
      const f = plan(km).s.eval.race?.formPct;
      expect(f, `${km} km`).toBeGreaterThanOrEqual(COACH.race.low);
      expect(f, `${km} km`).toBeLessThanOrEqual(COACH.race.high);
    }
  });

  it("plans a phase that starts inside it: a half six weeks out uses the bottom of the schedule", () => {
    const { s } = plan(40, { weeks: 6, kind: "half" });
    const tags = tagged(s.weeks.flatMap((w) => w.items)).map((it) => parseBlueprintTag(it.blueprint!)!.id);
    expect(tags).toContain("hmp-repeats");
    expect(tags).toContain("hmp-alternations");
  });

  it("changes nothing without a phase seed", () => {
    const { seed } = plan(45);
    const off = suggestBlock({ ...seed, phase: undefined });
    expect(off.weeks.flatMap((w) => w.items).some((it) => it.blueprint)).toBe(false);
    expect(off.phaseWarnings).toBeNull();
  });

  it("holds every step in an injury and changes nothing but those steps", () => {
    const calm = plan(45, { step: 1, backOff: true }), hurt = plan(45, { step: 1, injury: true });
    const sessions = (x: typeof calm) => x.s.weeks.flatMap((w) => w.items);
    // Same weeks, the key sessions on the same days, same km a week (a held step is shorter, so zone 2 may get one more run).
    const keys = (x: typeof calm) => sessions(x).filter((it) => it.type !== "easy");
    expect(hurt.s.weeks.map((w) => w.targetKm)).toEqual(calm.s.weeks.map((w) => w.targetKm));
    expect(keys(hurt).map((it) => [it.date, it.type])).toEqual(keys(calm).map((it) => [it.date, it.type]));
    expect(keys(hurt).map((it) => it.blueprint?.split("#")[0] ?? null)).toEqual(keys(calm).map((it) => it.blueprint?.split("#")[0] ?? null));
    // Every blueprint stays at the step it was at, tagged held; without injury they step on.
    const tags = (x: typeof calm) => sessions(x).map((it) => it.blueprint).filter((b): b is string => !!b).map((b) => parseBlueprintTag(b)!);
    expect(tags(hurt).length).toBeGreaterThan(0);
    for (const t of tags(hurt)) { expect(t.held).toBe(true); expect(t.step).toBeLessThanOrEqual(1); }
    expect(Math.max(...tags(calm).map((t) => t.step))).toBeGreaterThan(1);
    // The form on race day still lands in the window.
    expect(hurt.s.eval.race?.form).toBeGreaterThanOrEqual(COACH.race.low);
  });

  describe("the taper entry: form at −10 % or better when the taper starts", () => {
    // The lighter week right before the taper, 3 weeks out.
    const pre = (x: ReturnType<typeof plan>) => x.s.weeks.findIndex((w, i) => w.role === "lighter" && x.s.weeks[i + 1]?.role === "taper");

    for (const km of [40, 60, 80]) {
      it(`at ${km} km a week, tired, six weeks out: the week before the taper steps down far enough, at most to ${tune().lighter.beforeTaperMin * 100} % of the week before`, () => {
        const x = plan(km, { weeks: 6, tired: true });
        const p = pre(x);
        expect(p).toBeGreaterThan(0);
        const w = x.s.weeks, e = x.s.eval.weeks;
        expect(e[p].formPct).toBeGreaterThanOrEqual(RACE_PHASE.taperEntry);
        expect(w[p].targetKm).toBeLessThanOrEqual(w[p - 1].targetKm * tune().lighter.beforeTaper + 0.5);
        // The week before as planned (its items, when they come to less than its target: docs/decisions/fartlek-phased-road.md).
        const before = Math.min(w[p - 1].targetKm, weekKm(w[p - 1].items));
        expect(w[p].targetKm).toBeGreaterThanOrEqual(Math.floor(before * tune().lighter.beforeTaperMin * 2) / 2 - 0.5);
        // The taper week is a step down from the week before it, and race-day form lands in its window.
        expect(w[p + 1].targetKm).toBeLessThanOrEqual(w[p].targetKm * TAPER.stepDown + 0.5);
        expect(x.s.eval.race!.formPct).toBeGreaterThanOrEqual(COACH.race.low);
        expect(x.s.eval.race!.formPct).toBeLessThanOrEqual(COACH.race.high);
      });
    }

    it("says so as a try, and the build weeks never go under the peak block's first", () => {
      const x = plan(60, { weeks: 6, tired: true });
      expect(x.s.tries.some((t) => t.id === "entry")).toBe(true);
      // Under 90 % of the week before: the step down is real.
      const q = pre(x);
      expect(x.s.weeks[q].targetKm).toBeLessThan(x.s.weeks[q - 1].targetKm * tune().lighter.beforeTaper);
      const p = pre(x);
      const builds = x.s.weeks.slice(0, p).map((w, i) => ({ ...w, i })).filter((w) => w.role === "build").slice(-3);
      for (const w of builds.slice(1)) expect(w.targetKm).toBeGreaterThanOrEqual(builds[0].targetKm);
    });

    it("is not needed when form is already back, and leaves the week alone when the runner fixed it", () => {
      expect(plan(60).s.tries.some((t) => t.id === "entry")).toBe(false);
      const x = plan(60, { weeks: 6, tired: true });
      const p = pre(x);
      const fixedKm = x.s.weeks.map((w, i) => (i === p ? x.s.weeks[p - 1].targetKm * 0.9 : undefined)) as number[];
      const s = suggestBlock({ ...x.seed, fixedKm });
      expect(s.weeks[p].targetKm).toBe(fixedKm[p]);
    });
  });

  // docs/decisions/fartlek-phased-road.md, step 7: a B race inside the template takes that week's session.
  it("lets a B race inside the template take the week's long run (a half) or its race-pace session (a 10 km)", () => {
    const { seed } = plan(55);
    const week = addDays(MONDAY, 2 * 7), raceDay = addDays(week, 5);
    const withB = (km: number) => {
      const roles = [...seed.roles!]; roles[2] = "race";
      return suggestBlock({ ...seed, roles, otherRaces: [{ date: raceDay, distanceKm: km }] }).weeks[2].items;
    };
    const half = withB(21.1), tenK = withB(10);
    expect(half.some((it) => it.type === "long" && it.blueprint), "half: no template long run").toBe(false);
    expect(tenK.some((it) => it.type === "threshold" && it.blueprint), "10 km: no race-pace session").toBe(false);
    for (const items of [half, tenK]) expect(items.some((it) => it.date === raceDay)).toBe(false);
  });
});
