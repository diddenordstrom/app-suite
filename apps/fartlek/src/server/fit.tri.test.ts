import { afterEach, describe, expect, it, vi } from "vitest";
import { Encoder, Profile } from "@garmin/fitsdk";
import { fitLegs, fitSummary, parseFit, typeKeyOf } from "./providers/fit";
import type * as SwimFit from "./providers/swimfit";
import { FIXTURE_START, openWaterFit, poolFit, rideFit, trainerFit, triFit } from "./fitfixtures";
import { mapIcuActivity } from "./providers/intervalsicu";
import { extractPowerEfforts, MAX_BIKE_POWER, powerStats } from "../shared/power";

/** Lets a test break the reading of a swim's lengths. */
const swimfit = vi.hoisted(() => ({ broken: false }));
vi.mock("./providers/swimfit", async (original) => {
  const m = await original<typeof SwimFit>();
  return { ...m, swimExtras: (...a: Parameters<typeof m.swimExtras>) => { if (swimfit.broken) throw new Error("odd lengths"); return m.swimExtras(...a); } };
});
afterEach(() => { swimfit.broken = false; });

type Mesg = Parameters<InstanceType<typeof Encoder>["onMesg"]>[1];
const at = (s: number) => new Date(FIXTURE_START.getTime() + s * 1000);
/** Any messages as a file, for what the fixtures don't cover. */
function fitOf(mesgs: [keyof typeof Profile.MesgNum, Record<string, unknown>][]): Uint8Array {
  const enc = new Encoder();
  enc.onMesg(Profile.MesgNum.FILE_ID, { type: "activity", manufacturer: "development", product: 0, timeCreated: at(0), serialNumber: 1 } as unknown as Mesg);
  for (const [n, m] of mesgs) enc.onMesg(Profile.MesgNum[n] as number, m as unknown as Mesg);
  return enc.close();
}
/** Run, ride, run: 60 s each, told apart by heart rate. */
const duathlon = (localTime = true) => fitOf([
  ...(["running", "cycling", "running"] as const).flatMap((sport, i) => {
    const x = { startTime: at(i * 60), timestamp: at(i * 60 + 60), totalElapsedTime: 60.4, totalTimerTime: 60, totalDistance: 200 + i, sport };
    return [...Array.from({ length: 60 }, (_, s) => ["RECORD", { timestamp: at(i * 60 + s), heartRate: 100 + i * 10, cadence: 80 }] as [("RECORD"), Record<string, unknown>]), ["LAP", x], ["SESSION", x]] as [keyof typeof Profile.MesgNum, Record<string, unknown>][];
  }),
  ...(localTime ? [["ACTIVITY", { timestamp: at(180), localTimestamp: Math.round(at(180).getTime() / 1000) - 631065600 + 3600 }] as [keyof typeof Profile.MesgNum, Record<string, unknown>]] : []),
]);

