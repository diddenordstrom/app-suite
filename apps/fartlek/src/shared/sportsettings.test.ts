import { describe, expect, it } from "vitest";
import { plainCross, readBounds, readThreshold, thresholdEffect, weekGrid, withSportDays, type ThresholdFields } from "./sportsettings";
import type { CrossDay, SportThreshold } from "./types";

const f = (o: Partial<ThresholdFields>): ThresholdFields => ({ test: true, watts: "", t400: "", t200: "", ftp: "", css: "", hr: "", ...o });
const th = (id: number, effectiveDate: string, o: Partial<SportThreshold> = {}): SportThreshold => ({ id, sport: "bike", effectiveDate, ftp: 238, css: null, hr: 160, test: null, ...o });

const D = "2027-06-10";
describe("readThreshold", () => {
  it("reads a 20-minute test and a typed FTP", () => {
    expect(readThreshold("bike", f({ watts: "258", hr: "162" }), null, D)).toEqual({ ftp: 245, css: null, hr: 162, test: { kind: "ftp20", watts: 258 } });
    expect(readThreshold("bike", f({ test: false, ftp: "250" }), null, D)).toEqual({ ftp: 250, css: null, hr: null, test: null });
    expect(readThreshold("bike", f({ watts: "20" }), null, D).error?.key).toBe("tri.threshold.badWatts");
    expect(readThreshold("bike", f({ watts: "abc" }), null, D).error?.key).toBe("tri.threshold.badWatts");
    expect(readThreshold("bike", f({ test: false, ftp: "900" }), null, D).error?.key).toBe("tri.settings.badFtp");
    expect(readThreshold("bike", f({ watts: "258", hr: "20" }), null, D).error?.key).toBe("tri.settings.badHr");
  });

  it("reads two times and a typed CSS, also with a dot for the colon", () => {
    expect(readThreshold("swim", f({ t400: "7:12", t200: "3:24" }), null, D)).toEqual({ ftp: null, css: 114, hr: null, test: { kind: "css", t400: 432, t200: 204 } });
    expect(readThreshold("swim", f({ t400: "7.12", t200: "3,24" }), null, D).css).toBe(114);
    expect(readThreshold("swim", f({ test: false, css: "1:54" }), null, D)).toMatchObject({ css: 114, test: null });
    expect(readThreshold("swim", f({ test: false, css: "0:20" }), null, D).error?.key).toBe("tri.settings.badCss");
  });

  it("says what is wrong with two times", () => {
    const err = (t400: string, t200: string) => readThreshold("swim", f({ t400, t200 }), null, D).error?.key;
    expect(err("7:12", "")).toBe("tri.threshold.badTimes");
    expect(err("3:24", "7:12")).toBe("tri.threshold.swapped");
    expect(err("6:48", "3:24")).toBe("tri.threshold.easy200");
    expect(err("2:50", "1:22")).toBe("tri.threshold.badTimes"); // faster than the server takes
  });

  it("keeps the number when only the heart rate is changed", () => {
    const old = th(1, "2027-05-24", { ftp: 245, test: { kind: "ftp20", watts: 258 } });
    expect(readThreshold("bike", f({ hr: "165" }), old, D)).toEqual({ ftp: 245, css: null, hr: 165, test: null });
    expect(readThreshold("bike", f({ hr: "165" }), old, old.effectiveDate).test).toEqual(old.test);
    expect(readThreshold("bike", f({ test: false, ftp: "245", hr: "165" }), old, old.effectiveDate).test).toEqual(old.test);
    expect(readThreshold("swim", f({ test: false, css: "1:54" }), th(1, "2027-05-24", { ftp: null, css: 113.5 }), D).css).toBe(113.5);
    expect(readThreshold("bike", f({ hr: "165" }), null, D)).toEqual({ ftp: null, css: null, hr: 165, test: null });
    expect(readThreshold("bike", f({}), null, D)).toEqual({ ftp: null, css: null, hr: null, test: null });
  });
});

