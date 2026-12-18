import { addDays, weekday, type ISODate } from "./dates";
import type { WeekRole } from "./blockplan";
import { floorHalf, r2 } from "./num";
import type { PauseReason } from "./pause";

/*
 * Known absence (docs/decisions/fartlek-life-calendar.md): periods of days marked in advance, turned into what each plan week
 * can hold. The engine reads capacity, never the reason: `label` is only shown. Pure: the server reads the periods, the
 * block engine, the skeleton and the long-run track read the weeks.
 */

export const AWAY_KINDS = ["off", "easy", "key", "nolong"] as const;
/**
 * off: no running (nor gym or other sport); easy: easy runs only, at most `runs` a week; key: the key sessions only (the long run
 * and one quality session, no easy runs); nolong: no long run on the days.
 */
export type AwayKind = (typeof AWAY_KINDS)[number];

export interface AwayPeriod {
  id?: number;
  from: ISODate;
  to: ISODate;
  kind: AwayKind;
  /** `easy` only: at most this many runs a week on the period's days; null = every run day. */
  runs?: number | null;
  label?: string | null;
  /** A pause (shared/pause.ts): why the runner stopped; null or absent = a period marked ahead in the life calendar. */
  reason?: PauseReason | null;
}

export const AWAY = {
  /** Under this share of the week's capacity the week is heavy: it becomes the lighter week. */
  heavyShare: 0.8,
  /** A quality session needs this many run days left that are not `easy`. */
  qualityDays: 2,
  /** A week with this many `key` days or more is a key-sessions week: the long run and one quality session, nothing else. */
  keyWeekDays: 4,
  /** A key-sessions week's km as a share of what the week would have been (the long run and the quality session, about 0.6). */
  keyShare: 0.6,
  /** Key-sessions weeks in a row before the road warns: in the race-specific phase `keyWarnSpecific`. */
  keyWarnWeeks: 2, keyWarnSpecific: 1,
} as const;

/** What a plan week can hold. */
export interface AwayWeek {
  weekStart: ISODate;
  /** The run days left (weekdays, 0 = Sunday), `easy` days included. */
  runDays: number[];
  /** Run days that hold easy runs only. */
  easyDays: number[];
  /** Dates with no running, gym or other sport. */
  offDays: ISODate[];
  /** The day the long run goes on; null = the week has no long run. */
  longRunDay: number | null;
  /** A quality session fits (`AWAY.qualityDays` run days left that are not easy). */
  quality: boolean;
  /** (run days left + 1 if the long run fits) / (normal run days + 1): the long run counts double. */
  share: number;
  /** Under `AWAY.heavyShare`, or no long run: the week is the lighter week. */
  heavy: boolean;
  /** More than `absorbDays` off days in a row end the day before: the week is capped as after a break. */
  back: boolean;
  /**
   * The key sessions only (a `key` period over `AWAY.keyWeekDays` days or more): the long run and one quality session at least a
   * day apart from it, no easy runs. Not a lighter week: the body works as hard on fewer days.
   */
  keyOnly: boolean;
}


/** The periods' kind of a day (the strictest when periods overlap: off, then easy, then nolong), with the period. */
function kindOn(periods: AwayPeriod[], d: ISODate): AwayPeriod | null {
  const on = periods.filter((p) => p.from <= d && d <= p.to);
  return on.find((p) => p.kind === "off") ?? on.find((p) => p.kind === "easy") ?? on.find((p) => p.kind === "key") ?? on.find((p) => p.kind === "nolong") ?? null;
}

/** Off days in a row ending the day before `d` (at most `max`). */
export function offStreakBefore(periods: AwayPeriod[], d: ISODate, max = 60): number {
  let n = 0;
  while (n < max && kindOn(periods, addDays(d, -n - 1))?.kind === "off") n++;
  return n;
}

/**
 * The week from `weekStart` as the periods leave it; null when no period touches it (and none ends just before it after a
 * long stop). `absorbDays`: off days in a row that cost nothing (RACE_PLAN.back.absorbDays).
 */
