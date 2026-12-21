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

describe("injury mode (docs/decisions/fartlek-sick-mode.md)", () => {
  type InjuryHome = {
    today: string;
    pause: { reason: string; area: string | null; to: string; way: { step: number; lowDays: number; today: number | null } | null } | null;
    injuryOffer: { reason: string; area: string | null; days: { date: string; level: number | null }[] } | null;
  };

  it("is offered on pain three days in a week, closes on Det är inget, and runs the way back to the plan", async () => {
    const db = createDb(":memory:");
    const app = createApp(db, loadConfig({ AUTH_MODE: "dev" } as NodeJS.ProcessEnv));
    const today = todayIn(((await (await app.request("/api/settings")).json()) as { timezone: string }).timezone);
    const home = async () => (await (await app.request("/api/home")).json()) as InjuryHome;
    const logPain = (date: string, level: number, area = "knee") => app.request("/api/pain", json({ date, area, level }));
    const post = async (b: unknown) => (await (await app.request("/api/workouts", json(b))).json()) as { id: number };
    const run = await post({ date: addDays(today, 1), type: "intervals", distanceKm: 9 });
    const gym = await post({ date: addDays(today, 1), type: "strength", durationMin: 40 });
    const status = async () => {
      const plan = (await (await app.request(`/api/plan?from=${today}&to=${addDays(today, 7)}`)).json()) as { weeks: { sessions: { workout: { id: number; status: string; skipReason: string | null } }[] }[] };
      return Object.fromEntries(plan.weeks.flatMap((w) => w.sessions.map((x) => [x.workout.id, x.workout.skipReason ? `${x.workout.status}:${x.workout.skipReason}` : x.workout.status])));
    };

    // Two days that hurt: no offer. A third: the offer, about the knee.
    await logPain(addDays(today, -2), 5);
    await logPain(addDays(today, -1), 5);
    expect((await home()).injuryOffer).toBeNull();
    await logPain(today, 6);
    const offered = (await home()).injuryOffer!;
    expect(offered).toMatchObject({ reason: "repeated", area: "knee" });
    expect(offered.days.map((d) => d.level)).toEqual([null, null, 5, 5, 6]);

    // "Det är inget" closes it; it stays closed until pain is logged on a later day.
    await app.request("/api/injury/dismiss", json({}));
    expect((await home()).injuryOffer).toBeNull();
    await logPain(today, 7);
    expect((await home()).injuryOffer).toBeNull();

    // Injury mode: the area is required, the run stops as injury, the gym stays, and the offer goes while paused.
    expect((await app.request("/api/pause", json({ reason: "injury" }))).status).toBe(400);
    expect((await app.request("/api/pause", json({ reason: "injury", area: "knee" }))).status).toBe(200);
    const h1 = await home();
    expect(h1.pause).toMatchObject({ reason: "injury", area: "knee", to: addDays(today, 6) });
    expect(h1.pause!.way).toMatchObject({ step: 1, today: 7 });
    expect(await status()).toMatchObject({ [run.id]: "skipped:injury", [gym.id]: "planned" });

    // Today's answer replaces the last one, goes to the pain log, and moves the way back.
    await app.request("/api/pause/pain", json({ level: 2 }));
    expect((await home()).pause!.way).toMatchObject({ step: 2, lowDays: 1, today: 2 });
    const knee = db.select().from(schema.painEntries).all().filter((x) => x.date === today && x.area === "knee").map((x) => x.level);
    expect(knee).toEqual([2]);
    expect((await app.request("/api/pause/pain", json({ level: 11 }))).status).toBe(400);

    // The test jog went fine: the pause ends and the run comes back.
    await app.request("/api/pause/answer", json({ action: "end" }));
    expect((await home()).pause).toBeNull();
    expect((await status())[run.id]).toBe("planned");
    // The pain of the last days started this pause: the offer doesn't come straight back.
    expect((await home()).injuryOffer).toBeNull();
    // Pain answers need an injury pause.
    expect((await app.request("/api/pause/pain", json({ level: 0 }))).status).toBe(400);
  });

  it("doesn't offer injury mode again for the pain that started it, once it ends", async () => {
    const app = createApp(createDb(":memory:"), loadConfig({ AUTH_MODE: "dev" } as NodeJS.ProcessEnv));
    const today = todayIn(((await (await app.request("/api/settings")).json()) as { timezone: string }).timezone);
    const home = async () => (await (await app.request("/api/home")).json()) as InjuryHome;
    await app.request("/api/pain", json({ date: today, area: "calf", level: 8 }));
    expect((await home()).injuryOffer).toMatchObject({ reason: "severe", area: "calf" });
    await app.request("/api/pause", json({ reason: "injury", area: "calf" }));
    expect((await home()).injuryOffer).toBeNull();
    await app.request("/api/pause/answer", json({ action: "end" }));
    expect((await home()).pause).toBeNull();
    expect((await home()).injuryOffer).toBeNull();
  });
});