describe("a ride's FIT file", () => {
  it("has rpm, not doubled as a run's steps are, and a run is still doubled", () => {
    const d = parseFit(rideFit());
    expect(d.laps.map((l) => l.cadence)).toEqual([88.5, 88.5]);
    expect(d.stream!.cad![0]).toBeNull(); // coasting
    expect(d.stream!.cad![10]).toBe(89);
    const run = fitOf([["RECORD", { timestamp: at(0), cadence: 85, fractionalCadence: 0.5 }], ["LAP", { startTime: at(0), timestamp: at(9), totalTimerTime: 9, avgCadence: 85, avgFractionalCadence: 0.5, sport: "running" }]]);
    expect(parseFit(run)).toMatchObject({ laps: [{ cadence: 171 }], stream: { cad: [171] } });
    // The activity's own sport decides when it is known.
    expect(parseFit(rideFit(), 5, { hint: { sport: "run" } }).laps[0].cadence).toBe(177);
  });

  it("has laps with power, speed, heart rate and height", () => {
    const d = parseFit(rideFit());
    expect(d.laps[0]).toEqual({ index: 0, distanceM: 2700, durationS: 300, avgHr: 140, startS: 0, trigger: "manual", maxHr: 150, cadence: 88.5, elevGain: null, elevLoss: null, avgPower: 201, normPower: 205, maxPower: 300 });
    expect([d.stream!.hr[2], d.stream!.speed[2], d.stream!.alt[2], d.stream!.power![2]]).toEqual([140, 9, 50, 201]);
    expect("swim" in d).toBe(false);
  });

  it("works out a lap's watts from the samples when the lap has none", () => {
    const d = parseFit(fitOf([
      ...Array.from({ length: 120 }, (_, s) => ["RECORD", { timestamp: at(s), power: s < 60 ? 100 : 300 }] as ["RECORD", Record<string, unknown>]),
      ["LAP", { startTime: at(0), timestamp: at(60), totalElapsedTime: 60, totalTimerTime: 60, sport: "cycling" }],
      ["LAP", { startTime: at(60), timestamp: at(120), totalElapsedTime: 60, totalTimerTime: 60, sport: "cycling" }],
      ["SESSION", { startTime: at(0), timestamp: at(120), totalTimerTime: 120, sport: "cycling" }],
    ]));
    expect(d.laps.map((l) => [l.avgPower, l.normPower, l.maxPower])).toEqual([[100, 100, 100], [300, 300, 300]]);
  });

  it("takes a sprint above a runner's limit, and leaves an impossible or invalid value out", () => {
    const sprint = parseFit(rideFit({ watts: (s) => (s >= 100 && s < 110 ? 1800 : 200) }), 1).stream!;
    expect(sprint.power![105]).toBe(1800);
    expect(extractPowerEfforts(sprint, [10], MAX_BIKE_POWER)[0].watts).toBe(1800);
    expect(extractPowerEfforts(sprint, [10])[0].watts).toBeLessThan(1500); // a run's limit is as it was
    const bad = parseFit(rideFit({ bad: true }), 1).stream!;
    expect(bad.power!.slice(2, 6)).toEqual([202, null, null, 202]);
    expect(powerStats(bad, MAX_BIKE_POWER)).toMatchObject({ avg: 201, np: 201 });
  });

  it("reads a trainer ride without speed, distance or height", () => {
    const d = parseFit(trainerFit());
    expect(d.laps[0]).toMatchObject({ distanceM: 0, durationS: 300, avgPower: 201 });
    expect(d.stream!.speed.every((v) => v == null)).toBe(true);
    expect(d.stream!.power![0]).toBe(201);
    expect(fitSummary(trainerFit())).toMatchObject({ typeKey: "indoor_cycling", distanceM: 0, durationS: 600 });
  });

  it("falls back on the watch's totals when no sample has watts", () => {
    const f = fitOf([["RECORD", { timestamp: at(0), heartRate: 120 }], ["SESSION", { startTime: at(0), timestamp: at(9), totalTimerTime: 9, sport: "cycling", avgPower: 180, normalizedPower: 190 }]]);
    expect(parseFit(f).power).toEqual({ avg: 180, np: 190 });
    expect(parseFit(rideFit()).power).toBeUndefined();
  });

  it("names the kinds of ride and swim as Garmin does", () => {
    expect(["road", "mountain", "gravelCycling", "virtualActivity", "spin", "indoorCycling", "generic", 99].map((s) => typeKeyOf("cycling", s)))
      .toEqual(["road_biking", "mountain_biking", "gravel_cycling", "virtual_ride", "indoor_cycling", "indoor_cycling", "cycling", "cycling"]);
    expect([typeKeyOf("eBiking", "generic"), typeKeyOf("fitnessEquipment", "indoorCycling"), typeKeyOf("swimming", "openWater")]).toEqual(["e_biking", "indoor_cycling", "open_water_swimming"]);
    // An e-bike's rpm isn't doubled either.
    expect(parseFit(fitOf([["RECORD", { timestamp: at(0), cadence: 70 }], ["SESSION", { startTime: at(0), sport: "eBiking" }]])).stream!.cad).toEqual([70]);
  });
});

