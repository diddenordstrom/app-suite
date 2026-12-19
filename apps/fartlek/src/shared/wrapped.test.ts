import { describe, expect, it } from "vitest";
import { addDays } from "./dates";
import { beforeAfter, clockNounOf, clockOf, comebackGap, consistencyOf, recordsOf, distanceLine, personaOf, shoesOf, steadyPace, weatherOf, wrappedSeason, type ShoeIn, type WrappedWeek } from "./wrapped";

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
  const clock = { hours: [], days: [], earliest: null, latest: null, lunch: 0.3, morning: 0.08, evening: 0.11 };
  const wk = (km: number, i: number): WrappedWeek => ({ weekStart: addDays("2026-01-05", i * 7), km, low: 0, mid: 0, high: 0, plannedKm: null });
  const base = {
    easyShare: 0.5, thresholdShare: 0.02, clock, plan: null, weeks: Array.from({ length: 30 }, (_, i) => wk(i % 2 ? 10 : 0, i)),
    consistency: { weekStreak: null }, runs: [{ date: "2026-03-03", km: 5, elevationM: 20 }, { date: "2026-03-05", km: 6, elevationM: 30 }], prevKm: 200, weather: null, pbs: 0, gymSessions: 0,
  };
  it("is the sporadic runner when nothing holds and there is no plan", () => {
    const p = personaOf(base);
    expect(p).toEqual({ adj: null, noun: "sporadic", also: [], traits: [{ id: "weeks", value: 15, of: 29 }] });
  });
  it("is a plain runner when there is a plan that was followed less closely", () => {
    expect(personaOf({ ...base, plan: { sessions: 20, done: 12 } }).noun).toBe("any");
  });
  it("adds the calm adjective, or threshold work when the easy share is low", () => {
    expect(personaOf({ ...base, easyShare: 0.66 }).adj).toBe("calm");
    expect(personaOf({ ...base, thresholdShare: 0.08 }).adj).toBe("threshold");
  });
  it("finds a comeback: a long gap followed by weeks of running", () => {
    const weeks = [...Array.from({ length: 20 }, (_, i) => wk(0, i)), ...Array.from({ length: 10 }, (_, i) => wk(20, 20 + i))];
    expect(comebackGap(weeks, 8)).toBe(20);
    expect(personaOf({ ...base, weeks }).noun).toBe("comeback");
    expect(personaOf({ ...base, weeks, prevKm: null }).noun).not.toBe("comeback");
    expect(comebackGap([...weeks.slice(0, 25), ...Array.from({ length: 5 }, (_, i) => wk(0, 25 + i))], 8)).toBe(0);
  });
  it("ranks what holds by its score, the next two are also", () => {
    const weeks = [...Array.from({ length: 20 }, (_, i) => wk(0, i)), ...Array.from({ length: 17 }, (_, i) => wk(20, 20 + i))];
    const p = personaOf({
      ...base, weeks, consistency: { weekStreak: { weeks: 17, from: "2026-05-25", to: "2026-09-14" } }, plan: { sessions: 21, done: 21 },
      clock: { ...clock, lunch: 0.58 }, easyShare: 0.55, thresholdShare: 0.062,
    });
    expect(p.adj).toBe("threshold");
    expect(p.noun).toBe("comeback");
    expect(p.also).toEqual(["lunch", "planner"]);
    expect(p.traits.map((x) => x.id)).toEqual(["threshold", "comeback", "lunch", "planner"]);
  });
  it("sees weekends, hills, long runs, records, gym and the cold", () => {
    const runs = [
      { date: "2026-03-07", km: 20, elevationM: 700 }, { date: "2026-03-14", km: 22, elevationM: 800 }, { date: "2026-03-21", km: 18, elevationM: 600 },
      { date: "2026-03-23", km: 5, elevationM: 50 }, { date: "2026-03-25", km: 5, elevationM: 50 }, ...Array.from({ length: 4 }, (_, i) => ({ date: `2026-04-0${i + 1}`, km: 5, elevationM: 40 })),
    ];
    const weather = { runs: 10, hottest: { tempC: 20, date: "2026-04-01" }, coldest: { tempC: -5, date: "2026-03-07" }, belowZero: 3, belowFive: 4 };
    const p = personaOf({ ...base, runs, weather, pbs: 3, gymSessions: 30 });
    expect(p.also.length).toBe(2);
    const kinds = [p.noun, ...p.also];
    for (const k of kinds) expect(["weekend", "hills", "longrun", "records", "allround", "hardy"]).toContain(k);
    const all = personaOf({ ...base, runs, weather, pbs: 3, gymSessions: 30 });
    expect(new Set([all.noun, ...all.also]).size).toBe(3);
  });
  it("needs 100 km for hills and a plan of 8 sessions for the planner", () => {
    expect(personaOf({ ...base, runs: [{ date: "2026-03-03", km: 50, elevationM: 3000 }] }).noun).toBe("sporadic");
    expect(personaOf({ ...base, plan: { sessions: 7, done: 7 } }).noun).toBe("sporadic");
  });
});