describe("thresholdEffect", () => {
  const list = [th(1, "2027-03-01"), th(2, "2027-06-01", { ftp: 250 })];
  it("knows what it changes from, whether it covers everything before, and what takes over", () => {
    expect(thresholdEffect([], "2027-05-24")).toEqual({ old: null, first: true, next: null });
    expect(thresholdEffect(list, "2027-06-10")).toEqual({ old: list[1], first: false, next: null });
    expect(thresholdEffect(list, "2027-05-24")).toEqual({ old: list[0], first: false, next: "2027-06-01" });
    expect(thresholdEffect(list, "2027-01-01")).toEqual({ old: list[0], first: true, next: "2027-03-01" });
  });
  it("replaces one from the same day: the only one replaced is still the first", () => {
    expect(thresholdEffect([list[0]], "2027-03-01")).toEqual({ old: list[0], first: true, next: null });
  });
});

describe("readBounds", () => {
  const auto = [135, 184, 221, 257];
  it("stays automatic when nothing is typed or nothing is changed", () => {
    expect(readBounds(["", "", "", ""], auto, "watts")).toBeNull();
    expect(readBounds(auto.map(String), auto, "watts")).toBeNull();
    expect(readBounds(auto.map(String), null, "watts")).toEqual(auto);
  });
  it("wants four that rise, or paces that get faster", () => {
    expect(readBounds(["140", "184", "221", "257"], auto, "watts")).toEqual([140, 184, 221, 257]);
    expect(readBounds(["140", "", "221", "257"], auto, "watts")).toBeUndefined();
    expect(readBounds(["190", "184", "221", "257"], auto, "watts")).toBeUndefined();
    expect(readBounds(["130", "144", "154", "300"], null, "hr")).toBeUndefined();
    expect(readBounds(["2:15", "2:02", "1:56", "1:52"], [131, 122, 116, 112], "pace")).toEqual([135, 122, 116, 112]);
    expect(readBounds(["1:52", "1:56", "2:02", "2:15"], null, "pace")).toBeUndefined();
  });
});

describe("the sports' days", () => {
  const days: CrossDay[] = [{ day: 2, min: 75, sport: "bike" }, { day: 2, min: 30, sport: "swim" }, { day: 2, min: 20 }];
  it("replaces one sport's and keeps the rest of the day", () => {
    expect(withSportDays(days, "bike", [{ day: 2, min: 90 }, { day: 6, min: 180 }])).toEqual([
      { day: 2, min: 30, sport: "swim" }, { day: 2, min: 20 }, { day: 2, min: 90, sport: "bike" }, { day: 6, min: 180, sport: "bike" }]);
    expect(withSportDays(days, "bike", [])).toEqual(days.slice(1));
    expect(plainCross(days)).toEqual([{ day: 2, min: 20 }]);
  });
});

describe("weekGrid", () => {
  const week = {
    runDays: [0, 3, 4, 6], longRunDay: 0, gymDays: [1], gymMin: 45 as const,
    crossDays: [{ day: 1, min: 45, sport: "swim" }, { day: 2, min: 75, sport: "bike" }, { day: 3, min: 55, sport: "swim" }, { day: 4, min: 60, sport: "bike" }, { day: 5, min: 35, sport: "swim" }, { day: 6, min: 180, sport: "bike" }] as CrossDay[],
  };
  it("sums what is beyond running and counts a day's sports", () => {
    const g = weekGrid(week, ["bike", "swim"]);
    expect(g.rows.map((r) => r.sport)).toEqual(["bike", "swim", "gym"]);
    expect(g.run).toEqual(["long", null, null, "run", "run", null, "run"]);
    expect(g.otherMin).toBe(495);
    expect(g.perDay).toEqual([1, 2, 1, 2, 2, 1, 2]);
  });
  it("leaves out a sport that is off and shows other training when there is some", () => {
    const g = weekGrid({ ...week, crossDays: [...week.crossDays, { day: 5, min: 40 }] }, ["bike"]);
    expect(g.rows.map((r) => [r.sport, r.min[5]])).toEqual([["bike", null], ["gym", null], ["other", 40]]);
    expect(g.otherMin).toBe(75 + 60 + 180 + 45 + 40);
  });
});