describe("a pool swim's FIT file", () => {
  it("has every length, and the rest at the wall is not time swum", () => {
    const d = parseFit(poolFit());
    expect(d.swim).toMatchObject({ poolM: 25, unit: "m", swimS: 180 });
    expect(d.swim!.lengths).toHaveLength(7);
    expect(d.swim!.lengths[1]).toEqual({ startS: 24, durationS: 25, active: true, lap: 0, stroke: "freestyle", strokes: 10 });
    expect(d.swim!.lengths[4]).toEqual({ startS: 100, durationS: 60, active: false, lap: 1, stroke: null, strokes: null });
    expect(d.laps.map((l) => [l.durationS, l.swimS, l.activeLengths, l.stroke])).toEqual([[100, 100, 4, "freestyle"], [60, 0, 0, undefined], [80, 80, 2, "drill"]]);
    expect("avgPower" in d.laps[0]).toBe(false);
    // The curve's speed comes from the lengths: 25 m in 24 s, none at the wall.
    expect([d.stream!.speed[0], d.stream!.speed[d.stream!.t.indexOf(120)], d.stream!.hr[0]]).toEqual([1.04, 0, 130]);
  });

  it("drills have no strokes, never 0, and count as swum also when the watch saw no lengths", () => {
    expect(parseFit(poolFit()).swim!.lengths.slice(5).map((l) => [l.stroke, l.strokes])).toEqual([["drill", null], ["drill", null]]);
    for (const oneLap of [false, true]) {
      const d = parseFit(poolFit({ drill: "none", oneLap }));
      expect(d.swim!.swimS, `one lap: ${oneLap}`).toBe(180);
      expect(d.swim!.lengths).toHaveLength(5);
    }
    expect(parseFit(poolFit({ drill: "none" })).laps[2]).toMatchObject({ swimS: 80, distanceM: 50 });
    expect(parseFit(poolFit({ drill: "none" })).laps[2].activeLengths).toBeUndefined(); // 0 would say rest
  });

  it("one lap for the whole swim, a late first record and no records at all give the same time", () => {
    for (const o of [{ oneLap: true }, { paired: true }, { noRecords: true }, { paired: true, noRecords: true }]) {
      const d = parseFit(poolFit(o));
      expect(d.swim, JSON.stringify(o)).toMatchObject({ swimS: 180, lengths: [{ startS: 0 }, { startS: 24 }, {}, {}, {}, {}, {}] });
      expect(d.laps[0].startS).toBe(0);
      expect(d.stream!.speed[0]).toBe(1.04);
    }
    expect(parseFit(poolFit({ oneLap: true })).laps).toMatchObject([{ durationS: 240, swimS: 180, activeLengths: 6, stroke: "mixed" }]);
  });

  it("an unknown stroke is no stroke, and the length still counts", () => {
    const d = parseFit(poolFit({ oddStroke: true }));
    expect(d.swim).toMatchObject({ swimS: 180, lengths: [{ stroke: null, strokes: 10, active: true }, {}, {}, {}, {}, {}, {}] });
  });

  it("reads yards, and works the pool out from the distance when the file has none", () => {
    const swim = (session: Record<string, unknown>) => parseFit(fitOf([
      ...[0, 1].map((i) => ["LENGTH", { messageIndex: i, startTime: at(i * 20), timestamp: at(i * 20 + 20), totalTimerTime: 20, lengthType: "active" }] as ["LENGTH", Record<string, unknown>]),
      ["SESSION", { startTime: at(0), timestamp: at(40), totalTimerTime: 40, sport: "swimming", subSport: "lapSwimming", ...session }],
    ])).swim;
    expect(swim({ poolLength: 22.86, poolLengthUnit: "statute", totalDistance: 45.72 })).toMatchObject({ poolM: 22.86, unit: "yd", swimS: 40 });
    expect(swim({ totalDistance: 50 })).toMatchObject({ poolM: 25, unit: null });
    expect(swim({ totalDistance: 5000 })).toMatchObject({ poolM: null, swimS: 40 });
  });

  it("open water has no pool or lengths, its own speed and strokes, and all of it is swum", () => {
    const d = parseFit(openWaterFit());
    expect(d.swim).toEqual({ poolM: null, unit: null, swimS: 600, lengths: [] });
    expect(d.laps).toMatchObject([{ cadence: 28, swimS: 600 }]);
    expect(d.laps[0].activeLengths).toBeUndefined();
    expect([d.stream!.speed[3], d.stream!.cad![3]]).toEqual([1.2, 28]);
  });

  it("odd lengths cost only the lengths: laps, curve and file are kept", () => {
    swimfit.broken = true;
    vi.spyOn(console, "warn").mockImplementationOnce(() => {});
    const file = poolFit(), d = parseFit(file);
    expect(d.swim).toBeNull();
    expect(d.laps).toHaveLength(3);
    expect(d.stream!.hr[0]).toBe(130);
    expect(d.fit).toEqual(file);
  });

  it("a file cut off keeps what came through and claims no time swum", () => {
    const whole = poolFit(), cut = parseFit(whole.slice(0, Math.floor(whole.length * 0.6)), 5, { hint: { sport: "swim" } });
    expect(cut.swim!.swimS).toBeNull();
    expect(cut.stream!.t.length).toBeGreaterThan(5);
    const dry = poolFit({ noRecords: true });
    expect(parseFit(dry.slice(0, Math.floor(dry.length * 0.7)), 5, { hint: { sport: "swim" } }).swim!.lengths.length).toBeGreaterThan(0);
    const ride = rideFit();
    expect(parseFit(ride.slice(0, ride.length >> 1), 5, { hint: { sport: "bike" } }).stream!.power![0]).toBe(201);
  });
});

