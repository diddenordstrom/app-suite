import { describe, expect, it } from "vitest";
import { createApp } from "./app";
import { loadConfig } from "./config";
import { createDb } from "./db";
import * as schema from "./db/schema";
import { addDays, todayIn } from "../shared/dates";

const ORIGIN = "http://localhost:5173";
const json = (body: unknown, method = "POST") => ({ method, body: JSON.stringify(body), headers: { "content-type": "application/json", origin: ORIGIN } });

type Home = { pause: { reason: string; from: string; to: string; day: number; pushOff: boolean } | null; week: { status: string; sessions: { workout: { id: number; status: string; skipReason: string | null } }[] } };

describe("sick mode (docs/decisions/fartlek-sick-mode.md)", () => {
  it("pauses from today, skips the sessions as sick, and gives them back when the runner is well", async () => {
    const db = createDb(":memory:");
    const app = createApp(db, loadConfig({ AUTH_MODE: "dev" } as NodeJS.ProcessEnv));
    const today = todayIn(((await (await app.request("/api/settings")).json()) as { timezone: string }).timezone);
    const post = async (b: unknown) => (await (await app.request("/api/workouts", json(b))).json()) as { id: number };
    const run = await post({ date: today, type: "easy", distanceKm: 6 });
    const gym = await post({ date: today, type: "strength", durationMin: 30 });
    const later = await post({ date: addDays(today, 2), type: "threshold", distanceKm: 9 });
    const after = await post({ date: addDays(today, 5), type: "long", distanceKm: 14 });
    const home = async () => (await (await app.request("/api/home")).json()) as Home;
    const workouts = async () => {
      const plan = (await (await app.request(`/api/plan?from=${today}&to=${addDays(today, 7)}`)).json()) as { weeks: Home["week"][] };
      const rows = plan.weeks.flatMap((w) => w.sessions.map((s) => s.workout));
      return Object.fromEntries(rows.map((w) => [w.id, w.skipReason ? `${w.status}:${w.skipReason}` : w.status]));
    };

    expect((await home()).pause).toBeNull();
    expect((await app.request("/api/pause", json({ reason: "flu" }))).status).toBe(400);
    // A head cold: the runs stop, the gym stays.
    expect((await app.request("/api/pause", json({ reason: "sickHead" }))).status).toBe(200);
    expect((await home()).pause).toMatchObject({ reason: "sickHead", from: today, to: addDays(today, 2), day: 1 });
    // "Notiser pausade" only when a morning push would have gone out: a time set and a device subscribed.
    expect((await home()).pause!.pushOff).toBe(false);
    db.insert(schema.morningPush).values({ userId: 1, time: "07:00", sentOn: null }).run();
    expect((await home()).pause!.pushOff).toBe(false);
    db.insert(schema.pushSubscriptions).values({ userId: 1, endpoint: "https://push.example/1", p256dh: "k", auth: "a", createdAt: 0 }).run();
    expect((await home()).pause!.pushOff).toBe(true);
    expect(await workouts()).toMatchObject({ [run.id]: "skipped:sick", [gym.id]: "planned", [later.id]: "skipped:sick", [after.id]: "planned" });

    // It turns into a fever: gym stops too, and the longer end wins.
    await app.request("/api/pause", json({ reason: "sickBody" }));
    expect((await home()).pause).toMatchObject({ reason: "sickBody", to: addDays(today, 3) });
    expect((await workouts())[gym.id]).toBe("skipped:sick");

    // Still ill on day 1: the end stays where it is (at least three days from today).
    await app.request("/api/pause/answer", json({ action: "still" }));
    expect((await home()).pause!.to).toBe(addDays(today, 3));

    // Well on its first day: the pause goes and every session comes back.
    await app.request("/api/pause/answer", json({ action: "end" }));
    expect((await home()).pause).toBeNull();
    expect(await workouts()).toMatchObject({ [run.id]: "planned", [gym.id]: "planned", [later.id]: "planned", [after.id]: "planned" });
    expect((await app.request("/api/pause/answer", json({ action: "end" }))).status).toBe(400);

    // Removed from the plan's period dialog: the sessions come back too.
    await app.request("/api/pause", json({ reason: "sickHead" }));
    const id = ((await (await app.request("/api/away")).json()) as { id: number; reason: string | null }[]).find((x) => x.reason)!.id;
    expect((await workouts())[run.id]).toBe("skipped:sick");
    await app.request(`/api/away/${id}`, { method: "DELETE", headers: { origin: ORIGIN } });
    expect((await home()).pause).toBeNull();
    expect((await workouts())[run.id]).toBe("planned");
  });
});
