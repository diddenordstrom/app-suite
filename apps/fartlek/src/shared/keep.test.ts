import { describe, expect, it } from "vitest";
import { KEEP_EASY_MIN, mergeKept, withoutKept } from "./keep";
import { weekWord } from "./coach";
import type { SuggestItem } from "./nextweek";

const it_ = (date: string, type: SuggestItem["type"], km: number): SuggestItem => ({ date, type, km, durationMin: null, steps: null });
// A week from Monday 2035-01-01: gym, threshold Tuesday, easy Wednesday and Thursday, easy Saturday, long Sunday.
const week = [
  { ...it_("2035-01-01", "strength", 0), durationMin: 45 },
  it_("2035-01-02", "threshold", 10), it_("2035-01-03", "easy", 6), it_("2035-01-04", "easy", 6), it_("2035-01-06", "easy", 6), it_("2035-01-07", "long", 18),
];

describe("mergeKept", () => {
  it("puts a kept session on its day in place of the engine's run there, and leaves other kinds", () => {
    const out = mergeKept(week, [it_("2035-01-04", "easy", 8)]);
    expect(out.filter((x) => x.date === "2035-01-04")).toEqual([it_("2035-01-04", "easy", 8)]);
    expect(out.some((x) => x.type === "strength")).toBe(true);
    // The 2 km it adds come off the engine's last easy run.
    expect(out.find((x) => x.date === "2035-01-06")!.km).toBe(4);
  });

  it("keeps other hard sessions off the days next to a kept hard one", () => {
    // Club intervals on Wednesday: Tuesday's threshold becomes an easy run.
    const out = mergeKept(week, [it_("2035-01-03", "threshold", 10)]);
    expect(out.find((x) => x.date === "2035-01-02")).toMatchObject({ type: "easy", steps: null });
    expect(out.filter((x) => x.type === "threshold").map((x) => x.date)).toEqual(["2035-01-03"]);
  });

  it("allows one long run a week: a kept one makes the engine's an easy run of at most half", () => {
    const out = mergeKept(week, [it_("2035-01-06", "long", 20)]);
    expect(out.filter((x) => x.type === "long").map((x) => x.date)).toEqual(["2035-01-06"]);
    // Sunday's long run becomes an easy run of half the kept one (10), which then gives back the km the kept run adds.
    expect(out.find((x) => x.date === "2035-01-07")).toMatchObject({ type: "easy", km: 4 });
  });

  it("never shrinks an easy run under the shortest, and changes nothing without kept sessions", () => {
    const out = mergeKept(week, [it_("2035-01-05", "easy", 30)]);
    expect(out.filter((x) => x.type === "easy" && x.date !== "2035-01-05").every((x) => x.km >= KEEP_EASY_MIN)).toBe(true);
    expect(mergeKept(week, [])).toBe(week);
  });

  it("strips what was posted on a kept day, of the same kind only", () => {
    const posted = mergeKept(week, [it_("2035-01-01", "easy", 5)]);
    const left = withoutKept(posted, [{ date: "2035-01-01", type: "intervals" }]);
    expect(left.filter((x) => x.date === "2035-01-01").map((x) => x.type)).toEqual(["strength"]);
  });
});

describe("weekWord", () => {
  it("reads the whole percent the runner sees", () => {
    expect(weekWord(-9.6)).toBe("building");
    expect(weekWord(-9.4)).toBe("calm");
    expect(weekWord(-25)).toBe("building");
    expect(weekWord(-25.6)).toBe("heavy");
    expect(weekWord(-30.4)).toBe("heavy");
    expect(weekWord(-30.6)).toBe("tooHeavy");
    expect(weekWord(4)).toBe("calm");
  });
});