describe("a multisport FIT file", () => {
  it("gives each leg its own laps, curve and cadence", () => {
    const leg = (sport: "run" | "bike" | "swim") => parseFit(triFit(), 5, { hint: { sport } });
    const swim = leg("swim"), bike = leg("bike"), run = leg("run");
    expect([swim, bike, run].map((d) => [d.laps.length, d.laps[0].index, d.laps[0].startS, d.laps[0].durationS, d.laps[0].cadence])).toEqual([[1, 0, 0, 300, 28], [1, 0, 0, 600, 90], [1, 0, 0, 300, 170]]);
    expect([swim, bike, run].map((d) => [d.stream!.t[0], d.stream!.t.length, d.stream!.speed[0]])).toEqual([[0, 60, 1.2], [0, 120, 9], [0, 60, 3.3]]);
    expect(bike.stream!.power!.every((w) => w === 220)).toBe(true);
    expect(run.stream!.power).toBeUndefined();
    expect(swim.swim).toMatchObject({ swimS: 300 });
    // Without a hint the file is read whole, as before.
    expect(parseFit(triFit()).laps).toHaveLength(5);
    expect(fitLegs(triFit()).map((l) => [l.typeKey, l.durationS])).toEqual([["open_water_swimming", 300], ["road_biking", 600], ["running", 300]]);
    expect(fitLegs(rideFit())).toEqual([fitSummary(rideFit())]);
  });

  it("finds the right one of two runs by its start, with or without the file's time zone", () => {
    const hr = (startLocal: string, local: boolean) => parseFit(duathlon(local), 5, { hint: { sport: "run", startLocal } }).stream!.hr[0];
    for (const local of [true, false]) expect([hr("2026-01-05 07:00:02", local), hr("2026-01-05 07:02:01", local)]).toEqual([100, 120]);
  });
});

describe("a stub from intervals.icu", () => {
  it("is not an activity", () => {
    const row = { id: "i1", start_date_local: "2026-11-01T07:00:00", type: "Ride", source: "GARMIN_CONNECT", external_id: "123", moving_time: 60 };
    expect(mapIcuActivity(row)).toMatchObject({ id: "garmin:123", typeKey: "cycling" });
    expect(mapIcuActivity({ ...row, type: undefined })).toBeNull();
    expect(mapIcuActivity({ ...row, _note: "not available via the API" })).toBeNull();
  });
});
