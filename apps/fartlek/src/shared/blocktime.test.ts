import { describe, expect, it } from "vitest";
import { draftMinutes, goalBody, goalDraft, hourCost, lastByHand, shareGoal, type BlockTime, type WeekShareInput } from "./blocktime";

/** A block in time (docs/decisions/fartlek-triathlon.md): the goal over its weeks, what an hour costs, and the goal as it is typed. */
const weeks = (n: number, o: Record<number, Partial<WeekShareInput>> = {}): WeekShareInput[] => Array.from({ length: n }, (_, i) => ({ set: null, lighter: false, ...o[i] }));
const mins = (x: ReturnType<typeof shareGoal>) => x.map((w) => w.min);
const sum = (x: ReturnType<typeof shareGoal>) => x.reduce((s, w) => s + (w.min ?? 0), 0);

describe("shareGoal", () => {
  it("adds up to the goal for any goal and length", () => {
    for (const goal of [45, 400, 1234, 2880, 5400, 99_999]) for (const n of [1, 2, 3, 5, 8, 13]) for (const build of [0, 2, 3]) {
      const s = shareGoal(goal, weeks(n), "build", build);
      expect(sum(s), `${goal} over ${n}, ${build}:1`).toBe(goal);
    }
  });
  it("ramps gently and makes every lighter week about two thirds of the one before", () => {
    const s = shareGoal(5400, weeks(8), "build", 3);
    expect(s.map((w) => w.lighter)).toEqual([false, false, false, true, false, false, false, true]);
    const build = s.filter((w) => !w.lighter).map((w) => w.min!);
    for (let i = 1; i < build.length; i++) { expect(build[i]).toBeGreaterThanOrEqual(build[i - 1]); expect(build[i] / build[i - 1]).toBeLessThan(1.1); }
    for (const i of [3, 7]) expect(s[i].min! / s[i - 1].min!).toBeCloseTo(2 / 3, 1);
    expect(mins(s).every((m) => m! % 30 === 0)).toBe(true);
  });
  it("follows the weeks the runner marked, and counts the rhythm from them", () => {
    expect(shareGoal(5400, weeks(8, { 2: { lighter: true }, 6: { lighter: true } }), "build", 3).flatMap((w, i) => (w.lighter ? [i] : []))).toEqual([2, 6]);
    expect(shareGoal(5400, weeks(8, { 1: { lighter: true } }), "build", 3).flatMap((w, i) => (w.lighter ? [i] : []))).toEqual([1, 5]);
  });
  it("leaves the runner's own minutes alone and shares out what is left", () => {
    const s = shareGoal(3000, weeks(4, { 1: { set: 300 } }), "build", 3);
    expect(s[1]).toEqual({ min: 300, set: true, lighter: true });
    expect(sum(s)).toBe(3000);
    // Everything is spoken for: the other weeks say nothing rather than nought.
    expect(mins(shareGoal(600, weeks(3, { 0: { set: 700 } }), "build", 3))).toEqual([700, null, null]);
  });
  it("never moves a week that is over because one ahead was set", () => {
    const over = { 0: { past: true }, 1: { past: true } };
    const before = mins(shareGoal(5400, weeks(8, over), "build", 3)), after = shareGoal(5400, weeks(8, { ...over, 4: { set: 300 } }), "build", 3);
    expect(mins(after).slice(0, 2)).toEqual(before.slice(0, 2));
    expect(after[5].min!).toBeGreaterThan(before[5]!);
    expect(sum(after)).toBe(5400);
  });
  it("falls through a taper, is even in recovery, and is empty without a goal", () => {
    const [a, b] = mins(shareGoal(900, weeks(2), "taper", 3));
    expect(a!).toBeGreaterThan(b!);
    expect(mins(shareGoal(600, weeks(2), "recovery", 1))).toEqual([300, 300]);
    expect(mins(shareGoal(null, weeks(3, { 2: { set: 240 } }), "build", 2))).toEqual([null, null, 240]);
  });
});

describe("hourCost", () => {
  const row = (sport: BlockTime["rows"][number]["sport"], h: number, load: number) => ({ sport, doneS: h * 3600, load, goalMin: null });
  it("names the sport whose hours cost more, against the biggest one that costs less", () => {
    expect(hourCost([row("swim", 7, 300), row("bike", 15, 750), row("run", 9, 600), row("gym", 3, 80)])).toEqual({ sport: "run", than: "bike", timePct: 26, loadPct: 35 });
  });
  it("says nothing when the hours cost the same, or there is too little to tell", () => {
    expect(hourCost([row("bike", 10, 500), row("run", 5, 255)])).toBeNull();
    expect(hourCost([row("bike", 10, 400), row("run", 1, 90)])).toBeNull();
    expect(hourCost([row("run", 10, 600), row("gym", 8, 100)])).toBeNull();
    expect(hourCost([])).toBeNull();
  });
});

describe("the goal as typed", () => {
  const same = (v: number) => v;
  const block = { goalKm: null, goalSports: { swim: 1200, bike: 2520, run: 1690 } };
  it("starts from the block's goal and saves the same back", () => {
    const d = goalDraft(block, same, ",");
    expect(d).toMatchObject({ kind: "sports", sports: { swim: "20", bike: "42", run: "28,2" }, hours: "90,2" });
    expect(goalBody(goalDraft({ goalKm: null, goalMin: 5400 }, same), same)).toEqual({ goalKm: null, goalMin: 5400, goalSports: null });
  });
  it("sends only the kind that is chosen, and keeps the others in the draft", () => {
    const d = { ...goalDraft(block, same), km: "120,5", hours: "80" };
    expect(goalBody({ ...d, kind: "km" }, (v) => v * 2)).toEqual({ goalKm: 241, goalMin: null, goalSports: null });
    expect(goalBody({ ...d, kind: "hours" }, same)).toEqual({ goalKm: null, goalMin: 4800, goalSports: null });
    expect(goalBody({ ...d, kind: "none" }, same)).toEqual({ goalKm: null, goalMin: null, goalSports: null });
  });
  it("tells empty from unreadable", () => {
    const d = { ...goalDraft(block, same), kind: "sports" as const };
    const empty = { ...d, sports: { swim: "", bike: " ", run: "" } };
    expect(draftMinutes(empty)).toBeNull();
    expect(goalBody(empty, same)).toEqual({ goalKm: null, goalMin: null, goalSports: null });
    expect(goalBody({ ...d, sports: { ...d.sports, run: "abc" } }, same)).toBeNull();
    expect(goalBody({ ...d, sports: { ...d.sports, run: "" } }, same)).toMatchObject({ goalSports: { swim: 1200, bike: 2520 } });
  });
});

it("the latest block that says its kind decides which way a new one opens", () => {
  const b = (startWeek: string, o: { goalKm?: number; time?: object; key?: number } = {}) => ({ startWeek, goalKm: o.goalKm ?? null, summary: { ...(o.time ? { time: o.time } : {}), key: { total: o.key ?? 0 }, volume: { totalKm: 0 } } });
  const hand = b("2027-03-01", { time: {} }), empty = b("2027-05-03");
  expect(lastByHand([hand, empty])).toBe(true);
  expect(lastByHand([hand, b("2027-04-05", { key: 6 }), empty])).toBe(false);
  expect(lastByHand([b("2027-04-05", { goalKm: 200 }), hand])).toBe(false);
  expect(lastByHand([])).toBe(false);
});
