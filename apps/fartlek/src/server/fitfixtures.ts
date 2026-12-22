import { Encoder, Profile } from "@garmin/fitsdk";

/*
 * Made-up FIT files for tests: a ride, a trainer ride, a pool swim, an open-water swim and a triathlon, the way a watch writes them.
 * Only tests import this. Traps of the encoder: on a lap or session write `totalCycles` and `avgCadence` (the swim names are
 * dropped in silence), keys it doesn't know are dropped too, and 65535 is how an invalid power is written.
 */

type Mesg = Parameters<InstanceType<typeof Encoder>["onMesg"]>[1];
type Fields = Record<string, unknown>;
const N = Profile.MesgNum;
/** Every file starts here, UTC; the watch was an hour ahead. */
export const FIXTURE_START = new Date("2026-01-05T06:00:00Z");
const at = (s: number) => new Date(FIXTURE_START.getTime() + s * 1000);
const FIT_EPOCH_S = 631065600;

function file() {
  const enc = new Encoder();
  const put = (num: number, fields: Fields) => enc.onMesg(num, fields as unknown as Mesg);
  // Product 0: 1 and 2 are what Fartlek's own Apple Health import writes.
  put(N.FILE_ID, { type: "activity", manufacturer: "development", product: 0, timeCreated: FIXTURE_START, serialNumber: 1 });
  const close = (end: number, sessions = 1): Uint8Array => {
    put(N.ACTIVITY, { timestamp: at(end), totalTimerTime: end, numSessions: sessions, localTimestamp: Math.round(at(end).getTime() / 1000) - FIT_EPOCH_S + 3600 });
    return enc.close();
  };
  return { put, close };
}

export interface RideOptions {
  /** On a trainer: no speed, distance, altitude or position. */
  indoor?: boolean;
  secs?: number;
  /** An invalid and an impossible power value at 3 and 4 s. */
  bad?: boolean;
  /** Watts at a second; about 201 all along when left out. */
  watts?: (s: number) => number;
}
/** A ride in two laps at 140 bpm, 88.5 rpm (coasting the first 10 s) and about 201 W; the watch's FTP is 250. */
export function rideFit(o: RideOptions = {}): Uint8Array {
  const { put, close } = file(), secs = o.secs ?? 600, watts = o.watts ?? ((s: number) => 200 + (s % 3));
  put(N.ZONES_TARGET, { functionalThresholdPower: 250, maxHeartRate: 190, thresholdHeartRate: 170, pwrCalcType: "percentFtp" });
  for (let i = 0; i < secs; i++) {
    put(N.RECORD, {
      timestamp: at(i), heartRate: 140, power: o.bad && i === 3 ? 65535 : o.bad && i === 4 ? 9000 : watts(i), cadence: i < 10 ? 0 : 88, fractionalCadence: 0.5, temperature: 20,
      // 128 and 127 decode to strings, not numbers; the rest is 52 % on the right.
      leftRightBalance: i === 0 ? 128 : i === 1 ? 127 : 0x80 | 52,
      ...(o.indoor ? {} : { enhancedSpeed: 9, distance: i * 9, enhancedAltitude: 50, positionLat: 700000000, positionLong: 200000000 }),
    });
  }
  const half = Math.floor(secs / 2);
  for (const [from, d, lapTrigger] of [[0, half, "manual"], [half, secs - half, "sessionEnd"]] as const) {
    put(N.LAP, {
      timestamp: at(from + d), startTime: at(from), totalElapsedTime: d, totalTimerTime: d, avgHeartRate: 140, maxHeartRate: 150, avgPower: 201, maxPower: 300, normalizedPower: 205,
      avgCadence: 88, avgFractionalCadence: 0.5, leftRightBalance: 0x8000 | 5150, sport: "cycling", lapTrigger, ...(o.indoor ? {} : { totalDistance: d * 9, enhancedAvgSpeed: 9 }),
    });
  }
  put(N.TIME_IN_ZONE, { timestamp: at(secs), referenceMesg: "session", referenceIndex: 0, timeInPowerZone: [100, 200, 300, 0, 0, 0, 0], powerZoneHighBoundary: [138, 188, 225, 263, 300, 375], functionalThresholdPower: 250, pwrCalcType: "percentFtp" });
  put(N.SESSION, {
    timestamp: at(secs), startTime: at(0), totalElapsedTime: secs, totalTimerTime: secs, sport: "cycling", subSport: o.indoor ? "indoorCycling" : "road",
    avgPower: 201, maxPower: 300, normalizedPower: 205, thresholdPower: 250, intensityFactor: 0.82, trainingStressScore: 11.2, avgCadence: 88, avgFractionalCadence: 0.5,
    leftRightBalance: 0x8000 | 5150, totalWork: 120600, avgHeartRate: 140, maxHeartRate: 150, ...(o.indoor ? {} : { totalDistance: secs * 9, enhancedAvgSpeed: 9 }), firstLapIndex: 0, numLaps: 2,
  });
  return close(secs);
}
export const trainerFit = (o: Omit<RideOptions, "indoor"> = {}): Uint8Array => rideFit({ ...o, indoor: true });

