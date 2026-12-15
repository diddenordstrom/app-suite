import { describe, expect, it } from "vitest";
import { zipSync, strToU8 } from "fflate";
import { createApp } from "./app";
import { loadConfig } from "./config";
import { createDb } from "./db";
import { parseFit, fitSummary, fitPlace } from "./providers/fit";
import { syncProvider } from "./sync";
import { appleToFit, importAppleDays, importAppleWorkouts, lapWindows, parseAppleWorkout } from "./appleimport";
import { ExportScanner, parseAppleDate, parseGpx, readHealthExport, type AppleWorkout } from "../shared/applehealth";
import { readAtBytes, zipEntries } from "../shared/zipread";

const ORIGIN = "http://localhost:5173";

/** 30 minutes from 07:00 local (UTC+1), 1 km splits of 5 minutes. */
function exportXml(): string {
  const hr: string[] = [];
  for (let s = 0; s <= 1800; s += 5) {
    const t = new Date(Date.UTC(2026, 10, 1, 6, 0, s));
    const local = new Date(t.getTime() + 3600_000).toISOString().slice(0, 19).replace("T", " ");
    hr.push(`  <Record type="HKQuantityTypeIdentifierHeartRate" sourceName="Apple&#160;Watch" unit="count/min" creationDate="${local} +0100" startDate="${local} +0100" endDate="${local} +0100" value="${140 + (s % 20)}">\n   <MetadataEntry key="HKMetadataKeyHeartRateMotionContext" value="2"/>\n  </Record>`);
  }
  const segs = Array.from({ length: 6 }, (_, i) => `  <WorkoutEvent type="HKWorkoutEventTypeSegment" date="2026-11-01 07:${String(i * 5).padStart(2, "0")}:00 +0100" duration="5" durationUnit="min"/>`);
  return `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE HealthData [
<!-- HealthKit Export Version: 14 -->
<!ELEMENT HealthData (ExportDate,Me,(Record|Correlation|Workout|ActivitySummary|ClinicalRecord)*)>
<!ATTLIST HealthData locale CDATA #REQUIRED>
]>
<HealthData locale="sv_SE">
 <ExportDate value="2026-12-15 10:00:00 +0100"/>
 <Record type="HKQuantityTypeIdentifierHeartRateVariabilitySDNN" sourceName="Apple Watch" unit="ms" startDate="2026-11-01 03:00:00 +0100" endDate="2026-11-01 03:01:00 +0100" value="55">
  <HeartRateVariabilityMetadataList>
   <InstantaneousBeatsPerMinute bpm="60" time="3:00:01,00"/>
  </HeartRateVariabilityMetadataList>
 </Record>
 <Record type="HKQuantityTypeIdentifierRestingHeartRate" sourceName="Apple Watch" unit="count/min" startDate="2026-11-01 00:01:00 +0100" endDate="2026-11-01 23:59:00 +0100" value="50"/>
 <Record type="HKQuantityTypeIdentifierRestingHeartRate" sourceName="Connect" unit="count/min" startDate="2026-11-01 00:00:00 +0100" endDate="2026-11-01 23:59:00 +0100" value="52"/>
 <Record type="HKCategoryTypeIdentifierSleepAnalysis" sourceName="iPhone" startDate="2026-10-31 22:30:00 +0100" endDate="2026-11-01 06:30:00 +0100" value="HKCategoryValueSleepAnalysisInBed"/>
 <Record type="HKCategoryTypeIdentifierSleepAnalysis" sourceName="Apple Watch" startDate="2026-10-31 23:00:00 +0100" endDate="2026-11-01 03:00:00 +0100" value="HKCategoryValueSleepAnalysisAsleepCore"/>
 <Record type="HKCategoryTypeIdentifierSleepAnalysis" sourceName="Apple Watch" startDate="2026-11-01 03:00:00 +0100" endDate="2026-11-01 04:00:00 +0100" value="HKCategoryValueSleepAnalysisAsleepDeep"/>
 <Record type="HKCategoryTypeIdentifierSleepAnalysis" sourceName="Apple Watch" startDate="2026-11-01 04:00:00 +0100" endDate="2026-11-01 04:10:00 +0100" value="HKCategoryValueSleepAnalysisAwake"/>
 <Record type="HKCategoryTypeIdentifierSleepAnalysis" sourceName="Connect" startDate="2026-10-31 23:30:00 +0100" endDate="2026-11-01 02:00:00 +0100" value="HKCategoryValueSleepAnalysisAsleepUnspecified"/>
${hr.join("\n")}
 <Workout workoutActivityType="HKWorkoutActivityTypeRunning" duration="30" durationUnit="min" sourceName="Apple Watch" startDate="2026-11-01 07:00:00 +0100" endDate="2026-11-01 07:30:00 +0100">
  <MetadataEntry key="HKIndoorWorkout" value="0"/>
  <MetadataEntry key="HKElevationAscended" value="4500 cm"/>
${segs.join("\n")}
  <WorkoutActivity uuid="x" startDate="2026-11-01 07:00:00 +0100" endDate="2026-11-01 07:30:00 +0100" duration="30" durationUnit="min">
   <WorkoutStatistics type="HKQuantityTypeIdentifierDistanceWalkingRunning" startDate="2026-11-01 07:00:00 +0100" endDate="2026-11-01 07:30:00 +0100" sum="9" unit="km"/>
  </WorkoutActivity>
  <WorkoutStatistics type="HKQuantityTypeIdentifierDistanceWalkingRunning" startDate="2026-11-01 07:00:00 +0100" endDate="2026-11-01 07:30:00 +0100" sum="6" unit="km"/>
  <WorkoutStatistics type="HKQuantityTypeIdentifierHeartRate" startDate="2026-11-01 07:00:00 +0100" endDate="2026-11-01 07:30:00 +0100" average="149.5" minimum="140" maximum="159" unit="count/min"/>
  <WorkoutStatistics type="HKQuantityTypeIdentifierActiveEnergyBurned" startDate="2026-11-01 07:00:00 +0100" endDate="2026-11-01 07:30:00 +0100" sum="420" unit="kcal"/>
  <WorkoutRoute sourceName="Apple Watch" startDate="2026-11-01 07:00:00 +0100" endDate="2026-11-01 07:30:00 +0100">
   <MetadataEntry key="HKMetadataKeySyncVersion" value="2"/>
   <FileReference path="/workout-routes/route_2026-11-01_7.30am.gpx"/>
  </WorkoutRoute>
 </Workout>
 <Workout workoutActivityType="HKWorkoutActivityTypeTraditionalStrengthTraining" duration="40" durationUnit="min" sourceName="Apple Watch" startDate="2026-11-02 18:00:00 +0100" endDate="2026-11-02 18:40:00 +0100">
  <WorkoutStatistics type="HKQuantityTypeIdentifierActiveEnergyBurned" startDate="2026-11-02 18:00:00 +0100" endDate="2026-11-02 18:40:00 +0100" sum="200" unit="kcal"/>
 </Workout>
 <Workout workoutActivityType="HKWorkoutActivityTypeRunning" duration="20" durationUnit="min" totalDistance="4" totalDistanceUnit="km" sourceName="Apple Watch" startDate="2025-01-02 18:00:00 +0100" endDate="2025-01-02 18:20:00 +0100"/>
</HealthData>
`;
}

