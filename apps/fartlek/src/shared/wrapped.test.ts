import { describe, expect, it } from "vitest";
import { beforeAfter, clockOf, distanceLine, personaOf, weatherOf, type WrappedWeek } from "./wrapped";

describe("distanceLine", () => {
  it("says almost when the next road is at most 10 % further", () => {
    expect(distanceLine(449)).toEqual({ kind: "almost", road: expect.objectContaining({ from: "Göteborg", to: "Stockholm" }) });
  });
  it("names the longest road the year covers", () => {
    expect(distanceLine(330)).toEqual({ kind: "from", road: expect.objectContaining({ from: "Jönköping", to: "Stockholm" }), more: false });
    expect(distanceLine(1500)).toMatchObject({ kind: "from", road: { to: "Berlin" }, more: true });
  });
  it("counts marathons under the shortest road and Swedens above the longest", () => {
    expect(distanceLine(50)).toEqual({ kind: "marathons", n: 1.2 });
    expect(distanceLine(4100)).toEqual({ kind: "sweden", times: 2.1 });
    expect(distanceLine(1900)).toMatchObject({ kind: "almost", road: { to: "Treriksröset" } });
  });
});

const week = (weekStart: string, km: number, low: number, mid: number, high: number): WrappedWeek => ({ weekStart, km, low, mid, high, plannedKm: null });

describe("beforeAfter", () => {
  const weeks = [
    week("2026-01-05", 0, 0, 0, 0),
    ...["2026-09-07", "2026-09-14", "2026-09-21", "2026-09-28"].map((w) => week(w, 20, 50, 20, 30)),
    ...["2026-10-05", "2026-10-12", "2026-10-19", "2026-10-26"].map((w) => week(w, 30, 80, 10, 10)),
  ];
  it("compares shares from the first run to the block against the weeks since", () => {
    const r = beforeAfter(weeks, "2026-10-05")!;
    expect(r.before).toMatchObject({ weeks: 4, kmPerWeek: 20, easyShare: 0.5, hardShare: 0.3 });
    expect(r.after).toMatchObject({ weeks: 4, kmPerWeek: 30, easyShare: 0.8, hardShare: 0.1 });
  });
  it("needs four weeks with running on each side, and a block", () => {
    expect(beforeAfter(weeks, "2026-10-19")).toBeNull();
    expect(beforeAfter(weeks, null)).toBeNull();
  });
});

describe("clockOf", () => {
  it("counts start hours and weekdays, Monday first", () => {
    const c = clockOf([
      { startTimeLocal: "2026-12-08 12:05:00", date: "2026-12-08" },
      { startTimeLocal: "2026-12-09 11:57:50", date: "2026-12-09" },
      { startTimeLocal: "2026-12-06 07:09:11", date: "2026-12-06" },
      { startTimeLocal: "2026-12-05 20:28:17", date: "2026-12-05" },
    ]);
    expect(c.hours[12]).toBe(1);
    expect(c.days).toEqual([0, 1, 1, 0, 0, 1, 1]);
    expect([c.earliest, c.latest]).toEqual(["07:09", "20:28"]);
    expect([c.lunch, c.morning, c.evening]).toEqual([0.5, 0.25, 0.25]);
  });
});

describe("weatherOf", () => {
  it("finds the hottest and coldest run and counts the cold ones", () => {
    const runs = [12, 28.44, -2, 3, 15].map((tempC, i) => ({ date: `2026-0${i + 1}-01`, tempC }));
    expect(weatherOf(runs)).toEqual({ runs: 5, hottest: { tempC: 28.4, date: "2026-02-01" }, coldest: { tempC: -2, date: "2026-03-01" }, belowZero: 1, belowFive: 2 });
    expect(weatherOf(runs.slice(0, 4))).toBeNull();
  });
});

describe("personaOf", () => {
  const clock = { hours: [], days: [], earliest: null, latest: null, lunch: 0.64, morning: 0.08, evening: 0.11 };
  it("is the calm lunch runner who follows the plan", () => {
    const p = personaOf({ easyShare: 0.66, thresholdShare: 0.05, clock, plan: { sessions: 18, done: 18 } });
    expect(p).toEqual({ adj: "calm", noun: "lunch", traits: [{ id: "easy", value: 0.66 }, { id: "lunch", value: 0.64 }, { id: "plan", value: 18, of: 18 }] });
  });
  it("falls back to a plain runner when nothing clearly holds", () => {
    const p = personaOf({ easyShare: 0.4, thresholdShare: 0.02, clock: { ...clock, lunch: 0.3 }, plan: null });
    expect(p).toEqual({ adj: null, noun: "any", traits: [] });
  });
  it("takes threshold work when the easy share is low", () => {
    expect(personaOf({ easyShare: 0.5, thresholdShare: 0.08, clock, plan: { sessions: 4, done: 4 } }).adj).toBe("threshold");
  });
});