export interface PoolOptions {
  /** "lengths" (default): two drill lengths without strokes. "none": the drill lap has a distance and no lengths. */
  drill?: "lengths" | "none";
  /** A record at each length's end as well, so the first speed comes late. */
  paired?: boolean;
  noRecords?: boolean;
  /** A stroke the SDK doesn't know, which decodes to a number. */
  oddStroke?: boolean;
  /** No lap press: the whole swim is one lap holding the rest too. */
  oneLap?: boolean;
}
/** 4 × 25 m freestyle in 100 s, 60 s at the wall, 2 × 25 m drill in 80 s: 150 m, 240 s of which 180 swum. */
export function poolFit(o: PoolOptions = {}): Uint8Array {
  const { put, close } = file();
  let t = 0, idx = 0, dist = 0, lap = 0, active = 0;
  const length = (lengthType: "active" | "idle", d: number, x: Fields = {}) => {
    if (!o.noRecords) for (let i = 0; i < d; i += 5) put(N.RECORD, { timestamp: at(t + i), heartRate: 130 });
    put(N.LENGTH, { messageIndex: idx++, timestamp: at(t + d), startTime: at(t), totalElapsedTime: d, totalTimerTime: d, lengthType, event: "length", eventType: "stop", ...x });
    t += d;
    if (lengthType === "active") { dist += 25; active++; }
    if (o.paired) put(N.RECORD, { timestamp: at(t), distance: dist, ...(lengthType === "active" ? { enhancedSpeed: 25 / d } : {}) });
  };
  const lapMesg = (from: number, firstLengthIndex: number, numLengths: number, numActiveLengths: number, x: Fields = {}) => put(N.LAP, {
    messageIndex: lap++, timestamp: at(t), startTime: at(from), totalElapsedTime: t - from, totalTimerTime: t - from, totalDistance: numActiveLengths * 25,
    firstLengthIndex, numLengths, numActiveLengths, sport: "swimming", subSport: "lapSwimming", lapTrigger: "manual", ...x,
  });
  const pressed = !o.oneLap;
  for (const d of [24, 25, 26, 25]) length("active", d, { totalStrokes: 10, swimStroke: o.oddStroke ? 42 : "freestyle", avgSpeed: 25 / d, avgSwimmingCadence: 25 });
  if (pressed) lapMesg(0, 0, 4, 4, { totalCycles: 40, swimStroke: "freestyle", avgSwolf: 35, avgStrokeDistance: 2.5 });
  let from = t;
  length("idle", 60);
  if (pressed) lapMesg(from, 4, 1, 0);
  from = t;
  if (o.drill === "none") {
    t += 80; dist += 50;
    if (pressed) lapMesg(from, idx, 0, 0, { totalDistance: 50 });
  } else {
    length("active", 40, { swimStroke: "drill", avgSpeed: 25 / 40 });
    length("active", 40, { swimStroke: "drill" });
    if (pressed) lapMesg(from, 5, 2, 2, { swimStroke: "drill" });
  }
  if (!pressed) lapMesg(0, 0, idx, active, { totalDistance: dist, lapTrigger: "sessionEnd" });
  put(N.SESSION, {
    timestamp: at(t), startTime: at(0), totalElapsedTime: t, totalTimerTime: t, totalDistance: dist, sport: "swimming", subSport: "lapSwimming", poolLength: 25, poolLengthUnit: "metric",
    numLengths: idx, numActiveLengths: active, totalCycles: 40, avgStrokesPerLength: 10, avgSwolf: 35, avgStrokeDistance: 2.5, avgHeartRate: 130, maxHeartRate: 130, swimStroke: "mixed", firstLapIndex: 0, numLaps: lap,
  });
  return close(t);
}

/** 600 s in open water at 1.2 m/s: no pool, no lengths, a position and 28 strokes a minute. */
export function openWaterFit(secs = 600): Uint8Array {
  const { put, close } = file();
  for (let i = 0; i < secs; i++) put(N.RECORD, { timestamp: at(i), heartRate: 138, enhancedSpeed: 1.2, distance: i * 1.2, cadence: 28, positionLat: 700000000 + i * 100, positionLong: 200000000 });
  const x = { timestamp: at(secs), startTime: at(0), totalElapsedTime: secs, totalTimerTime: secs, totalDistance: secs * 1.2, avgHeartRate: 138, maxHeartRate: 138, avgCadence: 28, sport: "swimming", subSport: "openWater" };
  put(N.LAP, { ...x, lapTrigger: "sessionEnd" });
  put(N.SESSION, { ...x, firstLapIndex: 0, numLaps: 1 });
  return close(secs);
}

/** The legs of `triFit`: seconds, m/s and cadence as the watch writes it (a run's per foot). */
export const TRI_FIT_LEGS = [
  { sport: "swimming", subSport: "openWater", secs: 300, speed: 1.2, cadence: 28 },
  { sport: "transition", subSport: "swimToBikeTransition", secs: 60, speed: 1, cadence: 0 },
  { sport: "cycling", subSport: "road", secs: 600, speed: 9, cadence: 90 },
  { sport: "transition", subSport: "bikeToRunTransition", secs: 60, speed: 1, cadence: 0 },
  { sport: "running", subSport: "generic", secs: 300, speed: 3.3, cadence: 85 },
] as const;
/** A multisport file: a session and a lap per leg, transitions included, and watts (220) on the bike only. */
export function triFit(): Uint8Array {
  const { put, close } = file();
  let t = 0;
  TRI_FIT_LEGS.forEach((l, i) => {
    for (let k = 0; k < l.secs; k++) put(N.RECORD, { timestamp: at(t + k), heartRate: 150, enhancedSpeed: l.speed, cadence: l.cadence, ...(l.sport === "cycling" ? { power: 220 } : {}) });
    const x = { timestamp: at(t + l.secs), startTime: at(t), totalElapsedTime: l.secs, totalTimerTime: l.secs, totalDistance: l.secs * l.speed, avgHeartRate: 150, maxHeartRate: 150, avgCadence: l.cadence, sport: l.sport, subSport: l.subSport };
    put(N.LAP, x);
    put(N.SESSION, { ...x, firstLapIndex: i, numLaps: 1 });
    t += l.secs;
  });
  return close(t, TRI_FIT_LEGS.length);
}
