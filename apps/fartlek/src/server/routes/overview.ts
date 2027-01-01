import { eq } from "drizzle-orm";
import type { Db } from "../db";
import * as t from "../db/schema";
import { awayAtFor } from "../raceplan";
import { PAUSE, injuryWay, offerArea, pauseDay, pauseOn } from "../../shared/pause";
import { FLOOR, floorDone, floorOf, usualMinutes } from "../../shared/floor";
import { PAUSE_REASONS } from "../../shared/pause";
import { backView } from "../back";
import { injuryStop, RACE_PHASE } from "../../shared/racephase";

/** The days the injury offer shows pain for, today included. */
const INJURY_OFFER_DAYS = 5;
import { r1 } from "../../shared/num";
import * as repo from "../repo";
import { ctxFor, loadOf, loadSeries, planEnd, runMetrics, sportRefsOn, planRefsOn, stepRefs, weekSummaries, weekSummariesWithHistory, withSportWeek, type Ctx } from "../analysis";
import { blockEnd, blockOn } from "../../shared/blocks";
import { addDays, monthEnd, monthStart, range, daysBetween, weekStartOf } from "../../shared/dates";
import { summarizeMonth } from "../../shared/compliance";
import { countdown, goalPace, neededThreshold, painTrends, readiness } from "../../shared/recovery";
import { PROPOSAL_DAYS, proposeThreshold, rangeCheck, sessionPoint, thresholdOn, intervalLaps, judgedPace, withGap } from "../../shared/threshold";
import { trustedRatio } from "../../shared/gap";
import { compareWithThreshold, csZones } from "../../shared/criticalspeed";
import { carbsPerHour, durability, fuelAdvice, giScore, MIN_DURABILITY_S, trainedFuel } from "../../shared/activitylog";
import { longestStep } from "../../shared/blocks";
import { longRunCatchUp, overloadOf, reviewWeek } from "../../shared/weekreview";
import { planRaceFor } from "../raceplan";
import { RACE_PLAN } from "../../shared/raceplan";
import { COACH } from "../../shared/coach";
import { guardsFor } from "../../shared/guards";
import { profileOf } from "../../shared/profile";
import { hardSession, keyFixes, lowFormPlan, missedSessions, movePlan, rebalance, todaySessions, tooFastEasy, tooHardPlan, TODAY } from "../../shared/today";
import { plannedLoad } from "../../shared/load";
import { effortOf, disciplineOf, isRunRace } from "../../shared/sports";
import { sportWeek } from "../../shared/sportweek";
import { mixedDay, mixedMonth, weekDays, type HomeTri } from "../../shared/triday";
import type { WeekSummary } from "../../shared/compliance";
import { isTriSport, type Activity } from "../../shared/types";
import { router } from "./util";
import { weatherTemps } from "../weather";
import { HEAT, heatView } from "../../shared/heat";
import { EASY_MIN, type ZoneSecs } from "../../shared/zones";
import { RAMP, meanRamp, rampWeeks, weekRhythms } from "../../shared/rhythm";
import { qualityView } from "../quality";
import { ensureBands, rowsOf, toZoneTimes } from "../bands";
import { spiceOffer } from "../spice";
import { bidView } from "../reveal";
import { bestEffortsView, hrCurveView, perfData, racePrediction, racePredictions, standardPredictions, vo2maxView } from "../performance";

/** Longest window the trend curves keep one point a day for. */
export const TRENDS_DAILY_DAYS = 550;

/**
 * A run's cadence from its stored laps: weighted by lap time, leaving out laps under 100 spm (walking or
 * standing), so a walk break does not pull it down. Null when the watch gave no cadence.
 */
export function lapCadence(laps: { durationS: number; cadence?: number | null }[]): number | null {
  let sum = 0, secs = 0;
  for (const l of laps) if (l.cadence != null && l.cadence > 100 && l.durationS > 0) { sum += l.cadence * l.durationS; secs += l.durationS; }
  return secs ? Math.round(sum / secs) : null;
}

