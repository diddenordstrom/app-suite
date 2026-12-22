import { describe, expect, it, vi } from "vitest";
import { createApp } from "./app";
import { ctxFor, pinToday } from "./analysis";
import { loadConfig } from "./config";
import { createDb } from "./db";
import * as repo from "./repo";
import { listPowerEfforts } from "./efforts";
import { loadDemoData } from "./seed";
import { addDays, weekStartOf } from "../shared/dates";
import { extractPowerEfforts } from "../shared/power";
import { fmtHours } from "../shared/format";
import type { DemoAthlete } from "./config";
import type { WeekSummary } from "../shared/compliance";

vi.setConfig({ testTimeout: 20_000 }); // seeds months of training

const THURSDAY = "2027-06-10";
async function demo(today = THURSDAY, athlete: DemoAthlete = "tri") {
  const db = createDb(":memory:");
  pinToday(db, () => today);
  const app = createApp(db, { ...loadConfig({ AUTH_MODE: "dev" } as NodeJS.ProcessEnv), demoAthlete: athlete });
  const get = async <T,>(p: string) => { const r = await app.request(`/api${p}`); expect(r.status, p).toBe(200); return r.json() as Promise<T>; };
  await get("/settings"); // signs the dev user in
  await loadDemoData(db, 1, athlete);
  return { db, get };
}

