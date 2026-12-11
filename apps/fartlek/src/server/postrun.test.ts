import { describe, expect, it } from "vitest";
import type { Push, PushLang, PushMessage } from "@homelab/server-kit";
import { createApp } from "./app";
import { loadConfig } from "./config";
import { createDb } from "./db";
import * as t from "./db/schema";
import { createPostRun, postRunText } from "./postrun";
import type { SyncRunner } from "./sync";
import type { ProviderActivity } from "./providers/types";
import type { PostRunParts } from "../shared/postrun";

const ORIGIN = "http://localhost:5173";
const json = (body: unknown, method = "POST") => ({ method, body: JSON.stringify(body), headers: { "content-type": "application/json", origin: ORIGIN } });

describe("notification after a run", () => {
  it("says how the run went against the plan, in the device's language, and opens the run", () => {
    const p: PostRunParts = { kind: "planned", type: "threshold", km: 10.24, durationS: 52 * 60 + 10, plannedKm: 10, reps: null };
    expect(postRunText(p, "garmin:42", "sv", "metric")).toEqual({ title: "🔥 Starkt jobbat!", body: "Tröskel 10.2 km på 52:10, enligt plan.", url: "/activities/garmin%3A42", tag: "fartlek-run" });
    expect(postRunText({ ...p, reps: { done: 3, total: 3 } }, "x", "en", "metric").body).toBe("Threshold 10.2 km in 52:10, 3 of 3 reps on target.");
    expect(postRunText({ ...p, kind: "short", type: "easy", km: 5.1, plannedKm: 8 }, "x", "sv", "metric")).toMatchObject({ title: "👍 Bra kämpat!", body: "Lugnt 5.1 av 8 km. Varje pass räknas." });
    expect(postRunText({ ...p, kind: "extra", type: null, km: 6.2, durationS: 34 * 60 }, "x", "sv", "metric")).toMatchObject({ title: "⚡ Bonuspass!", body: "6.2 km på 34:00, utöver planen." });
    expect(postRunText({ ...p, kind: "free", type: null, km: 6.2, durationS: 34 * 60 }, "x", "en", "metric")).toMatchObject({ title: "👏 Nice run!", body: "6.2 km in 34:00." });
    expect(postRunText({ ...p, type: "race", km: 21.1, durationS: 1 * 3600 + 45 * 60 + 12 }, "x", "sv", "metric")).toMatchObject({ title: "🏁 Grattis till loppet!", body: "Lopp 21.1 km på 1:45:12, enligt plan." });
  });

  it("looks for new runs every 20 minutes in the day and tells about a fresh one once", async () => {
    const config = loadConfig({ AUTH_MODE: "dev" } as NodeJS.ProcessEnv);
    const db = createDb(":memory:");
    const app = createApp(db, config);
    await app.request("/api/settings"); // signs in the dev user (id 1); timezone UTC
    let clock = new Date();
    clock.setUTCHours(12, 40, 0, 0);
    const today = clock.toISOString().slice(0, 10);
    await app.request("/api/workouts", json({ date: today, type: "easy", distanceKm: 8 }));

    const sent: PushMessage[] = [];
    const push = { subscribedUsers: () => [1], sendTo: async (_u: number, m: (l: PushLang) => PushMessage) => { sent.push(m("sv")); return { sent: 1, removed: 0, failed: 0 }; } } as unknown as Push;
    const run = (id: string, start: string, km = 8.1): ProviderActivity => ({ id, name: "Run", typeKey: "running", startTimeLocal: start, distanceM: km * 1000, durationS: km * 330, avgHr: null, maxHr: null, elevationGain: null, zoneSecs: null });
    let atSource: ProviderActivity[] = [run("garmin:1", `${addDay(today, -1)} 18:00:00`)];
    let looks = 0;
    let syncs = 0;
    const store = (a: ProviderActivity) => db.insert(t.activities).values({ userId: 1, id: a.id, name: a.name, typeKey: a.typeKey, startTimeLocal: a.startTimeLocal, date: a.startTimeLocal.slice(0, 10), distanceM: a.distanceM, durationS: a.durationS, isRun: true }).onConflictDoNothing().run();
    const syncer = {
      source: () => ({ name: "garmin" }),
      provider: () => ({ activities: async () => { looks++; return atSource; } }),
      run: async () => { syncs++; atSource.forEach(store); return { ok: true }; },
    } as unknown as SyncRunner;
    const postRun = createPostRun(db, push, syncer, () => clock);

    // Yesterday's run is old news: a look, no sync, nothing sent.
    await postRun.tick();
    expect([looks, syncs, sent.length]).toEqual([1, 0, 0]);
    // Not again within 20 minutes.
    clock = new Date(clock.getTime() + 10 * 60_000);
    await postRun.tick();
    expect(looks).toBe(1);

    // Today's run lands at the source: the next look syncs and sends it, opening the run.
    atSource = [run("garmin:2", `${today} 12:05:00`), ...atSource];
    clock = new Date(clock.getTime() + 10 * 60_000);
    await postRun.tick();
    expect([looks, syncs]).toEqual([2, 1]);
    expect(sent).toEqual([{ title: "👏 Bra pass!", body: "Lugnt 8.1 km på 44:33, enligt plan.", url: "/activities/garmin%3A2", tag: "fartlek-run" }]);

    // Stored now, so no second notification.
    clock = new Date(clock.getTime() + 20 * 60_000);
    await postRun.tick();
    expect([looks, syncs, sent.length]).toEqual([3, 1, 1]);

    // A run that came in on a visit (already stored) sends nothing either.
    atSource = [run("garmin:3", `${today} 13:00:00`, 5), ...atSource];
    store(atSource[0]);
    clock = new Date(clock.getTime() + 20 * 60_000);
    await postRun.tick();
    expect([syncs, sent.length]).toEqual([1, 1]);

    // At night no look at all, and turned off none either.
    clock.setUTCHours(23, 30, 0, 0);
    await postRun.tick();
    expect(looks).toBe(4);
    clock.setUTCHours(14, 0, 0, 0);
    expect((await app.request("/api/push/after-run", json({ enabled: false }, "PUT"))).status).toBe(200);
    expect(await (await app.request("/api/push/after-run")).json()).toEqual({ enabled: false });
    await postRun.tick();
    expect(looks).toBe(4);
  });
});

function addDay(d: string, n: number): string {
  const x = new Date(`${d}T00:00:00Z`);
  x.setUTCDate(x.getUTCDate() + n);
  return x.toISOString().slice(0, 10);
}