/** Due north at 3.33 m/s (6 km in 30 min), one point a second. */
function gpx(): string {
  const pts: string[] = [];
  for (let s = 0; s <= 1800; s++) {
    const t = new Date(Date.UTC(2026, 10, 1, 6, 0, s)).toISOString().replace(".000", "");
    pts.push(`<trkpt lon="18.000000" lat="${(59.3 + (s * 3.3333) / 111195).toFixed(7)}"><ele>${(20 + s / 100).toFixed(1)}</ele><time>${t}</time><extensions><speed>3.33</speed><course>0</course><hAcc>3</hAcc><vAcc>2</vAcc></extensions></trkpt>`);
  }
  return `<?xml version="1.0" encoding="UTF-8"?>\n<gpx version="1.1" creator="Apple Health Export"><trk><trkseg>\n${pts.join("\n")}\n</trkseg></trk></gpx>`;
}

function exportZip(): Uint8Array {
  return zipSync({
    "apple_health_export/export.xml": strToU8(exportXml()),
    "apple_health_export/export_cda.xml": strToU8("<ClinicalDocument/>"),
    "apple_health_export/workout-routes/route_2026-11-01_7.30am.gpx": strToU8(gpx()),
  });
}

describe("Apple Health export", () => {
  it("reads dates with their offset", () => {
    expect(parseAppleDate("2026-11-01 07:00:00 +0100")).toEqual({ ms: Date.UTC(2026, 10, 1, 6), offsetMin: 60 });
    expect(parseAppleDate("2026-07-01 07:00:00 -0430")).toEqual({ ms: Date.UTC(2026, 6, 1, 11, 30), offsetMin: -270 });
    expect(parseAppleDate("yesterday")).toBeNull();
  });

  it("finds workouts, their heart rate, splits and route, in pieces of any size", async () => {
    const zip = exportZip();
    const entries = await zipEntries(readAtBytes(zip), zip.length);
    expect(entries.map((e) => e.name)).toContain("apple_health_export/export.xml");

    const { workouts: ws, days } = await readHealthExport(readAtBytes(zip), zip.length);
    expect(ws.map((w) => w.type)).toEqual(["Running", "Running", "TraditionalStrengthTraining"]);
    const run = ws[1]!;
    expect(run).toMatchObject({
      startMs: Date.UTC(2026, 10, 1, 6), endMs: Date.UTC(2026, 10, 1, 6, 30), utcOffsetMin: 60, durationS: 1800,
      distanceM: 6000, elevGainM: 45, kcal: 420, avgHr: 150, maxHr: 159, indoor: false, source: "Apple Watch",
    });
    expect(run.hr).toHaveLength(361);
    expect(run.hr[0]).toEqual([0, 140]);
    expect(run.laps).toHaveLength(6);
    expect(run.route).toHaveLength(1801);
    expect(run.route[0]).toEqual([0, 59.3, 18, 20, 3.33]);
    expect(ws[0]).toMatchObject({ distanceM: 4000, hr: [], route: [] });
    // Resting heart rate is the day's mean; sleep spans from two sources are merged, in bed and awake left out.
    expect(days).toEqual([{ date: "2026-11-01", restingHr: 51, sleepS: 5 * 3600 }]);

    // Tag boundaries split across pieces make no difference.
    const xml = exportXml();
    const sc = new ExportScanner();
    for (let i = 0; i < xml.length; i += 777) sc.push(xml.slice(i, i + 777));
    expect(sc.result().map((f) => f.workout.hr.length)).toEqual([0, 361, 0]);

    const since = await readHealthExport(readAtBytes(zip), zip.length, { sinceMs: Date.UTC(2026, 0, 1) });
    expect(since.workouts).toHaveLength(2);

    // fflate, for a browser without DecompressionStream, reads the same.
    const slow = await readHealthExport(readAtBytes(zip), zip.length, { native: false });
    expect(slow).toEqual({ workouts: ws, days });
  });

  it("reads a GPX track without speed", () => {
    expect(parseGpx(`<trkpt lat="1.5" lon="2.5"><time>2026-01-01T00:00:10Z</time></trkpt>`, Date.UTC(2026, 0, 1))).toEqual([[10, 1.5, 2.5, null, null]]);
  });
});