describe("the demo triathlete", () => {
  it("is the planned week, done up to Thursday morning", async () => {
    const { db, get } = await demo();
    const { week } = await get<{ week: WeekSummary }>("/home");
    expect(week.sessions.map((s) => `${s.workout.date.slice(8)} ${s.workout.type}${s.workout.sport ? `/${s.workout.sport}` : ""}${s.workout.effort ? `/${s.workout.effort}` : ""} ${s.workout.slot ?? "-"} ${s.outcome}`)).toEqual([
      "07 strength am done", "07 cross/swim/easy pm done", "08 cross/bike/threshold - done", "09 cross/swim/threshold am done", "09 easy pm to_do",
      "10 cross/bike/easy am done", "10 threshold pm to_do", "11 cross/swim/easy noon to_do", "12 cross/bike/long am to_do", "12 easy - to_do", "13 long - to_do",
    ]);
    const sw = week.sportWeek!;
    expect([sw.sessionsDone, sw.sessionsSoFar, sw.sessionsWeek]).toEqual([5, 6, 11]);
    expect(fmtHours(sw.doneS)).toBe("4:41\u00a0h");
    const row = (k: string) => sw.rows.find((r) => r.sport === k)!;
    expect([row("swim").doneM, row("swim").soFarM, row("swim").weekM]).toEqual([4200, 4200, 5700]);
    expect([row("bike").doneS / 60, row("bike").soFarS / 60, row("bike").weekS / 60]).toEqual([139, 135, 315]);
    expect([row("run").doneM, row("run").soFarM, row("run").weekM]).toEqual([0, 9000, 40000]);
    expect([week.keyDone, week.keySoFar, week.keyPlanned]).toEqual([2, 2, 5]);
    // The two rides' watts, and the brick: the run points at the ride before it.
    const acts = repo.listActivities(db, 1, { from: week.weekStart });
    expect(acts.filter((a) => a.typeKey === "road_biking").map((a) => [a.durationS / 60, a.avgPower])).toEqual([[61, 158], [78, 212]]);
    const [ride, run] = week.sessions.filter((s) => s.workout.date.endsWith("12"));
    expect(run.workout.brickOf).toBe(ride.workout.id);
    expect(week.sessions.find((s) => s.workout.type === "threshold" && s.workout.date === THURSDAY)!.workout.steps).not.toBeNull();
  });

  it("has the blocks, the race and the thresholds, with a swim threshold only when asked for", async () => {
    const { db, get } = await demo();
    const plan = await get<{ blocks: { name: string | null; weeks: number; startWeek: string; goalSports?: unknown }[]; races: { name: string; date: string; kind?: string; legs?: { swim: { m: number } } }[]; weeks: WeekSummary[] }>("/plan?from=2027-05-17&to=2027-07-11");
    expect(plan.blocks.map((b) => [b.startWeek, b.weeks])).toEqual([["2027-04-05", 6], ["2027-05-17", 8], ["2027-07-12", 3], ["2027-08-02", 1]]);
    expect(plan.blocks[1]).toMatchObject({ name: "Bygg, cykelfokus", goalSports: { swim: 1200, bike: 2520, run: 1680 } });
    expect(plan.races[0]).toMatchObject({ date: "2027-08-01", kind: "tri", legs: { swim: { m: 1500 } } });
    expect(plan.weeks.map((w) => w.keyPlanned)).toEqual([4, 4, 2, 5, 4, 4, 2, 4]);
    expect(plan.weeks.slice(0, 3).map((w) => w.keyDone)).toEqual([4, 4, 2]);
    expect(plan.weeks.every((w) => !!w.sportWeek)).toBe(true);
    const ctx = ctxFor(db, 1);
    expect(ctx.thresholds.at(-1)).toMatchObject({ paceSecPerKm: 287, hr: 169 });
    expect(ctx.sportThresholds.bike.map((x) => [x.effectiveDate, x.ftp, x.hr])).toEqual([["2027-03-01", 238, 162], ["2027-05-24", 245, 162]]);
    expect(ctx.sportThresholds.swim).toEqual([]);
    const css = await demo(THURSDAY, "tri-css");
    expect(ctxFor(css.db, 1).sportThresholds.swim).toMatchObject([{ css: 114, test: { kind: "css", t400: 432, t200: 204 } }]);
  });

  it("carries what a watch gives: watts, rpm, lengths with rests and drills, open water and a trainer ride", async () => {
    const { db } = await demo();
    const acts = repo.listActivities(db, 1);
    expect(acts.at(-1)!.date <= addDays(THURSDAY, -70)).toBe(true);
    expect(new Set(acts.map((a) => a.typeKey))).toEqual(new Set(["running", "road_biking", "indoor_cycling", "lap_swimming", "open_water_swimming", "strength_training"]));
    const trainer = acts.find((a) => a.typeKey === "indoor_cycling")!, ts = repo.getStream(db, 1, trainer.id)!;
    expect(trainer.distanceM).toBe(0);
    expect(ts.speed.every((v) => v == null)).toBe(true);
    expect(ts.cad!.every((v) => v! > 70 && v! < 100)).toBe(true);
    // The 20 minutes the FTP rests on are in the test ride.
    const test = acts.find((a) => a.name.startsWith("FTP"))!;
    expect(Math.abs(extractPowerEfforts(repo.getStream(db, 1, test.id), [1200])[0].watts - 258)).toBeLessThan(2);
    const pool = acts.find((a) => a.typeKey === "lap_swimming" && a.distanceM === 1800)!, sd = repo.getSwimDetail(db, 1, pool.id)!;
    expect(sd.lengths.filter((l) => l.active)).toHaveLength(72);
    expect(sd.lengths.some((l) => !l.active && l.durationS > 5)).toBe(true);
    expect(sd.lengths.filter((l) => l.stroke === "drill").every((l) => l.strokes === null)).toBe(true);
    expect(sd.lengths.some((l) => l.stroke === "drill")).toBe(true);
    expect(pool).toMatchObject({ poolM: 25, swimS: sd.swimS });
    expect(pool.swimS!).toBeLessThan(pool.durationS);
    expect(repo.getLaps(db, 1, pool.id).some((l) => l.activeLengths === 0 && l.distanceM === 0)).toBe(true);
    const open = acts.find((a) => a.typeKey === "open_water_swimming")!;
    expect(repo.getSwimDetail(db, 1, open.id)).toMatchObject({ poolM: null, lengths: [] });
    expect(listPowerEfforts(db, 1, "bike").length).toBeGreaterThan(50);
    expect(listPowerEfforts(db, 1, "run")).toEqual([]);
  });

  it("works on every weekday, with nothing done after today", async () => {
    for (let i = 0; i < 7; i++) {
      const today = addDays("2027-06-07", i), { db, get } = await demo(today);
      const { week } = await get<{ week: WeekSummary }>("/home");
      expect(week.sessions).toHaveLength(11);
      expect(week.weekStart).toBe(weekStartOf(today, "monday"));
      await get("/plan");
      await get("/blocks");
      expect(repo.listActivities(db, 1).every((a) => a.date <= today), today).toBe(true);
      // Past days are done, all but Wednesday's run; every result stands on the day it was planned.
      for (const s of week.sessions) if (s.workout.date < today) expect(s.outcome, `${today} ${s.workout.date} ${s.workout.type}`).toBe(s.workout.date === "2027-06-09" && s.workout.type === "easy" ? "to_do" : "done");
      for (const s of week.sessions) if (s.activity) expect(s.activity.date).toBe(s.workout.date);
    }
  }, 60_000);

  it("can't be turned on in production", () => {
    const env = { NODE_ENV: "production", AUTH_MODE: "oidc", OIDC_ISSUER: "https://i", OIDC_CLIENT_ID: "c", SESSION_SECRET: "x".repeat(40), RUNPLAN_MASTER_KEY: "y".repeat(40), PUBLIC_URL: "https://f.example", DEMO_ATHLETE: "tri" };
    expect(loadConfig(env as unknown as NodeJS.ProcessEnv).demoAthlete).toBeNull();
    expect(loadConfig({ AUTH_MODE: "dev", DEMO_ATHLETE: "tri" } as unknown as NodeJS.ProcessEnv).demoAthlete).toBe("tri");
    expect(loadConfig({ AUTH_MODE: "dev", DEMO_ATHLETE: "other" } as unknown as NodeJS.ProcessEnv).demoAthlete).toBeNull();
  });
});