describe("clockNounOf", () => {
  it("names when most runs start, else any", () => {
    expect(clockNounOf({ hours: [], days: [], earliest: null, latest: null, lunch: 0.1, morning: 0.5, evening: 0.2 })).toEqual({ noun: "morning", share: 0.5 });
    expect(clockNounOf({ hours: [], days: [], earliest: null, latest: null, lunch: 0.3, morning: 0.3, evening: 0.3 }).noun).toBe("any");
  });
});

const TO = "2026-12-11";
/** One run every other day for `weeks` weeks back from TO, `km` each. */
const everyOtherDay = (weeks: number, km: (i: number) => number) =>
  Array.from({ length: weeks * 7 }, (_, i) => i).filter((i) => i % 2 === 0).map((i) => ({ date: addDays(TO, -i), km: km(i) }));
const shoe = (name: string, km: number, limitKm: number | null = null, retired = false): ShoeIn =>
  ({ name, model: null, distanceM: km * 1000, limitM: limitKm && limitKm * 1000, firstUsed: null, retired });

describe("steadyPace", () => {
  it("is the mean km per day over six weeks when the weeks are even", () => {
    expect(steadyPace(everyOtherDay(6, () => 10), TO)).toBeCloseTo(5, 1);
  });
  it("leaves out runs before the six weeks", () => {
    expect(steadyPace(everyOtherDay(10, (i) => (i >= 42 ? 100 : 10)), TO)).toBeCloseTo(5, 1);
  });
  it("is null with too few weeks of running, uneven weeks or hardly any running", () => {
    expect(steadyPace(everyOtherDay(4, () => 10), TO)).toBeNull();
    expect(steadyPace(everyOtherDay(6, (i) => (i < 7 ? 80 : 4)), TO)).toBeNull();
    expect(steadyPace(everyOtherDay(6, () => 0.5), TO)).toBeNull();
  });
});

describe("shoesOf", () => {
  it("is null without an active pair", () => {
    expect(shoesOf([], 5)).toBeNull();
    expect(shoesOf([shoe("Old", 900, 700, true)], 5)).toBeNull();
  });
  it("shows the three most used active pairs and counts down for the most worn one with its own limit", () => {
    const s = shoesOf([shoe("A", 400), shoe("B", 500, 650), shoe("C", 100), shoe("D", 50), shoe("Gone", 999, null, true)], 5)!;
    expect(s.pairs.map((p) => p.name)).toEqual(["B", "A", "C"]);
    expect(s.pairs[s.worn].name).toBe("B");
    expect(s.pairs[1]).toMatchObject({ limitKm: 700, ownLimit: false });
    expect(s.countdown).toEqual({ days: 30, kmPerDay: 5 });
    expect(s.tired).toBe(false);
  });
  it("keeps the most worn pair in view even when it is not among the most used", () => {
    const s = shoesOf([shoe("A", 600), shoe("B", 500), shoe("C", 450), shoe("Short", 280, 300)], null)!;
    expect(s.pairs.map((p) => p.name)).toEqual(["A", "B", "Short"]);
    expect(s.pairs[s.worn].name).toBe("Short");
    expect(s.tired).toBe(true);
  });
  it("has no countdown without a steady pace, without the runner's own limit or past the limit", () => {
    expect(shoesOf([shoe("A", 500, 650)], null)!.countdown).toBeNull();
    expect(shoesOf([shoe("A", 500)], 5)!.countdown).toBeNull();
    const over = shoesOf([shoe("A", 700, 650)], 5)!;
    expect(over.countdown).toBeNull();
    expect(over.tired).toBe(true);
  });
  it("turns the heading from 85 % of the limit", () => {
    expect(shoesOf([shoe("A", 594)], 5)!.tired).toBe(false);
    expect(shoesOf([shoe("A", 595)], 5)!.tired).toBe(true);
  });
});