/** Wellness thinned to one row a week (ending on today's weekday): the mean HRV and resting HR of the seven days. */
export function thinWellness<W extends { date: string; hrvWeeklyAvg: number | null; restingHr: number | null; hrvBaselineLow: number | null }>(days: W[], today: string): W[] {
  const out: W[] = [];
  let bucket: W[] = [];
  const mean = (vs: (number | null)[]) => {
    const v = vs.filter((x): x is number => x != null);
    return v.length ? Math.round((v.reduce((a, x) => a + x, 0) / v.length) * 10) / 10 : null;
  };
  for (const d of days) {
    bucket.push(d);
    if (daysBetween(d.date, today) % 7 === 0) {
      out.push({ ...d, hrvWeeklyAvg: mean(bucket.map((x) => x.hrvWeeklyAvg)), restingHr: mean(bucket.map((x) => x.restingHr)), hrvBaselineLow: bucket.findLast((x) => x.hrvBaselineLow != null)?.hrvBaselineLow ?? null });
      bucket = [];
    }
  }
  return out;
}

export function readinessFor(ctx: Ctx) {
  const runs = repo.listActivities(ctx.db, ctx.userId, { from: addDays(ctx.today, -60) }).filter((a) => a.isRun);
  const daily = new Map<string, number>();
  for (const a of runs) daily.set(a.date, (daily.get(a.date) ?? 0) + a.distanceM / 1000);
  const pain = repo.listPain(ctx.db, ctx.userId, addDays(ctx.today, -90));
  const trends = painTrends(runs.map((a) => ({ id: a.id, date: a.date })), pain);
  const wellness = repo.listWellness(ctx.db, ctx.userId, addDays(ctx.today, -35));
  const checkins = repo.listCheckins(ctx.db, ctx.userId, addDays(ctx.today, -28));
  const last = loadSeries(ctx, 1).at(-1);
  const ready = readiness({ today: ctx.today, dailyKm: daily, firstActivity: repo.firstActivityDate(ctx.db, ctx.userId), tsb: last?.tsb ?? null, formPct: last?.formPct ?? null, painTrends: trends, pain, wellness, checkins });
  return { readiness: ready, trends, wellness, checkins };
}

/**
 * Home's numbers in time (docs/decisions/fartlek-triathlon.md): the bars, today's card and the month, each only when a sport that is
 * turned on is part of it, and the latest ride or swim. Undefined for a runner, whose answer is as it always was.
 */
function triHome(ctx: Ctx, week: WeekSummary, month: WeekSummary[], lastRun: Activity | null): HomeTri | undefined {
  const { sports } = ctx.settings, { today } = ctx;
  if (!sports.length) return undefined;
  const refs = planRefsOn(ctx, today), thr = thresholdOn(ctx.thresholds, today), own = sportRefsOn(ctx, today);
  const timed = month.map((w) => withSportWeek(ctx, w));
  // One unit for the whole month: its run weeks in time too, once one week has more than running.
  const inTime = timed.some((w) => w.sportWeek) ? timed.map((w) => {
    const end = addDays(w.weekStart, 6);
    return { ...w, sportWeek: w.sportWeek ?? sportWeek(w, planRefsOn(ctx, end < today ? end : today), today) };
  }) : null;
  const newest = repo.listActivities(ctx.db, ctx.userId, { limit: 20 }).find((a) => { const d = a.isRun ? null : disciplineOf(a.typeKey); return isTriSport(d) && sports.includes(d); });
  const newer = newest && (!lastRun || newest.startTimeLocal > lastRun.startTimeLocal) ? { ...newest, load: loadOf(ctx, newest).load } : undefined;
  return {
    days: withSportWeek(ctx, week).sportWeek && weekDays(week, refs, today),
    day: mixedDay(week, sports, refs, today, { done: (a) => loadOf(ctx, a).load, planned: (w) => plannedLoad(w, thr, own) }),
    month: inTime ? mixedMonth(inTime, today >= monthEnd(today), today) : undefined,
    last: newer,
  };
}

/** Threshold sessions as chart points. Each reads its stream for the laps' GAP, so `from` keeps Home to the proposal's window. */
function thresholdPoints(ctx: Ctx, from?: string) {
  const flagged = repo.listActivities(ctx.db, ctx.userId, { from }).filter((a) => a.thresholdFlag);
  const lapMap = repo.lapsByActivity(ctx.db, ctx.userId);
  return flagged.map((a) => {
    const est = thresholdOn(ctx.thresholds, a.date);
    // Judged on grade-adjusted pace when the stream has altitude (shared/gap.ts), else on raw pace.
    const raw = lapMap.get(a.id) ?? [];
    const laps = raw.length && a.hasDetail ? withGap(raw, repo.getStream(ctx.db, ctx.userId, a.id)) : raw;
    const p = sessionPoint({ date: a.date, laps }, est?.paceSecPerKm);
    if (!p) return null;
    const iv = intervalLaps(laps, est?.paceSecPerKm);
    const inRange = est?.paceSecPerKm ? iv.filter((l) => rangeCheck(judgedPace(l), est.paceSecPerKm!) === "in").length : null;
    return { ...p, activityId: a.id, name: a.name, inRange };
  }).filter((p): p is NonNullable<typeof p> => !!p).sort((a, b) => a.date.localeCompare(b.date));
}