describe("Apple Health workout as FIT", () => {
  async function run(): Promise<AppleWorkout> {
    const zip = exportZip();
    return (await readHealthExport(readAtBytes(zip), zip.length)).workouts[1]!;
  }

  it("keeps start, local time, totals, laps and a stream", async () => {
    const w = await run();
    const fit = appleToFit(parseAppleWorkout(JSON.parse(JSON.stringify(w))));
    expect(fitSummary(fit)).toMatchObject({ startMs: w.startMs, utcOffsetS: 3600, typeKey: "running", distanceM: 6000, durationS: 1800, avgHr: 150, maxHr: 159, elevationGain: 45 });
    const d = parseFit(fit);
    expect(d.laps).toHaveLength(6);
    expect(d.laps[0]).toMatchObject({ startS: 0, durationS: 300, trigger: "distance" });
    expect(d.laps[0]!.distanceM).toBeCloseTo(1000, -1);
    expect(d.laps[0]!.avgHr).toBeGreaterThan(140);
    expect(d.stream!.t.length).toBeGreaterThan(300);
    expect(d.stream!.speed[10]).toBeCloseTo(3.33, 1);
    expect(d.stream!.hr[10]).not.toBeNull();
    expect(fitPlace(fit)).toMatchObject({ startMs: w.startMs });
    expect(fitPlace(fit)!.lat).toBeCloseTo(59.3, 4);
  });

  it("makes a treadmill run without a route a single lap, and a gym session strength", () => {
    const base = { startMs: Date.UTC(2026, 10, 3, 17), endMs: Date.UTC(2026, 10, 3, 17, 30), utcOffsetMin: 60, durationS: 1800, distanceM: 5000, hr: [[0, 120], [60, 130]] };
    const tm = parseFit(appleToFit(parseAppleWorkout({ ...base, type: "Running", indoor: true, laps: [{ startS: 0, durationS: 300, kind: "segment" }] })));
    expect(tm.laps).toHaveLength(1);
    expect(tm.laps[0]).toMatchObject({ distanceM: 5000, durationS: 1800 });
    expect(fitSummary(appleToFit(parseAppleWorkout({ ...base, type: "Running", indoor: true }))).typeKey).toBe("treadmill_running");
    expect(fitSummary(appleToFit(parseAppleWorkout({ ...base, type: "TraditionalStrengthTraining", distanceM: null }))).typeKey).toBe("strength_training");
    expect(fitSummary(appleToFit(parseAppleWorkout({ ...base, type: "Walking" }))).typeKey).toBe("walking");
  });

  it("refuses a workout without a sane start and end", () => {
    expect(() => parseAppleWorkout({ type: "Running" })).toThrow();
    expect(() => parseAppleWorkout({ startMs: 2e12, endMs: 1e12 })).toThrow();
  });

  it("takes the watch's laps over its splits, and drops overlaps", () => {
    expect(lapWindows([{ startS: 0, durationS: 300, kind: "segment" }, { startS: 0, durationS: 100, kind: "lap" }, { startS: 100, durationS: 100, kind: "lap" }], 600).map((l) => l.kind)).toEqual(["lap", "lap"]);
    expect(lapWindows([{ startS: 0, durationS: 300, kind: "segment" }, { startS: 100, durationS: 300, kind: "segment" }, { startS: 300, durationS: 300, kind: "segment" }], 600).map((l) => l.startS)).toEqual([0, 300]);
  });

  it("imports through the API, says so the second time, and is off in the demo", async () => {
    const db = createDb(":memory:");
    const app = createApp(db, loadConfig({ AUTH_MODE: "dev" } as NodeJS.ProcessEnv));
    await app.request("/api/settings");
    const w = { ...(await run()), name: "Löpning" };
    const post = (workouts: unknown[]) => app.request("/api/activities/apple", {
      method: "POST", body: JSON.stringify({ workouts }), headers: { "content-type": "application/json", origin: ORIGIN },
    });
    const r1 = await post([w, { type: "Running" }]);
    expect(r1.status).toBe(200);
    const { results } = await r1.json() as { results: { ok: boolean; status?: string; id?: string }[] };
    expect(results[0]).toMatchObject({ ok: true, status: "added", id: `fit:${w.startMs / 1000}` });
    expect(results[1]).toMatchObject({ ok: false });
    const row = db.$client.prepare("select name, start_time_local as s, detail_status as d, distance_m as dist from activities").get();
    expect(row).toEqual({ name: "Löpning", s: "2026-11-01 07:00:00", d: "done", dist: 6000 });
    expect(db.$client.prepare("select count(*) as n from laps").get()).toEqual({ n: 6 });
    expect((await (await post([w])).json() as { results: { status: string }[] }).results[0]!.status).toBe("exists");
    expect((await post(Array.from({ length: 26 }, () => w))).status).toBe(400);

    const demo = createApp(createDb(":memory:"), { ...loadConfig({ AUTH_MODE: "dev" } as NodeJS.ProcessEnv), authMode: "demo" });
    await demo.request("/api/settings");
    const r = await demo.request("/api/activities/apple", { method: "POST", body: JSON.stringify({ workouts: [w] }), headers: { "content-type": "application/json", origin: ORIGIN } });
    expect(r.status).toBe(403);
  });

  it("lets the export's copy fill in a workout Shortcuts sent, keeping its notes", async () => {
    const db = createDb(":memory:");
    const app = createApp(db, loadConfig({ AUTH_MODE: "dev" } as NodeJS.ProcessEnv));
    await app.request("/api/settings");
    const w = await run();
    const fromPhone = { ...w, route: [], laps: [], hr: w.hr.slice(0, 50), distanceM: 5980, name: "Löpning" };
    expect(importAppleWorkouts(db, 1, [fromPhone], "shortcut")[0]).toMatchObject({ ok: true, status: "added" });
    const id = `fit:${w.startMs / 1000}`;
    db.$client.prepare("insert into activity_logs (user_id, activity_id, note) values (1, ?, 'Tungt')").run(id);
    // The phone again: nothing new.
    expect(importAppleWorkouts(db, 1, [fromPhone], "shortcut")[0]).toMatchObject({ status: "exists" });
    expect(importAppleWorkouts(db, 1, [w], "export")[0]).toMatchObject({ ok: true, status: "upgraded", id });
    expect(db.$client.prepare("select distance_m as d from activities").get()).toEqual({ d: 6000 });
    expect(db.$client.prepare("select count(*) as n from laps").get()).toEqual({ n: 6 });
    expect(db.$client.prepare("select note from activity_logs").get()).toEqual({ note: "Tungt" });
    // Once from the export, the export again is just "already there".
    expect(importAppleWorkouts(db, 1, [w], "export")[0]).toMatchObject({ status: "exists" });
  });

  it("fills in resting heart rate and sleep without overwriting a synced value", async () => {
    const db = createDb(":memory:");
    const app = createApp(db, loadConfig({ AUTH_MODE: "dev" } as NodeJS.ProcessEnv));
    await app.request("/api/settings");
    db.$client.prepare("insert into wellness (user_id, date, resting_hr, sleep_score, fetched_at) values (1, '2026-11-02', 48, 80, 123)").run();
    expect(importAppleDays(db, 1, [
      { date: "2026-11-01", restingHr: 51, sleepS: 18000 }, { date: "2026-11-02", restingHr: 55, sleepS: 25000 }, { date: "nope", restingHr: 50 }, { date: "2026-11-03" },
    ])).toBe(2);
    expect(db.$client.prepare("select date, resting_hr as r, sleep_s as s, sleep_score as sc, fetched_at as f from wellness order by date").all()).toEqual([
      { date: "2026-11-01", r: 51, s: 18000, sc: null, f: 0 },
      { date: "2026-11-02", r: 48, s: 25000, sc: 80, f: 123 },
    ]);
    // A provider's sync still fetches a day Apple filled in, and keeps Apple's time asleep.
    const asked: string[] = [];
    await syncProvider(db, 1, {
      name: "test", pageSize: 10, activities: async () => [], detail: async () => { throw new Error("none"); },
      wellness: async (dates) => { asked.push(...dates); return dates.map((date) => ({ date, hrvWeeklyAvg: null, hrvLastNight: null, hrvBaselineLow: null, restingHr: 47, bodyBatteryMax: null, sleepScore: 75 })); },
    }, { today: "2026-11-12", wellnessDays: 14 });
    expect(asked).toContain("2026-11-01");
    expect(asked).not.toContain("2026-11-02");
    expect(db.$client.prepare("select resting_hr as r, sleep_s as s, sleep_score as sc from wellness where date = '2026-11-01'").get()).toEqual({ r: 47, s: 18000, sc: 75 });
    const r = await app.request("/api/wellness/apple", { method: "POST", body: JSON.stringify({ days: [{ date: "2026-11-04", restingHr: 50 }] }), headers: { "content-type": "application/json", origin: ORIGIN } });
    expect(await r.json()).toEqual({ days: 1 });
  });
});
