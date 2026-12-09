import { describe, expect, it } from "vitest";
import { createApp } from "./app";
import { loadConfig } from "./config";
import { createDb } from "./db";
import ICAL from "ical.js";
import { addDays, todayIn } from "../shared/dates";

const ORIGIN = "http://localhost:5173";
const json = (body: unknown, method = "POST") => ({ method, body: JSON.stringify(body), headers: { "content-type": "application/json", origin: ORIGIN } });

describe("calendar feed", () => {
  it("serves planned sessions and races to whoever has the link, and a new link retires the old one", async () => {
    const config = loadConfig({ AUTH_MODE: "dev" } as NodeJS.ProcessEnv);
    const app = createApp(createDb(":memory:"), config);
    await app.request("/api/settings");
    const day = addDays(todayIn("UTC"), 3);
    expect((await app.request("/api/workouts", json({ date: day, type: "easy", distanceKm: 8, notes: "Lugnt, prata-tempo" }))).status).toBe(200);
    const skipped = await (await app.request("/api/workouts", json({ date: addDays(day, 1), type: "threshold", distanceKm: 10 }))).json() as { id: number };
    await app.request(`/api/workouts/${skipped.id}`, json({ status: "skipped", skipReason: "time" }, "PATCH"));
    await app.request("/api/workouts", json({ date: addDays(day, 2), type: "rest" }));
    await app.request("/api/races", json({ date: addDays(day, 20), name: "Höstmilen", distanceKm: 10, priority: "B", goalSeconds: 2700 }));

    expect(await (await app.request("/api/calendar")).json()).toEqual({ enabled: false });
    const on = await (await app.request("/api/calendar", json({ lang: "sv" }))).json() as { enabled: boolean; url: string };
    expect(on.enabled).toBe(true);
    const path = new URL(on.url).pathname;
    expect(path).toMatch(/^\/api\/calendar\/[\w-]{32}\/fartlek\.ics$/);

    // No session needed: a calendar app sends no cookie.
    const res = await app.request(path, { headers: {} });
    expect(res.status).toBe(200);
    expect(res.headers.get("content-type")).toContain("text/calendar");
    const ics = await res.text();
    expect(ics).toContain(`DTSTART;VALUE=DATE:${day.replace(/-/g, "")}`);
    expect(ics).toContain("SUMMARY:Lugnt 8 km");
    expect(ics).toContain("Lugnt\\, prata-tempo");
    expect(ics).toContain("SUMMARY:Lopp: Höstmilen (10 km)");
    expect(ics).toContain("Mål 45:00");
    expect(ics).not.toContain("Tröskel");
    expect(ics).not.toContain("Vila");
    expect((await (await app.request("/api/calendar")).json() as { lastFetchAt: number | null }).lastFetchAt).not.toBeNull();

    // A new link: the old one is gone.
    const again = await (await app.request("/api/calendar", json({ lang: "en" }))).json() as { url: string };
    expect(again.url).not.toBe(on.url);
    expect((await app.request(path)).status).toBe(404);
    expect(await (await app.request(new URL(again.url).pathname)).text()).toContain("SUMMARY:Easy 8 km");

    expect((await app.request("/api/calendar", { method: "DELETE", headers: { origin: ORIGIN } })).status).toBe(200);
    expect((await app.request(new URL(again.url).pathname)).status).toBe(404);
    expect((await app.request("/api/calendar/nope/fartlek.ics")).status).toBe(404);
  });

  it("ticks done sessions and races with a result, and parses as iCalendar", async () => {
    const app = createApp(createDb(":memory:"), loadConfig({ AUTH_MODE: "dev" } as NodeJS.ProcessEnv));
    await app.request("/api/settings");
    const today = todayIn("UTC");
    const past = addDays(today, -2);
    const w = await (await app.request("/api/workouts", json({ date: past, type: "easy", distanceKm: 8 }))).json() as { id: number };
    await app.request("/api/workouts", json({ date: addDays(today, -1), type: "long", distanceKm: 18, notes: "Långt; lugnt, med vätska" }));
    expect((await app.request("/api/activities/manual", json({ date: past, sport: "run", durationMin: 45, distanceKm: 8.2, workoutId: w.id }))).status).toBe(200);
    await app.request("/api/races", json({ date: addDays(today, -3), name: "Vintermilen", distanceKm: 10, priority: "C", resultSeconds: 2580 }));
    const on = await (await app.request("/api/calendar", json({ lang: "sv" }))).json() as { url: string };
    const ics = await (await app.request(new URL(on.url).pathname)).text();

    expect(ics).toContain("SUMMARY:✓ Lugnt 8 km");
    expect(ics).toContain("Gjort: 8\\,2 km · 45:00");
    expect(ics).toContain("SUMMARY:Långpass 18 km"); // not run: no tick

    // The same text back from a real parser: escapes and folding hold.
    const vevents = new ICAL.Component(ICAL.parse(ics)).getAllSubcomponents("vevent").map((v) => new ICAL.Event(v));
    const long = vevents.find((e) => e.summary.startsWith("Långpass"))!;
    expect(long.description).toContain("Långt; lugnt, med vätska");
    expect(long.startDate.isDate).toBe(true);
    expect(long.startDate.toString()).toBe(addDays(today, -1));
    const raceEv = vevents.find((e) => e.summary.includes("Vintermilen"))!;
    expect(raceEv.summary).toBe("✓ Lopp: Vintermilen (10 km)");
    expect(raceEv.description).toContain("Tid 43:00");
  });

  it("is off in the demo", async () => {
    const app = createApp(createDb(":memory:"), { ...loadConfig({ AUTH_MODE: "dev" } as NodeJS.ProcessEnv), authMode: "demo" });
    await app.request("/api/settings");
    expect((await app.request("/api/calendar", json({}))).status).toBe(403);
  });
});
