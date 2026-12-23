import { describe, expect, it } from "vitest";
import { createApp } from "./app";
import { loadConfig } from "./config";
import { createDb } from "./db";
import * as schema from "./db/schema";
import { addDays, todayIn, weekStartOf } from "../shared/dates";

const json = (body: unknown, method = "POST") => ({ method, body: JSON.stringify(body), headers: { "content-type": "application/json", origin: "http://localhost:5173" } });
type Back = { state: string; km: { from: number; to: number } | null; stamp: string; sessions: { id: number; type: string; distanceKm: number }[] } | null;

async function setup() {
  const db = createDb(":memory:");
  const app = createApp(db, loadConfig({ AUTH_MODE: "dev" } as NodeJS.ProcessEnv));
  const settings = (await (await app.request("/api/settings")).json()) as { timezone: string; weekStart: number };
  const today = todayIn(settings.timezone);
  const add = async (days: number, type: string, distanceKm: number) =>
    ((await (await app.request("/api/workouts", json({ date: addDays(today, days), type, distanceKm }))).json()) as { id: number }).id;
  const ids = [await add(0, "threshold", 10), await add(2, "easy", 8), await add(5, "long", 16)];
  // A fever that ended yesterday.
  db.insert(schema.awayPeriods).values({ userId: 1, fromDate: addDays(today, -5), toDate: addDays(today, -1), kind: "off", reason: "sickBody" }).run();
  const home = async () => (await (await app.request("/api/home")).json()) as { back: Back; pause: { floor: { kind: string } } | null };
  const back = async (action: string, stamp?: string) => (await app.request("/api/pause/back", json({ action, stamp }))).status;
  const rows = () => db.select().from(schema.workouts).all().map((w) => ({ id: w.id, type: w.type, km: w.distanceKm, status: w.status }));
  return { db, app, today, ids, home, back, rows, ws: weekStartOf(today, settings.weekStart as never) };
}

describe("the first week back at 70 % (docs/decisions/fartlek-sick-mode.md)", () => {
  it("changes nothing until a yes, then eases the week and its target, and undo puts it back", async () => {
    const { db, ids, home, back, rows, ws } = await setup();
    db.insert(schema.weekTargets).values({ userId: 1, weekStart: ws, km: 60 }).run();
    const target = () => db.select().from(schema.weekTargets).all()[0].km!;
    const plan = rows();
    const offer = (await home()).back!;
    expect(offer).toMatchObject({ state: "offer", km: { from: 34 } });
    expect(offer.sessions.find((s) => s.id === ids[0])!.type).toBe("easy");
    expect(rows()).toEqual(plan);

    expect(await back("ease", "old")).toBe(409);
    expect(rows()).toEqual(plan);
    expect(await back("ease", offer.stamp)).toBe(200);
    expect(rows().reduce((s, w) => s + w.km!, 0)).toBeCloseTo(offer.km!.to, 5);
    expect(target()).toBeLessThan(60);
    expect((await home()).back).toMatchObject({ state: "eased", km: offer.km });

    expect(await back("undo")).toBe(200);
    expect(rows()).toEqual(plan);
    expect(target()).toBe(60);
    expect((await home()).back!.state).toBe("offer");
  });

  it("goes away on Behåll planen, and undo leaves a session changed by hand", async () => {
    const a = await setup();
    await a.back("keep");
    expect((await a.home()).back).toBeNull();

    const b = await setup();
    await b.back("ease", (await b.home()).back!.stamp);
    await b.app.request(`/api/workouts/${b.ids[2]}`, json({ distanceKm: 9 }, "PATCH"));
    await b.back("undo");
    expect(b.rows().find((w) => w.id === b.ids[2])!.km).toBe(9);
    expect(b.rows().find((w) => w.id === b.ids[1])!.km).toBe(8);
  });

  it("isn't offered with a race in the week", async () => {
    const { app, today, home } = await setup();
    await app.request("/api/workouts", json({ date: addDays(today, 6), type: "race", distanceKm: 10 }));
    expect((await home()).back).toBeNull();
  });

  it("gives the plan its own sizes back when a new pause starts, and Ingen ork has a floor", async () => {
    const { app, home, back, rows, ids } = await setup();
    const plan = rows();
    await back("ease", (await home()).back!.stamp);
    await app.request("/api/pause", json({ reason: "tired" }));
    const h = await home();
    expect(h.back).toBeNull();
    expect(h.pause!.floor.kind).toBe("run");
    expect(rows().map((w) => w.km)).toEqual(plan.map((w) => w.km));
    expect(rows().find((w) => w.id === ids[0])!.status).toBe("skipped");
    await app.request("/api/pause/answer", json({ action: "end" }));
    expect(rows()).toEqual(plan);
  });
});