export function overviewRoutes(db: Db) {
  const r = router();
  const uid = (c: { get: (k: "user") => { id: number } }) => c.get("user").id;

  r.get("/home", (c) => {
    const ctx = ctxFor(db, uid(c));
    const ms = monthStart(ctx.today), me = monthEnd(ctx.today);
    // Up to the week after today at least: the key sessions ahead are checked against what was run.
    const until = addDays(ctx.today, TODAY.aheadDays);
    const sw = weekSummariesWithHistory(ctx, addDays(ctx.today, -28), me < until ? until : me);
    const weeks = sw.weeks;
    const week = weeks.find((w) => w.weekStart <= ctx.today && addDays(w.weekStart, 6) >= ctx.today)!;
    const prev4 = weeks.filter((w) => w.weekStart < week.weekStart).slice(-4);
    const ringGoal = week.targetKm ?? (prev4.length ? Math.round((prev4.reduce((a, w) => a + w.actualKm, 0) / prev4.length) * 10) / 10 || null : null);
    const monthWeeks = weeks.filter((w) => addDays(w.weekStart, 6) >= ms && w.weekStart <= me);
    const month = summarizeMonth(monthWeeks, ctx.today >= me);

    const races = repo.listRaces(db, ctx.userId).filter((x) => x.date >= ctx.today).slice(0, 3);
    let perfCache: ReturnType<typeof perfData> | null = null;
    const perf = () => (perfCache ??= perfData(ctx));
    const current = thresholdOn(ctx.thresholds, ctx.today);
    const { readiness: ready, trends, wellness, checkins } = readinessFor(ctx);
    const weekEnd = addDays(week.weekStart, 6);
    const runDays = ctx.settings.runDays;
    const missed = missedSessions(week.sessions, ctx.today).map((s) => {
      const plan = movePlan(s.workout, week.sessions, ctx.today, weekEnd, runDays);
      return { ...s, moveTo: plan?.kind === "move" ? plan.date : null, swap: plan?.kind === "swap" ? plan : null };
    });
    const lastRunA = repo.listActivities(db, ctx.userId, { limit: ctx.settings.sports.length ? 100 : 20 }).find((a) => a.isRun) ?? null;
    const series = loadSeries(ctx, 42);
    const latestW = [...wellness].reverse();
    const garmin = db.select().from(t.garminAccounts).where(eq(t.garminAccounts.userId, ctx.userId)).get();
    const icu = db.select().from(t.intervalsAccounts).where(eq(t.intervalsAccounts.userId, ctx.userId)).get();
    const icuPull = icu?.pull ? icu : null;
    const block = blockOn(ctx.today, repo.listBlocks(db, ctx.userId));
    // A session much harder than planned in the last days (a planned ride or swim has no part in this: the dial is about runs): the first step of the dial (docs/decisions/fartlek-adaptive-engine.md).
    const recent = sw.all.flatMap((w) => w.sessions).filter((x) => x.activity && !effortOf(x.workout) && (x.outcome === "done" || x.outcome === "short"));
    const hard = hardSession(recent.map((x) => ({ workout: x.workout, actual: loadOf(ctx, x.activity!).load, planned: plannedLoad(x.workout, thresholdOn(ctx.thresholds, x.workout.date), sportRefsOn(ctx, x.workout.date)) })), ctx.today);
    const tooHard = hard ? tooHardPlan(hard, week.sessions, ctx.today, weekEnd, runDays, { score: ready.score, units: ctx.settings.units, thresholdPace: stepRefs(ctx, ctx.today).thresholdPace, easyPace: stepRefs(ctx, ctx.today).easyPace, repsByKm: ctx.settings.repsByKm }) : null;
    // Monday's check-in: how last week went (the card shows it through the first days of the week, docs/decisions/fartlek-adaptive-engine.md).
    const prevWeek = weeks.find((w) => w.weekStart === addDays(week.weekStart, -7));
    const review = prevWeek ? reviewWeek(prevWeek, ctx.today, awayAtFor(ctx)(prevWeek.weekStart)?.offDays ?? []) : null;
    const longRun = week.sessions.find((x) => x.workout.type === "long" && x.workout.status === "planned" && (x.outcome === "to_do" || x.outcome === "upcoming"))?.workout ?? null;
    const longest = longRun?.distanceKm ? longestStep(longRun.date, longRun.distanceKm, sw.history)?.refKm ?? 0 : 0;
    const catchUp = review && review.kind === "small" ? longRunCatchUp(review, longRun, longest) : null;
    // Overload: form run under the governor's floor (a race plan's deeper one inside a plan, lifted by the runner's profile) two
    // weeks in a row, or far under it last week; not when this week is already lighter (docs/decisions/fartlek-training-styles.md).
    const floor = (planRaceFor(ctx, week.weekStart) ? RACE_PLAN.buildFloor : COACH.floor) + guardsFor(profileOf(ctx.settings)).floorShift;
    const planRole = repo.listPlanWeeks(db, ctx.userId, week.weekStart, week.weekStart)[0]?.role ?? null;
    const lighterNow = /backoff/i.test(repo.getTargets(db, ctx.userId, week.weekStart, week.weekStart).get(week.weekStart)?.note ?? "")
      || (planRole != null && planRole !== "build");
    const overload = lighterNow ? null : overloadOf(series, week.weekStart, floor);

    // Sick mode (docs/decisions/fartlek-sick-mode.md): the pause today falls in, and what the week held before it.
    const pauseNow = pauseOn(repo.listAway(db, ctx.userId), ctx.today);
    const before = pauseNow ? week.sessions.filter((x) => x.workout.date < pauseNow.from && x.activity && (x.outcome === "done" || x.outcome === "short")) : [];
    // Injury: the way back, from the pain answered since the pause began; without a pause, the offer when the pain says injury.
    const painLog = repo.listPain(db, ctx.userId, addDays(ctx.today, -Math.max(PAUSE.maxDays, RACE_PHASE.injury.windowDays)));
    const injuryArea = pauseNow?.reason === "injury" ? pauseNow.label ?? null : null;
    const stop = pauseNow ? null : injuryStop(painLog, ctx.today);
    const dismissed = db.select({ on: t.injuryOffers.dismissedOn }).from(t.injuryOffers).where(eq(t.injuryOffers.userId, ctx.userId)).get()?.on ?? null;
    const offerFrom = addDays(ctx.today, -(INJURY_OFFER_DAYS - 1));
    const injuryOffer = stop && (!dismissed || stop.dates.at(-1)! > dismissed) ? {
      reason: stop.reason, level: stop.level, dates: stop.dates, area: offerArea(painLog, stop.dates),
      days: Array.from({ length: INJURY_OFFER_DAYS }, (_, k) => addDays(offerFrom, k)).map((date) => {
        const on = painLog.filter((x) => x.date === date);
        return { date, level: on.length ? Math.max(...on.map((x) => x.level)) : null };
      }),
    } : null;
    // The floor (shared/floor.ts): the least that keeps fitness, from what is usual before the pause, or before today for a new one.
    const floorFrom = pauseNow?.from ?? ctx.today;
    const floorActs = repo.listActivities(db, ctx.userId, { from: addDays(floorFrom, -7 * FLOOR.weeks) });
    const usual = usualMinutes(floorActs, floorFrom);
    const floorNow = pauseNow && floorOf(pauseNow.reason, usual);
    const back = pauseNow ? null : backView(ctx);
    const pause = pauseNow && {
      floor: { ...floorNow!, done: floorDone(floorNow!, floorActs, pauseNow.from, ctx.today) },
      id: pauseNow.id!, reason: pauseNow.reason, from: pauseNow.from, to: pauseNow.to, day: pauseDay(pauseNow.from, ctx.today),
      area: injuryArea, way: injuryArea ? injuryWay(painLog, injuryArea, pauseNow.from, ctx.today) : null,
      before: { sessions: before.length, km: r1(before.reduce((a, x) => a + (x.activity!.isRun ? x.activity!.distanceM / 1000 : 0), 0)) },
      // Only a morning push that would have been sent is one that the pause silences.
      pushOff: !!db.select({ time: t.morningPush.time }).from(t.morningPush).where(eq(t.morningPush.userId, ctx.userId)).get()?.time
        && !!db.select({ u: t.pushSubscriptions.userId }).from(t.pushSubscriptions).where(eq(t.pushSubscriptions.userId, ctx.userId)).get(),
    };

    return c.json({
      today: ctx.today,
      pause,
      // What each reason's floor would be, for the pause sheet's proposal.
      floors: Object.fromEntries(PAUSE_REASONS.map((x) => [x, floorOf(x, usual)])),
      back,
      injuryOffer,
      hasData: repo.countActivities(db, ctx.userId) > 0,
      week: withSportWeek(ctx, week), tri: triHome(ctx, week, monthWeeks, lastRunA), ringGoal, ringGoalSource: week.targetKm ? "plan" : ringGoal ? "average" : null,
      remaining: week.sessions.filter((s) => s.outcome === "to_do"),
      month: { ...month, weeks: monthWeeks.map((w) => ({ weekStart: w.weekStart, actualKm: w.actualKm, targetKm: w.targetKm, status: w.status })) },
      readiness: ready,
      painTrends: trends,
      todaySessions: todaySessions(week.sessions, ctx.today),
      review: review && { ...review, weekEnd: addDays(review.weekStart, 6), catchUp },
      overload,
      tooHard,
      // The app's own easy score, the one shown next to the run, so the two never disagree.
      tooFast: tooFastEasy(sw.all.flatMap((w) => w.sessions), ctx.today, (a) => runMetrics(ctx, a).easyScore),
      missed,
      lowForm: lowFormPlan(ready.verdict, week.sessions, ctx.today, weekEnd, runDays),
      keyFixes: keyFixes(sw.all.flatMap((w) => w.sessions), sw.history, ctx.today, {
        easyPace: stepRefs(ctx, ctx.today).easyPace, thresholdPace: current?.paceSecPerKm ?? null, units: ctx.settings.units, repsByKm: ctx.settings.repsByKm,
        weekStart: ctx.settings.weekStart,
      }),
      // Spice the week's easy long run (docs/decisions/fartlek-phased-road.md, step 6): an offer, never a change. Not in an eased week back.
      spice: pauseNow || back?.state === "eased" ? null : spiceOffer(ctx, week, lighterNow),
      feel: checkins.find((x) => x.date === ctx.today)?.feel ?? null,
      // What today's check-in already holds, to prefill its sheet: the soreness word and the pain from the check-in.
      checkin: {
        soreness: checkins.find((x) => x.date === ctx.today)?.soreness ?? null,
        pain: painLog.filter((x) => x.date === ctx.today && x.activityId == null).sort((a, b) => b.level - a.level)[0] ?? null,
      },
      // Shown as a Garmin info row next to the signals; it doesn't affect today's form.
      bodyBattery: latestW.find((w) => w.bodyBatteryMax != null && daysBetween(w.date, ctx.today) <= 1) ?? null,
      races: races.map((x, i) => {
        // A triathlon has no pace of its own to ask a threshold for, and nothing to predict.
        const gp = x.goalSeconds && isRunRace(x) ? goalPace(x.goalSeconds, x.distanceKm) : null;
        // Only the first race gets a prediction on Home; the Races page has them all.
        const p = i === 0 && isRunRace(x) ? racePrediction(ctx, x, perf()) : null;
        return {
          ...x, countdown: countdown(ctx.today, x.date), goalPace: gp, neededThreshold: gp ? neededThreshold(gp, x.distanceKm) : null,
          prediction: p && { seconds: p.current?.seconds ?? null, trendPerWeek: p.trendPerWeek },
        };
      }),
      threshold: current,
      proposal: proposeThreshold(thresholdPoints(ctx, addDays(ctx.today, -PROPOSAL_DAYS)), current, ctx.today),
      lastRun: lastRunA ? { ...lastRunA, ...runMetrics(ctx, lastRunA) } : null,
      fitness: series.at(-1) ?? null,
      loadTrend: series.map((p) => ({ date: p.date, ctl: p.ctl, atl: p.atl })),
      block,
      // "connected" means runs come in from somewhere: Garmin, or intervals.icu standing in for it.
      garmin: icuPull ? { connected: true, lastSyncAt: icuPull.lastSyncAt, lastError: icuPull.syncError, daysLeft: null } : garmin ? {
        connected: true, lastSyncAt: garmin.lastSyncAt, lastError: garmin.lastError,
        daysLeft: garmin.keyExpiresOn ? daysBetween(ctx.today, garmin.keyExpiresOn) : null,
      } : { connected: false },
      // The intervals.icu add-on: which of today's workouts were sent on to the watch.
      watch: db.select({ id: t.intervalsAccounts.userId }).from(t.intervalsAccounts).where(eq(t.intervalsAccounts.userId, ctx.userId)).get()
        ? { sent: db.select({ id: t.intervalsEvents.workoutId }).from(t.intervalsEvents).where(eq(t.intervalsEvents.userId, ctx.userId)).all().map((r) => r.id) }
        : null,
    });
  });

  /** What spreading `km` struck from this week over the runs still ahead would change; nothing is saved. */
  r.get("/home/rebalance", (c) => {
    const ctx = ctxFor(db, uid(c));
    const km = Math.min(Math.max(Number(c.req.query("km")) || 0, 0), 100);
    const sw = weekSummariesWithHistory(ctx, ctx.today, ctx.today);
    const week = sw.weeks.find((w) => w.weekStart <= ctx.today && addDays(w.weekStart, 6) >= ctx.today);
    if (!week) return c.json({ changes: [], placedKm: 0, leftoverKm: km, weekKm: 0 });
    return c.json(rebalance(km, week.sessions, ctx.today, sw.history));
  });

  r.get("/trends", (c) => {
    const ctx = ctxFor(db, uid(c));
    // The window the curves cover: Utveckling's range (3 or 6 months, a year, or everything from the first
    // activity), else `weeks` back from today as before.
    const nWeeks = Math.min(Math.max(Number(c.req.query("weeks")) || 12, 4), 104);
    const win = c.req.query("range");
    const first = repo.firstActivityDate(db, ctx.userId);
    const span = win === "3m" ? 91 : win === "6m" ? 183 : win === "1y" ? 365
      : win === "all" ? Math.max(90, first ? daysBetween(first, ctx.today) + 1 : 0)
      : Math.max(90, nWeeks * 7);
    const from = addDays(ctx.today, -(span - 1));
    // Past a year and a half the daily curves are thinned to one point a week.
    const weekly = span > TRENDS_DAILY_DAYS;

    // Km per week is on Statistik's period view; the portfolio's Fartlek landing still draws it from here.
    const weeks = weekSummaries(ctx, addDays(ctx.today, -(nWeeks * 7 - 1)), addDays(ctx.today, 28));

    const acts = repo.listActivities(db, ctx.userId, { from });
    const metrics = new Map(acts.map((a) => [a.id, runMetrics(ctx, a)]));
    const runsInWindow = acts.filter((a) => a.isRun);
    // Cadence comes from the stored laps; it rises with pace, so it is only compared across easy runs.
    const lapsOf = repo.lapsByActivity(db, ctx.userId);
    const easyRuns = runsInWindow.filter((a) => !a.thresholdFlag).map((a) => {
      const m = metrics.get(a.id)!;
      // Easy pace is grade-adjusted when the run has altitude (shared/gap.ts), so a hilly route isn't read as lost
      // fitness; `rawPace` keeps the plain pace.
      const rawPace = a.distanceM ? a.durationS / (a.distanceM / 1000) : null;
      const ratio = trustedRatio(a.gapRatio);
      return {
        id: a.id, date: a.date, km: a.distanceM / 1000, hr: a.avgHr, pace: rawPace != null && ratio != null ? rawPace / ratio : rawPace, rawPace,
        score: m.easyScore,
        cadence: lapCadence(lapsOf.get(a.id) ?? []),
      };
    }).reverse();

    const nextA = repo.listRunRaces(db, ctx.userId).find((x) => x.date > ctx.today && x.priority === "A" && daysBetween(ctx.today, x.date) <= 200);
    const end = planEnd(ctx);
    const pmcFull = loadSeries(ctx, span, end ?? undefined);
    const pmcSeries = weekly ? pmcFull.filter((p, i) => p.projected || i === pmcFull.length - 1 || daysBetween(p.date, ctx.today) % 7 === 0) : pmcFull;

    // Ramp and Variation i veckan: the last 12 weeks (and 2 planned) from their own series, whatever the range.
    const thisWeek = weekStartOf(ctx.today, ctx.settings.weekStart);
    const rhythmSeries = loadSeries(ctx, daysBetween(addDays(thisWeek, -(RAMP.weeks - 1) * 7 - 1), ctx.today) + 1, end ?? undefined);
    const ramp = rampWeeks(rhythmSeries, ctx.today, ctx.settings.weekStart);
    const ctlNow = rhythmSeries.filter((p) => !p.projected).at(-1)?.ctl ?? 0;
    // The period's time in the five heart rate zones, runs only, for Fördelning.
    const zoneSecs: ZoneSecs = [0, 0, 0, 0, 0];
    for (const a of runsInWindow) metrics.get(a.id)?.zoneSecs?.forEach((s, i) => { zoneSecs[i] = zoneSecs[i]! + s; });
    // The same in pace zones and power zones (docs/decisions/fartlek-pace-power-zones.md), for Fördelning's Tempo and Effekt.
    ensureBands(db, ctx.userId, 500);
    const bandRows = rowsOf(db, ctx.userId);
    const paceZoneSecs: ZoneSecs = [0, 0, 0, 0, 0];
    let powerZoneSecs: ZoneSecs | null = null;
    for (const a of runsInWindow) {
      const row = bandRows.get(a.id);
      if (!row) continue;
      const zt = toZoneTimes(row);
      zt.pace.forEach((s, i) => { paceZoneSecs[i] = paceZoneSecs[i]! + s; });
      if (zt.power) { const p = powerZoneSecs ??= [0, 0, 0, 0, 0]; zt.power.forEach((s, i) => { p[i] = p[i]! + s; }); }
    }

    const logs = repo.logsFor(db, ctx.userId, acts.map((a) => a.id));
    // Oldest first, like every other series: the headline reads the last one as "latest".
    const oldestFirst = [...acts].reverse();
    const fuel = oldestFirst.flatMap((a) => {
      const l = logs.get(a.id);
      const gPerH = l ? carbsPerHour(l.carbsG, a.durationS) : null;
      if (!l || gPerH == null) return [];
      return [{ id: a.id, date: a.date, name: a.name, minutes: Math.round(a.durationS / 60), carbsG: l.carbsG!, gPerH, gi: giScore(l), nausea: l.nausea, bloating: l.bloating, cramps: l.cramps, feel: l.feel }];
    });
    const durable = oldestFirst.filter((a) => a.isRun && a.hasDetail && a.durationS >= MIN_DURABILITY_S).flatMap((a) => {
      const d = durability(repo.getStream(db, ctx.userId, a.id));
      return d ? [{ id: a.id, date: a.date, name: a.name, km: a.distanceM / 1000, driftPct: d.driftPct, thirds: d.thirds }] : [];
    });

    const csTests = repo.listCsTests(db, ctx.userId);
    const perfD = perfData(ctx);
    const best = bestEffortsView(ctx, perfD);
    const thrPace = thresholdOn(ctx.thresholds, ctx.today)?.paceSecPerKm ?? null;
    const cs = best.cs && {
      ...best.cs,
      zones: csZones({ csMps: best.cs.csMps, dPrimeM: best.cs.dPrimeM, paceSecPerKm: best.cs.paceSecPerKm, r2: best.cs.r2 }),
      comparison: thrPace ? compareWithThreshold(best.cs.paceSecPerKm, thrPace) : null,
    };

    const { trends, checkins } = readinessFor(ctx);
    const wellnessByDay = new Map(repo.listWellness(db, ctx.userId, from).map((w) => [w.date, w]));
    const points = thresholdPoints(ctx);
    const current = thresholdOn(ctx.thresholds, ctx.today);
    const emptyDay = (d: string) => ({ date: d, hrvWeeklyAvg: null, hrvLastNight: null, hrvBaselineLow: null, restingHr: null, bodyBatteryMax: null, sleepScore: null });
    const days = range(from, ctx.today).map((d) => wellnessByDay.get(d) ?? emptyDay(d));
    const wellness = weekly ? thinWellness(days, ctx.today) : days;

    // Km per calendar month over the window, the current month marked as still running.
    const monthKm = new Map<string, number>();
    for (const a of runsInWindow) monthKm.set(monthStart(a.date), (monthKm.get(monthStart(a.date)) ?? 0) + a.distanceM / 1000);
    const monthly: { month: string; km: number; partial: boolean }[] = [];
    for (let m = monthStart(from); m <= ctx.today; m = monthStart(addDays(monthEnd(m), 1))) {
      monthly.push({ month: m, km: Math.round((monthKm.get(m) ?? 0) * 10) / 10, partial: monthEnd(m) >= ctx.today });
    }
    const until = end && end > ctx.today ? end : ctx.today;

    // Heat on easy runs over the last year, whatever the range: a summer has to be in it even in December.
    const temps = weatherTemps(db, ctx.userId);
    const heatFrom = addDays(ctx.today, -(HEAT.days - 1));
    const heatActs = temps.size ? (heatFrom >= from ? acts.filter((a) => a.date >= heatFrom) : repo.listActivities(db, ctx.userId, { from: heatFrom })) : [];
    const heat = heatView(heatActs.flatMap((a) => {
      const w = temps.get(a.id);
      if (!w || !a.isRun || a.thresholdFlag || !a.avgHr || !a.distanceM) return [];
      const score = metrics.get(a.id)?.easyScore ?? runMetrics(ctx, a).easyScore;
      if (score == null || score < EASY_MIN) return [];
      const ratio = trustedRatio(a.gapRatio);
      const pace = a.durationS / (a.distanceM / 1000) / (ratio ?? 1);
      return [{ id: a.id, date: a.date, tempC: w.tempC, dewC: w.dewC, hr: a.avgHr, paceSecPerKm: pace, km: a.distanceM / 1000 }];
    }));

    return c.json({
      today: ctx.today,
      from,
      weekly: weeks.map((w) => ({ weekStart: w.weekStart, actualKm: w.actualKm, plannedKm: w.targetKm, runs: w.runs, minutes: w.actualMin, status: w.status, future: w.weekStart > ctx.today })),
      hrCurve: hrCurveView(ctx),
      load: { series: pmcSeries, race: nextA ?? null, planEnd: end },
      rhythm: { ramp, mean: meanRamp(ramp, ctlNow), ctlNow, weeks: weekRhythms(rhythmSeries, ctx.today, ctx.settings.weekStart) },
      zoneSecs: zoneSecs.map((s) => Math.round(s)) as ZoneSecs,
      paceZoneSecs: paceZoneSecs.map((s) => Math.round(s)) as ZoneSecs,
      powerZoneSecs: powerZoneSecs && (powerZoneSecs.map((s) => Math.round(s)) as ZoneSecs),
      easy: easyRuns,
      threshold: { points, estimates: ctx.thresholds, current, proposal: proposeThreshold(points, current, ctx.today) },
      cs: { tests: csTests, latest: cs ?? null, olderTest: best.olderTest },
      vo2max: vo2maxView(ctx),
      bid: bidView(ctx, perfD),
      best: { pending: best.pending, allTime: best.allTime, distances: best.distances, block: best.block, rolling: best.rolling, gapShare: best.gapShare },
      log: { fuel, fuelAdvice: fuelAdvice(fuel.map((f) => ({ date: f.date, gPerH: f.gPerH, gi: f.gi }))), durability: durable },
      pain: { trends, entries: repo.listPain(db, ctx.userId, addDays(ctx.today, -90)) },
      wellness,
      checkins,
      weights: repo.listWeights(db, ctx.userId).filter((w) => w.date >= from),
      monthly,
      quality: qualityView(ctx),
      heat: heat && { ...heat, from: heatFrom },
      // Blocks and races over the window (and the plan ahead), for the bands and markers on every curve.
      blocks: repo.listBlocks(db, ctx.userId).filter((b) => b.startWeek <= until && blockEnd(b) >= from).sort((x, y) => x.startWeek.localeCompare(y.startWeek)),
      races: repo.listRaces(db, ctx.userId).filter((x) => x.date >= from && x.date <= until).map((x) => ({ id: x.id, name: x.name, date: x.date, priority: x.priority })),
    });
  });

  /** The rate the stomach is trained on, from the last 180 days of logged sessions, for the race fuel calculator. */
  r.get("/fuel/trained", (c) => {
    const ctx = ctxFor(db, uid(c));
    const acts = repo.listActivities(db, ctx.userId, { from: addDays(ctx.today, -180) });
    const logs = repo.logsFor(db, ctx.userId, acts.map((a) => a.id));
    const points = acts.flatMap((a) => {
      const l = logs.get(a.id);
      const gPerH = l ? carbsPerHour(l.carbsG, a.durationS) : null;
      return l && gPerH != null ? [{ date: a.date, gPerH, gi: giScore(l) }] : [];
    });
    return c.json({ trained: trainedFuel(points) });
  });

  /** The app's prediction for 5 km, 10 km, the half and the marathon, for the "From a race" calculator. */
  r.get("/predictions/standard", (c) => {
    const ctx = ctxFor(db, uid(c));
    return c.json({ predictions: standardPredictions(ctx, perfData(ctx)) });
  });

  r.get("/races/predictions", (c) => {
    const ctx = ctxFor(db, uid(c));
    const races = repo.listRunRaces(db, ctx.userId).filter((x) => x.date >= ctx.today);
    return c.json({ today: ctx.today, predictions: racePredictions(ctx, perfData(ctx), races) });
  });

  return r;
}
