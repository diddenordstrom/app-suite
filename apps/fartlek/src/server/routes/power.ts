import { and, eq, isNotNull, sql } from "drizzle-orm";
import type { Db } from "../db";
import * as t from "../db/schema";
import * as repo from "../repo";
import { cpOn, ctxFor, loadSeries, type Ctx } from "../analysis";
import { ensureEfforts, listPowerEfforts } from "../efforts";
import { weekEnds } from "../performance";
import { addDays } from "../../shared/dates";
import { weightOn } from "../../shared/kcal";
import {
  autoCriticalPower, bestPowerCurve, fitCriticalPower, powerFromThreeMinute, powerZonesIn, wattsPerKg, type DatedPowerEffort,
} from "../../shared/power";
import { AUTO_WINDOW_DAYS } from "../../shared/bestefforts";
import { INTENSITY_ZONE_SHARES } from "../../shared/zones";
import { body, date, idParam, num, oneOf, router, BadRequest } from "./util";

/** Fitness, fatigue and form on a day, as the load of the runner's choice makes them. */
function formNow(ctx: Ctx) {
  const p = loadSeries(ctx, 1).at(-1);
  return p ? { date: p.date, ctl: p.ctl, atl: p.atl, tsb: p.tsb, formPct: Math.round(p.formPct) } : null;
}

const withBasis = (ctx: Ctx, loadBasis: "pace" | "power"): Ctx => ({ ...ctx, settings: { ...ctx.settings, power: { ...ctx.settings.power, loadBasis } } });

/**
 * Running power for the Effekt page and the charts (docs/decisions/fartlek-pace-power-zones.md):
 * - `GET /power/summary`: how many runs have power (the page is hidden at 0).
 * - `GET /power`: critical power with the efforts it comes from, zones, the best power per duration, critical power week by week, and
 *   today's fitness and form under both load bases.
 * - `/cp-tests`: critical power tests, like critical speed's.
 */
export function powerRoutes(db: Db) {
  const r = router();
  const uid = (c: { get: (k: "user") => { id: number } }) => c.get("user").id;

  const runsWithPower = (userId: number) =>
    db.select({ n: sql<number>`count(*)` }).from(t.activities).where(and(eq(t.activities.userId, userId), eq(t.activities.isRun, true), isNotNull(t.activities.avgPower))).get()?.n ?? 0;

  r.get("/power/summary", (c) => {
    const userId = uid(c);
    ensureEfforts(db, userId, 500);
    return c.json({ runs: runsWithPower(userId), perKg: repo.getSettings(db, userId).power.perKg });
  });

  r.get("/power", (c) => {
    const ctx = ctxFor(db, uid(c));
    const pending = ensureEfforts(db, ctx.userId, 1500);
    const efforts = listPowerEfforts(db, ctx.userId, "run");
    const settings = ctx.settings.power;
    const resolve = cpOn(ctx);
    const now = resolve(ctx.today);
    const auto = autoCriticalPower(efforts, ctx.today);
    const weights = repo.listWeights(db, ctx.userId);
    const kg = weightOn(weights, ctx.today);
    const zones = powerZonesIn(settings.zones, now?.cp ?? null);
    const recent: DatedPowerEffort[] = bestPowerCurve(efforts, addDays(ctx.today, -(AUTO_WINDOW_DAYS - 1)), ctx.today);
    const cp = now && { ...now, wPerKg: wattsPerKg(now.cp, kg) };
    return c.json({
      runs: runsWithPower(ctx.userId),
      pending,
      settings,
      /** Critical power in force today by the chosen source; null while that source has no value. */
      cp,
      /** The automatic fit from the runs, whatever the source, so the page can show it beside a test or an own value. */
      auto: auto && { cp: auto.cp, wPrimeJ: auto.wPrimeJ, r2: auto.r2, newest: auto.newest, efforts: auto.efforts },
      kg,
      zones: zones && { bounds: zones.bounds, auto: zones.auto, cp: now?.cp ?? null, shares: INTENSITY_ZONE_SHARES },
      /** Best power per duration: the last 84 days and all time, each with its run. */
      best: { recent, allTime: bestPowerCurve(efforts, null, ctx.today) },
      /** Critical power at each week end of the last 26 weeks, by the chosen source (null where it had no value). */
      history: weekEnds(ctx).map((d) => { const x = resolve(d); return { date: d, cp: x?.cp ?? null, wPrimeJ: x?.wPrimeJ ?? null }; }),
      tests: repo.listCpTests(db, ctx.userId),
      /** Today's fitness and form with the load as today (pace) and with power where a run has it: the before → after of the load choice. */
      loadPreview: { basis: settings.loadBasis, pace: formNow(withBasis(ctx, "pace")), power: formNow(withBasis(ctx, "power")) },
    });
  });

  r.get("/cp-tests", (c) => c.json(repo.listCpTests(db, uid(c))));
  /** Maximal efforts (kind "trials": efforts[] of watts + durationS) or the 3-minute test (kind "three_min": avg3minW + last30W). */
  r.post("/cp-tests", async (c) => {
    const b = await body(c);
    const testDate = date(b.date);
    const kind = oneOf(b.kind, ["trials", "three_min"] as const, "kind");
    let inputs: unknown;
    let fit;
    if (kind === "trials") {
      if (!Array.isArray(b.efforts) || b.efforts.length < 2 || b.efforts.length > 5) throw new BadRequest("efforts must list 2 to 5 maximal efforts");
      const efforts = b.efforts.map((e: Record<string, unknown>, i: number) => ({
        watts: num(e?.watts, `effort ${i + 1} power`, 60, 1500),
        durationS: num(e?.durationS, `effort ${i + 1} time`, 120, 1800),
      }));
      inputs = efforts;
      fit = fitCriticalPower(efforts);
    } else {
      const avg3minW = num(b.avg3minW, "3-minute power", 60, 1500);
      const last30W = num(b.last30W, "last 30 s power", 60, 1500);
      inputs = { avg3minW, last30W };
      fit = powerFromThreeMinute(avg3minW, last30W);
    }
    if (!fit) throw new BadRequest("Those results don't give a sensible critical power. Efforts should be maximal and at least a minute apart in length (3–12 minutes is best), and the longer one can't have the higher power.");
    db.insert(t.cpTests).values({ userId: uid(c), date: testDate, kind, inputs: JSON.stringify(inputs), cp: fit.cp, wPrimeJ: fit.wPrimeJ }).run();
    return c.json(repo.listCpTests(db, uid(c)));
  });
  r.delete("/cp-tests/:id", (c) => {
    db.delete(t.cpTests).where(and(eq(t.cpTests.userId, uid(c)), eq(t.cpTests.id, idParam(c.req.param("id"))))).run();
    return c.json(repo.listCpTests(db, uid(c)));
  });

  return r;
}
