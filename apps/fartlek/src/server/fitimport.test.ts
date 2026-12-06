import { describe, expect, it } from "vitest";
import { Encoder, Profile } from "@garmin/fitsdk";
import { zipSync } from "fflate";
import { createApp } from "./app";
import { loadConfig } from "./config";
import { createDb } from "./db";
import { fitSummary, typeKeyOf } from "./providers/fit";
import { garminIdFromName } from "./fitimport";
import { syncProvider } from "./sync";
import type { Provider } from "./providers/types";

const ORIGIN = "http://localhost:5173";
const START = new Date("2026-11-01T06:00:00Z"); // 07:00 on a watch set to UTC+1

/** A small run as a watch writes it: records, two laps, the session, time in zones and the activity's local time. */
function runFit(opts: { sport?: string; subSport?: string; start?: Date } = {}): Uint8Array {
  const start = opts.start ?? START;
  const enc = new Encoder();
  type M = Parameters<typeof enc.onMesg>[1];
  const at = (s: number) => new Date(start.getTime() + s * 1000);
  enc.onMesg(Profile.MesgNum.FILE_ID, { type: "activity", manufacturer: "development", product: 0, timeCreated: start, serialNumber: 1 } as unknown as M);
  for (let i = 0; i < 600; i++) enc.onMesg(Profile.MesgNum.RECORD, { timestamp: at(i), heartRate: 140 + (i % 10), enhancedSpeed: 3.3, distance: i * 3.3, cadence: 85 } as unknown as M);
  for (const [from, secs] of [[0, 300], [300, 300]]) {
    enc.onMesg(Profile.MesgNum.LAP, { timestamp: at(from + secs), startTime: at(from), totalElapsedTime: secs, totalTimerTime: secs, totalDistance: secs * 3.3, avgHeartRate: 145, sport: "running", lapTrigger: "distance" } as unknown as M);
  }
  enc.onMesg(Profile.MesgNum.TIME_IN_ZONE, { timestamp: at(600), referenceMesg: "session", referenceIndex: 0, timeInHrZone: [5, 95, 300, 200, 0, 0], hrZoneHighBoundary: [98, 117, 137, 156, 176, 195] } as unknown as M);
  enc.onMesg(Profile.MesgNum.SESSION, {
    timestamp: at(600), startTime: start, totalElapsedTime: 610, totalTimerTime: 600, totalDistance: 1980,
    sport: opts.sport ?? "running", subSport: opts.subSport ?? "generic", avgHeartRate: 145, maxHeartRate: 149, totalAscent: 12,
  } as unknown as M);
  enc.onMesg(Profile.MesgNum.ACTIVITY, { timestamp: at(600), localTimestamp: Math.round(at(600).getTime() / 1000) - 631065600 + 3600, numSessions: 1 } as unknown as M);
  return enc.close();
}

const upload = (app: ReturnType<typeof createApp>, bytes: Uint8Array, file: string, name = "") =>
  app.request(`/api/activities/upload?file=${encodeURIComponent(file)}&name=${encodeURIComponent(name)}`, {
    method: "POST", body: Buffer.from(bytes), headers: { "content-type": "application/octet-stream", origin: ORIGIN },
  });

describe("FIT upload", () => {
  const config = loadConfig({ AUTH_MODE: "dev" } as NodeJS.ProcessEnv);

  it("reads the session: local start, type, totals and time in zones", () => {
    const s = fitSummary(runFit());
    expect(s).toMatchObject({ startMs: START.getTime(), utcOffsetS: 3600, typeKey: "running", distanceM: 1980, durationS: 600, avgHr: 145, maxHr: 149, elevationGain: 12 });
    expect(s.zoneSecs).toEqual([95, 300, 200, 0, 0]);
    expect(typeKeyOf("running", "trail")).toBe("trail_running");
    expect(typeKeyOf("training", "strengthTraining")).toBe("strength_training");
    expect(typeKeyOf("crossCountrySkiing", "generic")).toBe("cross_country_skiing");
  });

  it("takes Garmin's activity id from an exported file's name", () => {
    expect(garminIdFromName("21234567890_ACTIVITY.fit")).toBe("garmin:21234567890");
    expect(garminIdFromName("21234567890.zip")).toBe("garmin:21234567890");
    expect(garminIdFromName("Morning_Run.fit")).toBeNull();
  });

  it("adds an uploaded run with its laps, says so the second time, and keeps a Garmin export's id", async () => {
    const db = createDb(":memory:");
    const app = createApp(db, config);
    await app.request("/api/settings");
    const r1 = await upload(app, runFit(), "Morning_Run.fit", "Morgonlöpning");
    expect(r1.status).toBe(200);
    const a = await r1.json() as { status: string; id: string; date: string };
    expect(a).toMatchObject({ status: "added", id: `fit:${START.getTime() / 1000}`, date: "2026-11-01" });
    const row = db.$client.prepare("select name, start_time_local as s, detail_status as d, zone2 from activities where id = ?").get(a.id);
    expect(row).toEqual({ name: "Morgonlöpning", s: "2026-11-01 07:00:00", d: "done", zone2: 300 });
    expect(db.$client.prepare("select count(*) as n from laps where activity_id = ?").get(a.id)).toEqual({ n: 2 });

    expect(await (await upload(app, runFit(), "Morning_Run.fit")).json()).toMatchObject({ status: "exists", id: a.id });
    // The Garmin export of the same run gives the upload its Garmin id.
    expect(await (await upload(app, zipSync({ "555666777_ACTIVITY.fit": runFit() }), "555666777.zip")).json()).toMatchObject({ status: "exists", id: "garmin:555666777" });
    expect(db.$client.prepare("select id from activities").all()).toEqual([{ id: "garmin:555666777" }]);

    expect((await upload(app, new Uint8Array([1, 2, 3]), "x.fit")).status).toBe(400);
  });

  it("merges an uploaded run into the synced one, notes and all", async () => {
    const db = createDb(":memory:");
    const app = createApp(db, config);
    await app.request("/api/settings");
    const { id } = await (await upload(app, runFit(), "run.fit")).json() as { id: string };
    await app.request(`/api/activities/${encodeURIComponent(id)}/log`, { method: "PUT", body: JSON.stringify({ note: "Kändes lätt" }), headers: { "content-type": "application/json", origin: ORIGIN } });

    const provider: Provider = {
      name: "test", pageSize: 20,
      activities: async (page) => page ? [] : [{ id: "garmin:9", name: "Löpning", typeKey: "running", startTimeLocal: "2026-11-01 07:00:04", distanceM: 1985, durationS: 600, avgHr: 145, maxHr: 149, elevationGain: 12, zoneSecs: null, eventType: "training" }],
      detail: async () => { throw new Error("no detail call expected"); },
      wellness: async () => [],
    };
    const res = await syncProvider(db, 1, provider, { today: "2026-11-02", wellnessDays: 1 });
    expect(res).toMatchObject({ added: 0, updated: 1, details: 0 });
    expect(db.$client.prepare("select id, name, detail_status as d from activities").all()).toEqual([{ id: "garmin:9", name: "Löpning", d: "done" }]);
    expect(db.$client.prepare("select activity_id as a from activity_logs").all()).toEqual([{ a: "garmin:9" }]);
    expect(db.$client.prepare("select count(*) as n from laps where activity_id = 'garmin:9'").get()).toEqual({ n: 2 });
  });
});
