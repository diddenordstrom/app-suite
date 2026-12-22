import { describe, expect, it } from "vitest";
import { createApp } from "./app";
import { ctxFor, pinToday } from "./analysis";
import { loadConfig } from "./config";
import { createDb } from "./db";
import * as t from "./db/schema";
import { keySessionSeed, tempoPaceFor } from "./routes/nextweek";
import { addDays } from "../shared/dates";
import { parseLegTime, parseTransition, triTotal } from "../shared/trirace";
import type { Race, Settings } from "../shared/types";

/** A triathlon on the race list (docs/decisions/fartlek-triathlon.md): shown, and never part of anything about running. */
const TODAY = "2026-11-19", NEXT = "2026-11-23", RACE = "2027-01-09";
const json = (body: unknown, method = "POST") => ({ method, body: JSON.stringify(body), headers: { "content-type": "application/json", origin: "http://localhost:5173" } });
const leg = (m: number, goalS: number | null = null) => ({ m, goalS });
const LEGS = { swim: leg(1500, 1800), bike: leg(40000, 4200), run: leg(10000, 2700), t1: 120, t2: 60 };

async function setup() {
  const db = createDb(":memory:");
  pinToday(db, () => TODAY);
  const app = createApp(db, loadConfig({ AUTH_MODE: "dev" } as NodeJS.ProcessEnv));
  const call = async <T,>(p: string, init?: RequestInit, status = 200) => { const r = await app.request(`/api${p}`, init); expect(r.status, `${p} ${await r.clone().text()}`).toBe(status); return r.json() as Promise<T>; };
  await call("/settings", json({ ...(await call<Settings>("/settings")), sports: ["bike", "swim"] }, "PUT"));
  for (let i = 1; i <= 42; i++) if (i % 2) db.insert(t.activities).values({ userId: 1, id: `r${i}`, name: "Run", typeKey: "running", isRun: true, date: addDays(TODAY, -i), startTimeLocal: `${addDays(TODAY, -i)} 07:00:00`, distanceM: 9000, durationS: 3000, avgHr: 145, detailStatus: "na" }).run();
  const addRace = (b: Record<string, unknown>, status = 200) => call<Race[]>("/races", json({ name: "Lake", date: RACE, priority: "A", ...b }), status);
  return { db, call, addRace };
}

describe("a triathlon on the race list", () => {
  it("keeps its legs, with the sum as distance and as goal and result", async () => {
    const { call, addRace } = await setup();
    const [r] = await addRace({ kind: "tri", legs: LEGS, distanceKm: 3, goalSeconds: 100 });
    expect([r.kind, r.distanceKm, r.goalSeconds, r.legs!.bike.m]).toEqual(["tri", 51.5, 8880, 40000]);
    // An older client edits without kind or legs; a missing goal leaves the typed total.
    const [kept] = await call<Race[]>(`/races/${r.id}`, json({ name: "Lake", date: RACE, priority: "B" }, "PUT"));
    expect([kept.kind, kept.distanceKm, kept.goalSeconds]).toEqual(["tri", 51.5, 8880]);
    const [open] = await call<Race[]>(`/races/${r.id}`, json({ name: "Lake", date: TODAY, priority: "B", legs: { ...LEGS, bike: leg(40000), results: { swim: 1700, bike: 4000, run: 2600, t1: 100, t2: 50 } }, goalSeconds: 9000 }, "PUT"));
    expect([open.goalSeconds, open.resultSeconds, open.activityId, open.legs!.results!.run]).toEqual([9000, 8450, null, 2600]);
    await addRace({ kind: "tri" }, 400);
    await addRace({ kind: "tri", legs: { ...LEGS, run: leg(0) } }, 400);
    await addRace({ kind: "duathlon" }, 400);
  });

  it("gives the engine, Home and the predictions what no race gives", async () => {
    const views = async (withTri: boolean) => {
      const { db, call, addRace } = await setup();
      if (withTri) await addRace({ kind: "tri", legs: LEGS });
      const ctx = ctxFor(db, 1);
      const home = await call<Record<string, unknown> & { races: { goalPace: number | null; neededThreshold: number | null; prediction: unknown }[] }>("/home");
      const { races, ...rest } = home;
      return {
        races,
        engine: {
          home: rest, seed: keySessionSeed(ctx, NEXT), tempo: tempoPaceFor(ctx, NEXT),
          next: await call(`/plan/next-week?weekStart=${NEXT}`),
          block: await call(`/plan/block-suggest?startWeek=${NEXT}&weeks=6`),
          hints: await call("/races/hints"), predictions: await call("/races/predictions"),
          results: await call("/races/results"),
        },
      };
    };
    const [none, tri] = [await views(false), await views(true)];
    expect(tri.engine).toEqual(none.engine);
    expect(tri.races).toMatchObject([{ goalPace: null, neededThreshold: null, prediction: null }]);
  });
});

describe("a leg's time as typed", () => {
  it("reads two parts as the leg allows", () => {
    expect(parseLegTime("32:00", "swim", 1500)).toBe(1920);
    expect(parseLegTime("1:15", "swim", 3800)).toBe(4500);
    expect(parseLegTime("1:20", "bike", 40000)).toBe(4800);
    expect(parseLegTime("45:00", "run", 10000)).toBe(2700);
    expect(parseLegTime("1:45", "run", 21100)).toBe(6300);
    expect(parseLegTime("5:10:00", "bike", 180000)).toBe(18600);
    expect(parseLegTime("fast", "run", 10000)).toBeNull();
    expect(parseTransition("2:05")).toBe(125);
    expect(triTotal({ swim: 1, bike: 2, run: null }, 3, 4)).toBeNull();
  });
});
