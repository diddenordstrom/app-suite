import { describe, expect, it } from "vitest";
import {
  autoCriticalPower, extractPowerEfforts, fitCriticalPower, powerFromThreeMinute, powerLoad, powerStats, powerZoneSecs, powerZonesFromCp, resolveCp, type DatedPowerEffort,
} from "./power";
import { DEFAULT_POWER, type Stream } from "./types";

const powerStream = (watts: (number | null)[], step = 1): Stream => ({
  t: watts.map((_, i) => i * step), hr: watts.map(() => null), speed: watts.map(() => 3), alt: watts.map(() => null), power: watts,
});

describe("critical power", () => {
  it("recovers CP and W′ from exact efforts", () => {
    // CP 250 W, W′ 20 kJ: P = CP + W′ / t.
    const efforts = [180, 360, 720].map((durationS) => ({ durationS, watts: 250 + 20000 / durationS }));
    const fit = fitCriticalPower(efforts)!;
    expect(fit.cp).toBe(250);
    expect(fit.wPrimeJ).toBe(20000);
    expect(fit.r2).toBe(1);
  });
  it("rejects efforts too alike in length, out of range, or giving a negative W′", () => {
    expect(fitCriticalPower([{ durationS: 300, watts: 300 }, { durationS: 330, watts: 290 }])).toBeNull();
    expect(fitCriticalPower([{ durationS: 60, watts: 400 }, { durationS: 300, watts: 300 }])).toBeNull();
    expect(fitCriticalPower([{ durationS: 180, watts: 250 }, { durationS: 720, watts: 300 }])).toBeNull();
  });
  it("reads the 3-minute test", () => {
    expect(powerFromThreeMinute(300, 250)).toEqual({ cp: 250, wPrimeJ: 9000, r2: null });
  });
  const eff = (durationS: number, watts: number, date: string): DatedPowerEffort => ({ activityId: `a${durationS}`, date, durationS, watts, startS: 0 });
  const runs = [180, 300, 480, 720].map((d) => eff(d, 250 + 20000 / d, "2026-11-20"));
  it("fits automatically from the best 3–12 min efforts of the last 84 days, and needs three durations", () => {
    expect(autoCriticalPower(runs, "2026-12-01")?.cp).toBe(250);
    expect(autoCriticalPower(runs, "2027-03-01")).toBeNull(); // older than 84 days
    expect(autoCriticalPower(runs.slice(0, 2), "2026-12-01")).toBeNull();
  });
  it("resolves by the chosen source", () => {
    expect(resolveCp(DEFAULT_POWER, runs, [], "2026-12-01")?.source).toBe("auto");
    expect(resolveCp({ ...DEFAULT_POWER, source: "manual", manualCp: 270 }, runs, [], "2026-12-01")).toMatchObject({ cp: 270, wPrimeJ: null });
    expect(resolveCp({ ...DEFAULT_POWER, source: "manual" }, runs, [], "2026-12-01")).toBeNull();
    const tests = [{ date: "2026-10-01", cp: 240, wPrimeJ: 15000 }, { date: "2026-12-05", cp: 260, wPrimeJ: 16000 }];
    expect(resolveCp({ ...DEFAULT_POWER, source: "test" }, [], tests, "2026-12-01")?.cp).toBe(240);
    expect(resolveCp({ ...DEFAULT_POWER, source: "test" }, [], tests, "2026-12-10")?.cp).toBe(260);
    expect(resolveCp({ ...DEFAULT_POWER, source: "test" }, [], tests, "2026-09-01")).toBeNull();
  });
});

describe("power zones and time in them", () => {
  it("are 78/88/95/102 % of CP", () => {
    expect(powerZonesFromCp(300)).toEqual([234, 264, 285, 306]);
  });
  it("count seconds per zone, skipping missing and zero power", () => {
    const b = powerZonesFromCp(300);
    expect(powerZoneSecs(powerStream([200, 250, 280, 300, 400, 0, null], 5), b)).toEqual([5, 5, 5, 5, 5]);
  });
});

describe("best power efforts and normalized power", () => {
  it("finds the best average power per duration, over moving time", () => {
    const w = [...Array(60).fill(200), ...Array(120).fill(300), ...Array(61).fill(200)];
    const e = extractPowerEfforts(powerStream(w), [60, 120, 240]);
    expect(e.find((x) => x.durationS === 60)).toMatchObject({ watts: 300, startS: 60 });
    expect(e.find((x) => x.durationS === 120)?.watts).toBe(300);
    expect(e.find((x) => x.durationS === 240)?.watts).toBe(250);
  });
  it("gives nothing without power", () => {
    expect(extractPowerEfforts({ ...powerStream([1, 2, 3]), power: undefined })).toEqual([]);
    expect(powerStats({ ...powerStream([1]), power: undefined })).toBeNull();
  });
  it("normalized power equals the average for steady power and exceeds it for variable power", () => {
    expect(powerStats(powerStream(Array(300).fill(250)))).toMatchObject({ avg: 250, np: 250 });
    const v = powerStats(powerStream([...Array(150).fill(150), ...Array(150).fill(350)]))!;
    expect(v.avg).toBe(250);
    expect(v.np).toBeGreaterThan(250);
  });
});

describe("power load", () => {
  it("is 100 for an hour at CP, and grows with the square of intensity", () => {
    expect(powerLoad(3600, 280, 280)).toBe(100);
    expect(powerLoad(1800, 280, 280)).toBe(50);
    expect(powerLoad(3600, 196, 280)).toBe(49);
    expect(powerLoad(3600, 600, 280)).toBe(144); // intensity held to 1.2
  });
});
