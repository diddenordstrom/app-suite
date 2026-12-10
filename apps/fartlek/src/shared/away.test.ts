import { describe, expect, it } from "vitest";
import { awayKm, awayRoles, awayWeek, offStreakBefore, validAway, type AwayPeriod } from "./away";
import { longTrack } from "./raceplan";
import { addDays } from "./dates";

// Known absence (docs/decisions/fartlek-life-calendar.md).
const MON = "2027-02-08";
const p = (from: string, to: string, kind: AwayPeriod["kind"], runs: number | null = null): AwayPeriod => ({ from, to, kind, runs });

describe("awayWeek", () => {
  it("is null for a week nothing touches", () => {
    expect(awayWeek([p("2027-03-01", "2027-03-05", "off")], MON, [2, 5, 0], 0)).toBeNull();
  });

  it("leaves no run days in a week off, and no long run", () => {
    const a = awayWeek([p(MON, addDays(MON, 6), "off")], MON, [2, 5, 0], 0)!;
    expect(a.runDays).toEqual([]);
    expect(a.offDays).toHaveLength(7);
    expect(a.longRunDay).toBeNull();
    expect(a.share).toBe(0);
    expect(a.heavy).toBe(true);
  });

  it("converts a Thursday–Sunday trip into the week's days and moves the long run", () => {
    // Runs Tue, Fri, Sun: only Tuesday is left, the long run goes there.
    const a = awayWeek([p("2027-02-11", "2027-02-14", "off")], MON, [2, 5, 0], 0)!;
    expect(a.runDays).toEqual([2]);
    expect(a.longRunDay).toBe(2);
    expect(a.quality).toBe(false);
    expect(a.share).toBe(0.5);
    expect(a.heavy).toBe(true);
  });

  it("keeps a light week light: one easy day lost of six is not heavy", () => {
    const a = awayWeek([p("2027-02-09", "2027-02-09", "off")], MON, [1, 2, 3, 5, 6, 0], 0)!;
    expect(a.runDays).toEqual([1, 3, 5, 6, 0]);
    expect(a.longRunDay).toBe(0);
    expect(a.heavy).toBe(false);
    expect(a.share).toBeCloseTo(6 / 7, 2);
  });

  it("holds easy days to easy runs and to the runs a week asked for", () => {
    const a = awayWeek([p(MON, addDays(MON, 6), "easy", 3)], MON, [1, 2, 3, 5, 6, 0], 0)!;
    expect(a.runDays).toEqual([1, 2, 3]);
    expect(a.easyDays).toEqual([1, 2, 3]);
    expect(a.longRunDay).toBeNull();
    expect(a.quality).toBe(false);
    expect(a.heavy).toBe(true);
  });

  it("moves the long run off a weekend away to the nearest run day, later first", () => {
    const a = awayWeek([p("2027-02-13", "2027-02-14", "nolong")], MON, [1, 2, 4, 6, 0], 0)!;
    expect(a.runDays).toEqual([1, 2, 4, 6, 0]);
    expect(a.longRunDay).toBe(4);
    expect(a.quality).toBe(true);
  });

  it("keeps the long run and one quality session apart in a key-sessions week", () => {
    const a = awayWeek([p(MON, addDays(MON, 6), "key")], MON, [1, 2, 3, 5, 6, 0], 0)!;
    expect(a.keyOnly).toBe(true);
    expect(a.longRunDay).toBe(0);
    // Wednesday: three days from Sunday's long run either way round the week.
    expect(a.runDays).toEqual([3, 0]);
    expect(a.quality).toBe(true);
    expect(a.heavy).toBe(false);
  });

  it("drops only the easy runs on a few key days", () => {
    const a = awayWeek([p("2027-02-12", "2027-02-14", "key")], MON, [1, 2, 3, 5, 6, 0], 0)!;
    expect(a.keyOnly).toBe(false);
    expect(a.runDays).toEqual([1, 2, 3, 0]);
    expect(a.longRunDay).toBe(0);
  });

  it("caps the week after more than a week off", () => {
    const periods = [p("2027-01-29", "2027-02-07", "off")];
    expect(offStreakBefore(periods, MON)).toBe(10);
    expect(awayWeek(periods, MON, [2, 5, 0], 0)!.back).toBe(true);
    expect(awayWeek([p("2027-02-01", "2027-02-07", "off")], MON, [2, 5, 0], 0)).toBeNull();
  });
});

