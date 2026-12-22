import { describe, expect, it } from "vitest";
import { Decoder, Stream } from "@garmin/fitsdk";
import { openWaterFit, poolFit, rideFit, trainerFit, TRI_FIT_LEGS, triFit } from "./fitfixtures";

type Messages = Record<string, Record<string, unknown>[] | undefined>;
const read = (b: Uint8Array): Messages => {
  const { messages, errors } = new Decoder(Stream.fromByteArray(Array.from(b))).read();
  expect(errors).toEqual([]);
  return messages as unknown as Messages;
};

describe("the made-up FIT files", () => {
  it("a ride has watts and rpm, and a trainer ride no distance", () => {
    const m = read(rideFit({ bad: true }));
    expect(m.recordMesgs).toHaveLength(600);
    expect(m.recordMesgs![20]).toMatchObject({ cadence: 88, power: 202, enhancedSpeed: 9 });
    expect(m.recordMesgs![3].power).toBeUndefined();
    expect(m.lapMesgs![0]).toMatchObject({ avgPower: 201, normalizedPower: 205, maxPower: 300 });
    const i = read(trainerFit());
    expect(i.sessionMesgs![0]).toMatchObject({ sport: "cycling", subSport: "indoorCycling" });
    expect(i.sessionMesgs![0].totalDistance).toBeUndefined();
    expect(i.recordMesgs![20].enhancedSpeed).toBeUndefined();
  });

  it("a pool swim has lengths with a rest and drills without strokes, in laps or in one", () => {
    const m = read(poolFit());
    expect(m.lengthMesgs!.map((l) => l.lengthType)).toEqual(["active", "active", "active", "active", "idle", "active", "active"]);
    expect(m.lengthMesgs![5]).toMatchObject({ swimStroke: "drill" });
    expect(m.lengthMesgs![5].totalStrokes).toBeUndefined();
    expect(m.sessionMesgs![0]).toMatchObject({ poolLength: 25, totalTimerTime: 240, totalDistance: 150 });
    expect(m.lapMesgs).toHaveLength(3);
    expect(read(poolFit({ oneLap: true })).lapMesgs).toHaveLength(1);
    expect(read(poolFit({ noRecords: true })).recordMesgs).toBeUndefined();
    expect(read(poolFit({ oddStroke: true })).lengthMesgs![0].swimStroke).toBe(42);
    expect(read(poolFit({ drill: "none" })).lapMesgs![2]).toMatchObject({ totalDistance: 50, numActiveLengths: 0 });
  });

  it("open water has no lengths, and a triathlon a session per leg", () => {
    const o = read(openWaterFit());
    expect(o.lengthMesgs).toBeUndefined();
    expect(o.sessionMesgs![0].poolLength).toBeUndefined();
    expect(read(triFit()).sessionMesgs!.map((s) => s.sport)).toEqual(TRI_FIT_LEGS.map((l) => l.sport));
  });
});
