import { describe, expect, it } from "vitest";
import { createApp } from "./app";
import { loadConfig } from "./config";
import { createDb } from "./db";
import { appleTypeOf, fromShortcut, parseAnyDate, parseDistance, parseDuration, parseQuantity } from "./applepush";

const ORIGIN = "http://localhost:5173";
const json = (body: unknown, method = "POST") => ({ method, body: JSON.stringify(body), headers: { "content-type": "application/json", origin: ORIGIN } });

describe("what a shortcut sends", () => {
  it("reads dates in the formats Shortcuts offers", () => {
    const ms = Date.UTC(2026, 11, 15, 6, 30);
    expect(parseAnyDate("2026-12-15T07:30:00+01:00")).toEqual({ ms, offsetMin: 60 });
    expect(parseAnyDate("2026-12-15 07:30:00 +0100")).toEqual({ ms, offsetMin: 60 });
    expect(parseAnyDate("Tue, 15 Dec 2026 07:30:00 +0100")).toEqual({ ms, offsetMin: 60 });
    expect(parseAnyDate("2026-12-15T06:30:00Z")).toEqual({ ms, offsetMin: 0 });
    expect(parseAnyDate(ms / 1000)).toEqual({ ms, offsetMin: null });
    expect(parseAnyDate("igår")).toBeNull();
  });

  it("reads numbers with a decimal comma and a unit", () => {
    expect(parseQuantity("6,02 km")).toEqual({ value: 6.02, unit: "km" });
    expect(parseQuantity("1 234,5 kcal")).toEqual({ value: 1234.5, unit: "kcal" });
    expect(parseQuantity("140 slag/min")?.value).toBe(140);
    expect(parseDistance("6,02 km")).toBeCloseTo(6020);
    expect(parseDistance("3,1 mi")).toBeCloseTo(4989, 0);
    expect(parseDistance("6.5")).toBe(6500);
    expect(parseDistance("6500 m")).toBe(6500);
    expect(parseDuration("30 min", 1900)).toBe(1800);
    expect(parseDuration("0:30:00", 1900)).toBe(1800);
    expect(parseDuration("1 h 5 min", 4000)).toBe(3900);
    expect(parseDuration("30", 1900)).toBe(1800);
    expect(parseDuration("1800", 1900)).toBe(1800);
  });

  it("knows workout types in Swedish and English", () => {
    expect(appleTypeOf("Utomhuslöpning")).toEqual({ type: "Running", indoor: false });
    expect(appleTypeOf("Löpning inomhus")).toEqual({ type: "Running", indoor: true });
    expect(appleTypeOf("Outdoor Run").type).toBe("Running");
    expect(appleTypeOf("Traditionell styrketräning").type).toBe("TraditionalStrengthTraining");
    expect(appleTypeOf("Cykling").type).toBe("Cycling");
    expect(appleTypeOf("Running").type).toBe("Running");
    expect(appleTypeOf("Kickboxning").type).toBe("Other");
  });

  it("spreads heart rate over the workout, or puts it at its times", () => {
    const base = { start: "2026-12-15T07:00:00+01:00", end: "2026-12-15T07:30:00+01:00", type: "Löpning", distance: "6,0 km", duration: "30 min" };
    const w = fromShortcut({ ...base, hr: "120\n130\n140\n150" }, "Europe/Stockholm");
    expect(w).toMatchObject({ type: "Running", utcOffsetMin: 60, durationS: 1800, distanceM: 6000, avgHr: 135, maxHr: 150 });
    expect(w.hr).toEqual([[0, 120], [600, 130], [1200, 140], [1800, 150]]);
    const timed = fromShortcut({ ...base, hr: "120\n130", hr_times: "2026-12-15T07:01:00+01:00\n2026-12-15T07:02:00+01:00" }, "Europe/Stockholm");
    expect(timed.hr).toEqual([[60, 120], [120, 130]]);
    // Without an offset in the text, the runner's time zone.
    expect(fromShortcut({ ...base, start: "1765780200", end: "1765782000" }, "Europe/Stockholm").utcOffsetMin).toBe(60);
    expect(() => fromShortcut({ type: "Löpning" }, "UTC")).toThrow();
  });
});

describe("Apple Health automation link", () => {
  it("turns on, takes a workout through its link, keeps what came, and turns off", async () => {
    const db = createDb(":memory:");
    const app = createApp(db, loadConfig({ AUTH_MODE: "dev" } as NodeJS.ProcessEnv));
    await app.request("/api/settings");
    expect(await (await app.request("/api/apple")).json()).toEqual({ enabled: false });
    const on = await (await app.request("/api/apple", json({}))).json() as { enabled: boolean; url: string };
    expect(on.url).toMatch(/\/api\/apple\/[\w-]{32}\/workouts$/);
    const path = new URL(on.url).pathname;

    // The phone has no session and sends no origin.
    const send = (body: unknown) => app.request(path, { method: "POST", body: JSON.stringify(body), headers: { "content-type": "application/json" } });
    const run = { start: "2026-12-14T07:00:00+01:00", end: "2026-12-14T07:30:00+01:00", type: "Utomhuslöpning", distance: "6,02 km", duration: "30 min", hr: Array.from({ length: 360 }, (_, i) => 130 + (i % 20)).join("\n") };
    const r1 = await send(run);
    expect(r1.status).toBe(200);
    expect(await r1.json()).toMatchObject({ ok: true, results: [{ ok: true, status: "added", date: "2026-12-14" }] });
    const row = db.$client.prepare("select name, type_key as k, distance_m as d, start_time_local as s, detail_status as ds from activities").get();
    expect(row).toEqual({ name: "Löpning", k: "running", d: 6020, s: "2026-12-14 07:00:00", ds: "done" });
    expect(await (await send(run)).json()).toMatchObject({ results: [{ status: "exists" }] });

    const bad = await send({ type: "Löpning" });
    expect(bad.status).toBe(400);
    const st = await (await app.request("/api/apple")).json() as { lastPushAt: number; lastBody: string; lastResult: { ok: boolean }[] };
    expect(st.lastPushAt).toBeGreaterThan(0);
    expect(JSON.parse(st.lastBody)).toEqual({ type: "Löpning" });
    expect(st.lastResult[0]!.ok).toBe(false);

    expect((await app.request("/api/apple/not-a-token/workouts", json(run))).status).toBe(404);
    // A new link stops the old one.
    await app.request("/api/apple", json({}));
    expect((await send(run)).status).toBe(404);
    await app.request("/api/apple", { method: "DELETE", headers: { origin: ORIGIN } });
    expect(await (await app.request("/api/apple")).json()).toEqual({ enabled: false });
  });
});
