import type { Ctx } from "./analysis";
import * as repo from "./repo";
import { phaseRace } from "./racephase";
import { tempoPaceFor } from "./routes/nextweek";
import type { WeekSummary } from "../shared/compliance";
import { addDays, type ISODate } from "../shared/dates";
import { SPICE, spiceSteps, spiceWeek, type Spice, type SpiceOffer } from "../shared/nextweek";
import type { Workout } from "../shared/types";

/*
 * Spice the long run on Idag (docs/decisions/fartlek-phased-road.md, step 6): the week's planned easy long run on an offer week
 * (`spiceWeek`, every other build week in base and build) gets the four choices. Choosing nothing changes nothing.
 */

export const SPICES: readonly Spice[] = ["progressive", "fastFinish", "hilly"];


/** A long run that may take a spice: planned, still ahead, easy or already spiced (no blueprint, no other steps), long enough. */
export function spiceable(w: Workout, today: ISODate): boolean {
  return w.type === "long" && w.status === "planned" && w.date >= today && !w.blueprint
    && (!w.steps || SPICES.includes(w.focus as Spice)) && (w.distanceKm ?? 0) >= SPICE.fromKm;
}

/** The offer for `week`'s long run, or null: not an offer week, a lighter week (`lighter`), the race phase, a race in the week. */
export function spiceOffer(ctx: Ctx, week: WeekSummary, lighter: boolean): SpiceOffer | null {
  if (lighter || !spiceWeek(week.weekStart) || phaseRace(ctx, week.weekStart)) return null;
  if (week.sessions.some((s) => s.workout.type === "race")) return null;
  // It speaks of a road race's pace; the runner whose next goal is a triathlon has none.
  if (repo.listRaces(ctx.db, ctx.userId).filter((r) => r.priority === "A" && r.date >= ctx.today).sort((a, b) => a.date.localeCompare(b.date))[0]?.kind?.match(/tri|swimrun/)) return null;
  const long = week.sessions.find((s) => (s.outcome === "to_do" || s.outcome === "upcoming") && spiceable(s.workout, ctx.today))?.workout;
  if (!long || long.date > addDays(week.weekStart, 6)) return null;
  return offerFor(ctx, long, week.weekStart);
}

export function offerFor(ctx: Ctx, w: Workout, weekStart: ISODate): SpiceOffer | null {
  const mp = tempoPaceFor(ctx, weekStart);
  if (!mp) return null;
  const km = w.distanceKm!;
  const offers = spiceSteps(km, mp);
  const last = offers.fastFinish.items.at(-1);
  return { workout: w, km, mp: Math.round(mp), offers, fastKm: last?.kind === "step" ? last.step.km ?? 0 : 0 };
}