describe("awayRoles", () => {
  it("makes a heavy build week the lighter week, and the lighter week right after it a build week", () => {
    expect(awayRoles(["build", "build", "build", "lighter"], [false, false, true, false])).toEqual(["build", "build", "lighter", "build"]);
    // Further back the lighter week stays.
    expect(awayRoles(["build", "build", "build", "lighter"], [false, true, false, false])).toEqual(["build", "lighter", "build", "lighter"]);
  });

  it("never touches taper, race or recovery weeks", () => {
    expect(awayRoles(["build", "taper", "race"], [false, true, true])).toEqual(["build", "taper", "race"]);
    expect(awayRoles(["recovery", "lighter"], [true, false])).toEqual(["recovery", "lighter"]);
  });

  it("reads the week before the first", () => {
    expect(awayRoles(["lighter", "build"], [false, false], true)).toEqual(["build", "build"]);
  });
});

describe("awayKm", () => {
  const a = (share: number, heavy: boolean) => ({ weekStart: MON, runDays: [], easyDays: [], offDays: [], longRunDay: null, quality: false, share, heavy, back: false, keyOnly: false });
  it("makes a heavy lighter week a share of the level, never more than a lighter week", () => {
    expect(awayKm(30, "lighter", 60, a(0.5, true), 0.7)).toBe(30);
    expect(awayKm(30, "lighter", 60, a(0.9, true), 0.7)).toBe(42);
    expect(awayKm(30, "lighter", 60, a(0, true), 0.7)).toBe(0);
  });
  it("holds any other week to its share", () => {
    expect(awayKm(60, "build", 60, a(0.85, false), 0.7)).toBe(51);
    expect(awayKm(60, "build", 60, null, 0.7)).toBe(60);
  });
});

describe("the long-run track around absence", () => {
  const raceWeek = "2027-04-19";
  const wk = (wip: number) => addDays(raceWeek, -(wip - 1) * 7);
  it("moves a target off a heavy week a week earlier", () => {
    const t = longTrack(raceWeek, [], [wk(9)]);
    expect(t.at(9)).toBeNull();
    // A week earlier is wip 10 (not a lighter week); wip 11, 7 and 3 are.
    expect(t.at(10)?.km).toBe(30);
    expect(t.lighter(9)).toBe(true);
    expect(t.dropped).toEqual([]);
  });

  it("makes the lighter week after a heavy one a build week, and drops a target with no free week beside it", () => {
    // Weeks 4 and 5 heavy: week 3 (the usual lighter week, right before the taper) is a build week and takes the target of week 4.
    const t = longTrack(raceWeek, [], [wk(4), wk(5)]);
    expect(t.lighter(3)).toBe(false);
    expect(t.at(3)?.km).toBe(30);
    // Weeks 3, 4, 5 heavy as well: the target of week 4 has nowhere to go.
    const u = longTrack(raceWeek, [], [wk(3), wk(4), wk(5)]);
    expect(u.dropped.map((d) => d.wip)).toEqual(expect.arrayContaining([4]));
  });
});

describe("validAway", () => {
  it("checks dates, order, kind and runs", () => {
    expect(validAway(p(MON, MON, "off"))).toBe(true);
    expect(validAway(p("2027-02-09", MON, "off"))).toBe(false);
    expect(validAway({ from: MON, to: MON, kind: "gone" as never })).toBe(false);
    expect(validAway(p(MON, MON, "easy", 9))).toBe(false);
  });
});
