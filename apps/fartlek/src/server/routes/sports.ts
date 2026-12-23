import type { Db } from "../db";
import * as repo from "../repo";
import { ctxFor, loadSeries, restingHrOn, sportSeries } from "../analysis";
import { ensureBikeEfforts, listPowerEfforts } from "../efforts";
import { addDays, daysBetween } from "../../shared/dates";
import { weightOn } from "../../shared/kcal";
import { loadExample } from "../../shared/loadwhy";
import { autoCriticalPower, bestPowerCurve, wattsPerKg } from "../../shared/power";
import { sportThresholdOn } from "../../shared/sports";
import { bikePowerZonesIn, sportHrZonesIn, swimBands, swimPaceZonesIn } from "../../shared/sportzones";
import { TRI_SPORTS } from "../../shared/types";
import { num, oneOf, router } from "./util";

/** How far back the bike's power curve calls recent. */
export const RECENT_DAYS = 90;

/**
 * The bike and the pool (docs/decisions/fartlek-triathlon.md):
 * - `GET /sports/fitness?days=`: fitness, fatigue and form per sport and in total, beside running's.
 * - `GET /sports/power-curve`: the bike's best power per duration and critical power, all time and the last 90 days.
 * - `GET /sports/:sport`: everything the sport's settings page shows. Thresholds are saved through `/thresholds`, zones and days through `/settings`.
 */
export function sportRoutes(db: Db) {
  const r = router();
  const uid = (c: { get: (k: "user") => { id: number } }) => c.get("user").id;

  r.get("/sports/fitness", (c) => {
    // A ride's load is judged on its watts, so those come first.
    ensureBikeEfforts(db, uid(c), 1000);
    const ctx = ctxFor(db, uid(c)), days = Math.round(num(c.req.query("days") ?? 90, "days", 7, 1100));
    return c.json({ days, ...sportSeries(ctx, days), /** What the plan and Dagsform read: other sports in it by their share. */ running: loadSeries(ctx, days) });
  });

  r.get("/sports/power-curve", (c) => {
    const ctx = ctxFor(db, uid(c)), { userId, today } = ctx;
    const pending = ensureBikeEfforts(db, userId, 1500);
    const efforts = listPowerEfforts(db, userId, "bike"), weights = repo.listWeights(db, userId), kg = weightOn(weights, today);
    const over = (from: string | null) => {
      const cp = autoCriticalPower(efforts, today, daysBetween(from ?? efforts[0]?.date ?? today, today) + 1);
      return {
        from,
        // Watts per kilo as the rider weighed on the day of the effort; critical power as of today.
        curve: bestPowerCurve(efforts, from, today).map((e) => ({ ...e, wPerKg: wattsPerKg(e.watts, weightOn(weights, e.date)) })),
        cp: cp && { cp: cp.cp, wPrimeJ: cp.wPrimeJ, r2: cp.r2, newest: cp.newest, efforts: cp.efforts, wPerKg: wattsPerKg(cp.cp, kg) },
      };
    };
    const ftp = sportThresholdOn(ctx.sportThresholds.bike, today)?.ftp ?? null;
    return c.json({ /** Rides with power. */ rides: new Set(efforts.map((e) => e.activityId)).size, pending, kg, ftp, ftpPerKg: ftp && wattsPerKg(ftp, kg), recent: over(addDays(today, -(RECENT_DAYS - 1))), allTime: over(null) });
  });

  r.get("/sports/:sport", (c) => {
    const sport = oneOf(c.req.param("sport"), TRI_SPORTS, "sport"), ctx = ctxFor(db, uid(c)), { settings, today } = ctx;
    // Read whether the sport is on or not: turning it off keeps them, and the page can say so.
    const list = repo.listSportThresholds(db, ctx.userId, sport), now = sportThresholdOn(list, today);
    const own = settings.sportZones, swim = sport === "swim";
    const pace = swim ? swimPaceZonesIn(own.swimPace, now?.css) : null;
    return c.json({
      sport, on: settings.sports.includes(sport),
      /** The one in force today, with the test it came from and the day it holds from (`effectiveDate`); null = none set. */
      threshold: now,
      history: [...list].sort((a, b) => b.effectiveDate.localeCompare(a.effectiveDate)),
      zones: { power: swim ? null : bikePowerZonesIn(own.bikePower, now?.ftp), pace, hr: sportHrZonesIn(swim ? null : own.bikeHr, now?.hr) },
      bands: pace && swimBands(pace.bounds),
      /** What the sport's load is judged on when the watch has it; "runHr" = heart rate against running's threshold. */
      loadFrom: now?.css ? "pace" : now?.ftp ? "power" : now?.hr ? "hr" : "runHr",
      example: loadExample(sport, now, restingHrOn(ctx)(today)),
      days: settings.crossDays.filter((d) => d.sport === sport).map(({ day, min }) => ({ day, min })),
    });
  });

  return r;
}
