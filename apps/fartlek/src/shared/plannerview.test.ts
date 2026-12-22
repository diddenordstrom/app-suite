import { describe, expect, it } from "vitest";
import { brickFirsts, brickGroups, brickOf, loadStory, parts, passedBy, sportMonth, sumInTime, sumOf, timeOf } from "./plannerview";
import { summarizeWeek } from "./compliance";
import { parseSteps, type StepRefs } from "./steps";
import type { Activity, Workout } from "./types";

const TODAY = "2027-06-10";
let id = 0;
const w = (x: Partial<Workout>): Workout => ({
  id: ++id, date: "2027-06-12", type: "easy", distanceKm: null, durationMin: null, zone2: false, sport: null, notes: null, status: "planned",
  skipReason: null, manualActivityId: null, manualUnlinked: false, steps: null, blueprint: null, ...x,
});
const ride = (x: Partial<Workout> = {}) => w({ type: "cross", sport: "bike", effort: "long", durationMin: 180, ...x });
const swim = (x: Partial<Workout> = {}) => w({ type: "cross", sport: "swim", effort: "easy", distanceKm: 1.8, durationMin: 45, ...x });
const run = (x: Partial<Workout> = {}) => w({ distanceKm: 5, ...x });
const view = (workout: Workout, done = false) => ({ workout, activity: done ? ({} as Activity) : null });

describe("a day's sum", () => {
  it("stands on a coming day with two sessions left, and not where one is done, dropped or behind", () => {
    expect(sumOf([view(ride()), view(run())], "2027-06-12", TODAY)).toHaveLength(2);
    expect(sumOf([view(ride(), true), view(run())], TODAY, TODAY)).toBeNull();
    expect(sumOf([view(ride({ status: "dropped" })), view(run())], TODAY, TODAY)).toBeNull();
    expect(sumOf([view(ride()), view(run())], "2027-06-09", TODAY)).toBeNull();
  });
  it("is time as soon as one isn't a run, and says when it is estimated", () => {
    expect(sumInTime([run(), run()])).toBe(false);
    expect(sumInTime([run(), w({ type: "strength" })])).toBe(true);
    expect(timeOf([ride(), swim()], { thresholdPace: 287, css: null })).toEqual({ s: 13_500, estimated: false });
    expect(timeOf([ride(), run()], { thresholdPace: 287, css: null })).toEqual({ s: 10_800 + 1993, estimated: true });
  });
});

it("a session of an earlier day in the running week is passed by, today's is not", () => {
  expect(passedBy({ workout: run({ date: "2027-06-09" }), outcome: "to_do" }, TODAY)).toBe(true);
  expect(passedBy({ workout: run({ date: TODAY }), outcome: "to_do" }, TODAY)).toBe(false);
  expect(passedBy({ workout: run({ date: "2027-06-09" }), outcome: "done" }, TODAY)).toBe(false);
});

describe("bricks", () => {
  it("offer the day's last session of each other sport that is free", () => {
    const a = ride(), b = ride(), s = swim(), r = run({ id: 0 });
    expect(brickFirsts(r, [s, a, b])).toEqual([s, b]);
    expect(brickFirsts(r, [ride({ date: "2027-06-13" }), ride({ status: "skipped" }), run(), w({ type: "strength" })])).toEqual([]);
  });
  it("are two: no third, and a session's own link stays a choice", () => {
    const a = ride(), r = run({ brickOf: a.id }), day = [a, r];
    expect(brickFirsts(r, day)).toEqual([a]);
    expect(brickFirsts(run({ id: 0 }), day)).toEqual([]);
    expect(brickFirsts(swim({ id: 0 }), day)).toEqual([]);
    expect(brickFirsts(a, [...day, swim()])).toEqual([]);
  });
  it("are parted by a move, a change to the same sport or a deletion, and by nothing else", () => {
    const a = ride(), r = run({ brickOf: a.id }), pair = brickOf([a, r], a.id)!;
    expect(brickOf([a, r], r.id)).toEqual(pair);
    expect(brickOf([a, run()], a.id)).toBeNull();
    expect(parts(pair, { ...a, date: "2027-06-11" })).toBe(true);
    expect(parts(pair, { ...a, type: "easy", sport: null })).toBe(true);
    expect(parts(pair, null)).toBe(true);
    expect(parts(pair, { ...r })).toBe(false);
  });
  it("stand as one group in the day", () => {
    const s = swim(), a = ride(), r = run({ brickOf: a.id });
    expect(brickGroups([s, a, r].map((x) => view(x))).map((g) => g.length)).toEqual([1, 2]);
  });
});

describe("where the load comes from", () => {
  const refs: StepRefs = { thresholdPace: null, thresholdHr: null, zones: null, easyPace: null, sport: "bike", ftp: 245 }, ref = { ftp: 245, css: null, hr: null };
  const story = (text: string) => loadStory(parseSteps(text, "metric", "bike").steps!, "bike", refs, ref);
  it("is said only when more than half of it comes from the hard part", () => {
    expect(story("15 min easy, 3x12 min @95-100% / 5 min easy, 14 min easy")).toEqual({ min: 36, at: "near" });
    expect(story("15 min easy, 5x4 min @115-120% / 3 min easy, 10 min easy")).toEqual({ min: 20, at: "over" });
    expect(story("120 min easy, 2x5 min @95-100% / 5 min easy")).toBeNull();
    expect(story("60 min easy")).toBeNull();
    expect(story("20 min @ftp")).toBeNull();
  });
});

it("a month adds every week up in time, also one with only running", () => {
  const refs = { thresholdPace: 287, css: null };
  const a = summarizeWeek("2027-05-31", [run({ date: "2027-06-01", distanceKm: null, durationMin: 60 })], [], null, TODAY);
  const b = summarizeWeek("2027-06-07", [ride(), swim({ date: "2027-06-08" })], [], null, TODAY);
  const m = sportMonth([a, b], refs, TODAY, false);
  expect(m.rows.map((r) => r.sport)).toEqual(["swim", "bike", "run"]);
  expect([m.doneS, m.soFarS, m.weekS]).toEqual([0, 3600 + 2700, 3600 + 2700 + 10_800]);
  expect(m.status).toBe("behind");
  expect(sportMonth([], refs, TODAY, false).status).toBeNull();
});
