/**
 * "Kvalitetspass i veckan" on Utveckling (docs/decisions/fartlek-second-threshold.md): how many quality sessions the planned
 * week has, from what week size and how many run days a second one (undertröskel) comes in, and when the plan to the next
 * A race gets there.
 */
import * as repo from "./repo";
import { stepRefs, weekSummaries, type Ctx } from "./analysis";
import { activePlanRace, roadFor, roadOthers } from "./raceplan";
import { runDaysOf } from "./routes/nextweek";
import { addDays, weekStartOf } from "../shared/dates";
import { NEXT, qualityKm, secondFromKm, shortRungOf, subRungOf, thirdFromKm, type QualityView } from "../shared/nextweek";


export function qualityView(ctx: Ctx): QualityView {
  const ws = weekStartOf(ctx.today, ctx.settings.weekStart);
  const refs = stepRefs(ctx, ctx.today);
  const fromKm = secondFromKm(refs);
  const days = runDaysOf(ctx.settings).length;
  const planned = repo.listWorkouts(ctx.db, ctx.userId, ws, addDays(ws, 6)).filter((w) => w.type === "threshold" && !w.blueprint && w.steps);
  const km = weekSummaries(ctx, ws, ws)[0]?.targetKm ?? null;
  const work = planned.reduce((s, w) => s + qualityKm(w.steps!, refs), 0);
  const subAt = planned.map((w) => subRungOf(w.steps, refs.thresholdPace)).find((x) => x != null) ?? null;
  const shortAt = planned.map((w) => shortRungOf(w.steps, refs.thresholdPace)).find((x) => x != null) ?? null;
  const thirdKm = thirdFromKm(refs, subAt ?? undefined);
  // The next step's gate: a second session, or with two planned the third.
  const two = planned.length === 2;
  const nextKm = two ? thirdKm : fromKm, nextDays = two ? NEXT.thirdMinDays : NEXT.secondMinDays;

  let forecast: QualityView["forecast"] = null;
  const pr = nextKm != null && planned.length < 3 && days >= nextDays ? activePlanRace(ctx) : null;
  const rows = pr ? repo.planWeeksOf(ctx.db, ctx.userId, pr.race.id) : [];
  if (pr && rows.length) {
    const road = roadFor(ctx, pr, { planStart: rows[0].weekStart, skeleton: null, stored: true, others: roadOthers(ctx, pr, rows[0].weekStart) });
    const w = road.weeks.find((x) => x.weekStart > ws && x.km != null && x.km >= nextKm! && x.role === "build");
    if (w) forecast = { weekStart: w.weekStart, km: w.km!, race: road.race.name };
  }
  return {
    fromKm, needDays: NEXT.secondMinDays,
    week: { weekStart: ws, km, days, sessions: planned.length, share: km ? Math.round((work / km) * 100) / 100 : null },
    sub: subAt != null ? { at: subAt, of: NEXT.subLadder.length } : null,
    thirdFromKm: thirdKm, thirdDays: NEXT.thirdMinDays,
    short: shortAt != null ? { at: shortAt, of: NEXT.shortLadder.length } : null,
    forecast,
  };
}