export function awayWeek(periods: AwayPeriod[], weekStart: ISODate, runDays: number[], longRunDay: number, absorbDays = 7): AwayWeek | null {
  const days = Array.from({ length: 7 }, (_, k) => addDays(weekStart, k));
  const back = offStreakBefore(periods, weekStart) > absorbDays;
  const on = days.map((d) => ({ d, wd: weekday(d), p: kindOn(periods, d) }));
  if (!on.some((x) => x.p) && !back) return null;
  const normal = runDays.length ? runDays : [longRunDay];
  const offDays = on.filter((x) => x.p?.kind === "off").map((x) => x.d);
  const runOn = on.filter((x) => normal.includes(x.wd) && x.p?.kind !== "off");
  // An easy period's runs a week, its share of them for the days of it in the week (the earliest kept).
  const dropped = new Set<ISODate>();
  for (const p of new Set(runOn.filter((x) => x.p?.kind === "easy" && x.p.runs != null).map((x) => x.p!))) {
    const inWeek = on.filter((x) => x.p === p).length;
    const allowed = Math.round((p.runs ?? 0) * inWeek / 7);
    runOn.filter((x) => x.p === p).slice(allowed).forEach((x) => dropped.add(x.d));
  }
  let left = runOn.filter((x) => !dropped.has(x.d));
  const easyDays = left.filter((x) => x.p?.kind === "easy").map((x) => x.wd);
  const longOk = left.filter((x) => !x.p || x.p.kind !== "easy" && x.p.kind !== "nolong");
  // The long run on its day, else the nearest allowed run day (later first: it is usually the weekend).
  const at = (wd: number) => days.findIndex((d) => weekday(d) === wd);
  const home = at(longRunDay);
  const longDay = longOk.find((x) => x.wd === longRunDay)
    ?? [...longOk].sort((a, b) => Math.abs(at(a.wd) - home) - Math.abs(at(b.wd) - home) || at(b.wd) - at(a.wd))[0] ?? null;
  // Key sessions only: over most of the week, the long run and one quality session as far from it as the week allows (never the day
  // before or after it, counted round the week's edge); on a few key days, those days hold no easy run (the long run stays).
  const keyDays = on.filter((x) => x.p?.kind === "key").length;
  const keyOnly = keyDays >= AWAY.keyWeekDays;
  if (keyOnly) {
    const gap = (x: { wd: number }) => (longDay ? Math.min(Math.abs(at(x.wd) - at(longDay.wd)), 7 - Math.abs(at(x.wd) - at(longDay.wd))) : 7);
    const q = left.filter((x) => x !== longDay && x.p?.kind !== "easy" && gap(x) >= 2).sort((a, b) => gap(b) - gap(a) || at(a.wd) - at(b.wd))[0] ?? null;
    left = left.filter((x) => x === longDay || x === q);
    return {
      weekStart, runDays: left.map((x) => x.wd), easyDays: [], offDays, longRunDay: longDay?.wd ?? null,
      quality: !!q, share: 1, heavy: false, back, keyOnly: true,
    };
  }
  left = left.filter((x) => x.p?.kind !== "key" || x === longDay);
  const share = r2((left.length + (longDay ? 1 : 0)) / (normal.length + 1));
  return {
    weekStart, runDays: left.map((x) => x.wd), easyDays, offDays, longRunDay: longDay?.wd ?? null,
    quality: left.length - easyDays.length >= AWAY.qualityDays, share,
    heavy: share < AWAY.heavyShare || !longDay, back, keyOnly: false,
  };
}

/**
 * Roles around heavy weeks: a heavy build week becomes the lighter week, and takes the place of the rhythm's lighter week on
 * either side of it, which becomes a build week: right after a heavy lighter week (the holiday was the easing), or right before
 * a heavy build week that became the lighter week (else a long weekend every month made two lighter weeks in a row,
 * docs/decisions/fartlek-edge-life.md). Taper, race and recovery weeks keep their role. `heavyBefore`: the week before the first
 * was a heavy week that was (or became) lighter; `heavyAfter`: the week after the last is a heavy week. The same rule as `LongTrack.lighter`.
 */
export function awayRoles(roles: WeekRole[], heavy: boolean[], heavyBefore = false, heavyAfter = false): WeekRole[] {
  const turned = roles.map((r, i) => (heavy[i] && r === "build" ? "lighter" : r));
  return turned.map((r, i) => {
    const prevHeavy = i > 0 ? !!heavy[i - 1] && turned[i - 1] === "lighter" : heavyBefore;
    const nextHeavy = i < roles.length - 1 ? !!heavy[i + 1] && roles[i + 1] === "build" : heavyAfter;
    return roles[i] === "lighter" && !heavy[i] && (prevHeavy || nextHeavy) ? "build" : r;
  });
}

/**
 * A week's km held to what it can hold. A heavy week that is the lighter week is a share of `levelKm` (the last week with nothing
 * away, so two weeks away don't cut twice): its `share`, never more than a lighter week's `lighterShare`. Any other week is held
 * to `share` of its own km.
 */
export function awayKm(km: number, role: WeekRole, levelKm: number, a: AwayWeek | null | undefined, lighterShare: number): number {
  if (!a) return km;
  if (a.keyOnly) return floorHalf(km * AWAY.keyShare);
  if (a.heavy && role === "lighter") return floorHalf(levelKm * Math.min(a.share, lighterShare));
  return Math.min(km, floorHalf(km * a.share));
}

/** Whether a period is well formed. */
export const validAway = (p: Partial<AwayPeriod>): p is AwayPeriod =>
  typeof p.from === "string" && typeof p.to === "string" && /^\d{4}-\d{2}-\d{2}$/.test(p.from) && /^\d{4}-\d{2}-\d{2}$/.test(p.to)
  && p.from <= p.to && AWAY_KINDS.includes(p.kind as AwayKind)
  && (p.runs == null || (Number.isInteger(p.runs) && p.runs >= 0 && p.runs <= 7));
