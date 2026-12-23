import * as repo from "./repo";
import { runMetrics, sportRefsOn, swimrunLoadOf, weekSummaries, type Ctx } from "./analysis";
import { listPowerEfforts } from "./efforts";
import { addDays } from "../shared/dates";
import { loadWhy } from "../shared/loadwhy";
import { isOpenWater } from "../shared/sportload";
import { bikePowerZonesIn, bikeZoneSecs, sportHrZonesIn, swimBands, swimPaceZonesIn, swimZoneSecs } from "../shared/sportzones";
import { disciplineOf } from "../shared/sports";
import { lengthRows, rideRpm, swimSets, swolfOf, type BrickLink, type RideBest, type SportDetail, type SwimrunPage, type ZoneCard } from "../shared/sportpage";
import { thresholdOn } from "../shared/threshold";
import { isSwimrunType, isTriSport, type Activity, type Lap, type Stream, type TriSport } from "../shared/types";

/** The bike or the pool when the activity is of it and it is turned on; null for a run, other sports and a sport that is off. */
export function sportOn(ctx: Ctx, a: Pick<Activity, "isRun" | "typeKey">): TriSport | null {
  const d = a.isRun ? null : disciplineOf(a.typeKey);
  return isTriSport(d) && ctx.settings.sports.includes(d) ? d : null;
}

/** A swimrun while swimrun is picked: it has a page of its own. */
export const swimrunPicked = (ctx: Ctx, a: Pick<Activity, "typeKey">): boolean => isSwimrunType(a.typeKey) && ctx.settings.sports.includes("swimrun");

/** A swimrun's page: each stretch's load, and what the whole rests on when its stretches couldn't be read. */
export function swimrunDetail(ctx: Ctx, a: Activity): SwimrunPage {
  return { load: a.segments ? swimrunLoadOf(ctx, a) : null };
}

/** How far back a best effort is called recent. */
const RECENT_DAYS = 90;
/** With fewer rides than this, everything would be a best. */
const MIN_RIDES = 3;
const PAGE_EFFORTS = [60, 300, 600, 1200, 3600, 7200];

function rideBests(ctx: Ctx, a: Activity): RideBest[] {
  const all = listPowerEfforts(ctx.db, ctx.userId, "bike"), from = addDays(ctx.today, -(RECENT_DAYS - 1));
  const enough = new Set(all.map((e) => e.activityId)).size >= MIN_RIDES;
  return all.filter((e) => e.activityId === a.id && PAGE_EFFORTS.includes(e.durationS)).sort((x, y) => x.durationS - y.durationS).map((e) => {
    const top = (since: string) => !all.some((x) => x.durationS === e.durationS && x.date >= since && x.watts > e.watts);
    return { durationS: e.durationS, watts: Math.round(e.watts), startS: e.startS, best: !enough ? null : top("") ? "all" : a.date >= from && top(from) ? "recent" : null };
  });
}

/** What a ride's or a swim's page shows beyond the fields every activity has, against the thresholds and zones of the day it was done. */
export function sportDetail(ctx: Ctx, a: Activity, sport: TriSport, stream: Stream | null, laps: Lap[]): SportDetail {
  const threshold = sportRefsOn(ctx, a.date)[sport], own = ctx.settings.sportZones, m = runMetrics(ctx, a);
  const hrZones = sportHrZonesIn(sport === "bike" ? own.bikeHr : null, threshold?.hr);
  const hr: ZoneCard | null = m.zoneSecs?.some((s) => s > 0)
    ? { secs: m.zoneSecs, bounds: stream ? hrZones?.bounds ?? ctx.settings.zones : null, from: !stream ? "watch" : hrZones ? "own" : ctx.settings.zones ? "run" : "watch" }
    : null;
  const base = { sport, threshold, why: loadWhy(a, m.load, threshold, thresholdOn(ctx.thresholds, a.date)?.hr ?? null), hr };
  if (sport === "bike") {
    const z = bikePowerZonesIn(own.bikePower, threshold?.ftp), max = Math.max(0, ...(stream?.power ?? []).map((w) => w ?? 0), ...laps.map((l) => l.maxPower ?? 0));
    return { ...base, ride: { power: z && stream?.power ? { bounds: z.bounds, secs: bikeZoneSecs(stream, z.bounds) } : null, rpm: rideRpm(stream), maxPower: a.avgPower && max ? max : null, efforts: rideBests(ctx, a) } };
  }
  const swim = repo.getSwimDetail(ctx.db, ctx.userId, a.id), open = isOpenWater(a.typeKey), z = swimPaceZonesIn(own.swimPace, threshold?.css);
  const secs = z && swim && !open ? swimZoneSecs(swim, z.bounds) : null, counted = swolfOf(swim);
  return {
    ...base,
    swim: {
      open, poolM: open ? null : swim?.poolM ?? a.poolM ?? null, unit: swim?.unit ?? null, sets: swimSets(laps, swim, stream), lengths: open ? [] : lengthRows(swim),
      swolf: counted?.swolf ?? null, strokes: counted?.strokes ?? null, pace: z && secs ? { bounds: z.bounds, secs } : null, bands: z && !open ? swimBands(z.bounds) : null,
    },
  };
}

const startS = (a: Activity) => Date.parse(`${a.startTimeLocal.replace(" ", "T")}Z`) / 1000;

/** The other half of the brick an activity is part of, from either side; null for everything else. */
export function brickLink(ctx: Ctx, a: Activity): BrickLink | null {
  if (!ctx.settings.sports.length) return null;
  const day = weekSummaries(ctx, a.date, a.date).flatMap((w) => w.sessions), mine = day.find((s) => s.activity?.id === a.id);
  if (!mine) return null;
  const second = mine.workout.brickOf != null;
  const other = day.find((s) => (second ? s.workout.id === mine.workout.brickOf : s.workout.brickOf === mine.workout.id));
  if (!other) return null;
  const b = other.activity, [first, then] = second ? [b, a] : [a, b];
  const gap = first && then ? Math.round((startS(then) - startS(first) - first.durationS) / 60) : null;
  return { second, workout: other.workout, activity: b && { id: b.id, name: b.name }, gapMin: gap != null && gap >= 0 && gap <= 120 ? gap : null };
}