describe("consistencyOf", () => {
  const wk = (weekStart: string, km: number): WrappedWeek => ({ weekStart, km, low: 0, mid: 0, high: 0, plannedKm: null });
  it("finds the longest weeks and days in a row and sums km by month", () => {
    const weeks = [wk("2026-01-05", 0), wk("2026-01-12", 10), wk("2026-01-19", 8), wk("2026-01-26", 0), wk("2026-02-02", 5), wk("2026-02-09", 5), wk("2026-02-16", 5)];
    const runs = [
      { date: "2026-01-13", km: 5 }, { date: "2026-01-14", km: 5 }, { date: "2026-01-15", km: 4 }, { date: "2026-01-15", km: 1 },
      { date: "2026-02-03", km: 5 }, { date: "2026-02-10", km: 5 }, { date: "2026-02-17", km: 5 },
    ];
    const c = consistencyOf(runs, weeks);
    expect(c.weekStreak).toEqual({ weeks: 3, from: "2026-02-02", to: "2026-02-16" });
    expect(c.dayStreak).toEqual({ days: 3, from: "2026-01-13" });
    expect(c.activeDays).toBe(6);
    expect(c.everyWeek).toBe(false);
    expect(c.months.slice(0, 3)).toEqual([15, 15, 0]);
  });
  it("says every week when no whole week since the first run was empty", () => {
    const weeks = [wk("2026-01-05", 0), ...["2026-01-12", "2026-01-19", "2026-01-26", "2026-02-02"].map((d) => wk(d, 6))];
    expect(consistencyOf([{ date: "2026-01-13", km: 6 }], weeks).everyWeek).toBe(true);
    expect(consistencyOf([], []).weekStreak).toBeNull();
  });
});

describe("recordsOf", () => {
  const e = (distanceM: number, timeS: number, date: string, x: { gapTimeS?: number; fine?: boolean } = {}) => ({ distanceM, timeS, date, gapTimeS: x.gapTimeS ?? null, fine: x.fine ?? true });
  it("takes the year's fastest, a personal best against every earlier year and last year's best", () => {
    const [r] = recordsOf([e(5000, 1500, "2024-05-01"), e(5000, 1400, "2025-06-01"), e(5000, 1350, "2026-03-01"), e(5000, 1380, "2026-09-01")], "2026-01-01", "2026-12-12");
    expect(r).toMatchObject({ distanceM: 5000, timeS: 1350, date: "2026-03-01", pb: true, prevYearS: 1400 });
  });
  it("is no personal best without earlier runs, or when an earlier run was faster", () => {
    expect(recordsOf([e(5000, 1350, "2026-03-01")], "2026-01-01", "2026-12-31")[0].pb).toBe(false);
    expect(recordsOf([e(5000, 1300, "2023-03-01"), e(5000, 1350, "2026-03-01")], "2026-01-01", "2026-12-31")[0]).toMatchObject({ pb: false, prevYearS: null });
  });
  it("keeps 400 m only from fine data", () => {
    expect(recordsOf([e(400, 64, "2026-03-01", { fine: false }), e(1000, 200, "2026-03-01", { fine: false })], "2026-01-01", "2026-12-31").map((r) => r.distanceM)).toEqual([1000]);
  });
  it("gives the grade-adjusted time only when the hills cost time", () => {
    const year = ["2026-01-01", "2026-12-31"] as const;
    expect(recordsOf([e(5000, 1400, "2026-03-01", { gapTimeS: 1350 })], ...year)[0].gapTimeS).toBe(1350);
    expect(recordsOf([e(5000, 1400, "2026-03-01", { gapTimeS: 1390 })], ...year)[0].gapTimeS).toBeNull();
  });
});

describe("wrappedSeason (Home's card)", () => {
  it("offers this year from 1 December and last year until 15 January, else nothing", () => {
    expect(wrappedSeason("2026-11-30")).toBeNull();
    expect(wrappedSeason("2026-12-01")).toBe(2026);
    expect(wrappedSeason("2026-12-31")).toBe(2026);
    expect(wrappedSeason("2027-01-15")).toBe(2026);
    expect(wrappedSeason("2027-01-16")).toBeNull();
  });
});
