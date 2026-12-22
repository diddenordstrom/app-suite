import { parseClock } from "./criticalspeed";
import type { ISODate } from "./dates";
import { sportThresholdOn } from "./sports";
import { CSS_RANGE, cssFromTest, FTP_RANGE, ftpFromTest } from "./sporttest";
import type { SportKey } from "./sportweek";
import type { CrossDay, Msg, Settings, SportThreshold, ThresholdTest, TriSport } from "./types";

/* What the settings pages per sport work out while the runner types, and the week in one grid (docs/decisions/fartlek-triathlon.md). */

/** The threshold dialog's fields as typed. `test`: from a test, else the number itself. */
export interface ThresholdFields { test: boolean; watts: string; t400: string; t200: string; ftp: string; css: string; hr: string }
/** What the fields come to. All of it null = nothing typed; `error` says what to look at, as a message to translate. */
export interface ThresholdDraft { ftp: number | null; css: number | null; hr: number | null; test: ThresholdTest | null; error?: Msg }

const numIn = (s: string) => Number(s.trim().replace(",", "."));
/** `7:12`, and `7.12` or `7,12` as a phone's number keys make it. */
const clockIn = (s: string) => parseClock(s.trim().replace(/[.,]/, ":"));
const within = (v: number | null, [lo, hi]: readonly [number, number]): v is number => v != null && Number.isFinite(v) && v >= lo && v <= hi;
export const SPORT_HR_RANGE = [60, 230] as const;
/** What the server takes for the two swims, s. */
const T400_RANGE = [180, 1500] as const, T200_RANGE = [80, 800] as const;

/**
 * The fields read into a threshold from `date`. A number left empty, or typed as it is, keeps the one in force (`old`): whoever only
 * changes the heart rate doesn't lose the FTP, since a threshold is stored whole. Its test comes along only on its own day, as the page
 * calls the threshold's day the test's.
 */
export function readThreshold(sport: TriSport, f: ThresholdFields, old: SportThreshold | null, date: ISODate): ThresholdDraft {
  const none: ThresholdDraft = { ftp: null, css: null, hr: null, test: null };
  const bad = (key: string): ThresholdDraft => ({ ...none, error: { key } });
  const hr = f.hr.trim() === "" ? null : numIn(f.hr);
  if (hr != null && !(within(hr, SPORT_HR_RANGE) && Number.isInteger(hr))) return bad("tri.settings.badHr");
  const kept: ThresholdDraft = { ftp: old?.ftp ?? null, css: old?.css ?? null, hr, test: old?.effectiveDate === date ? old.test : null };
  if (sport === "bike") {
    const typed = f.test ? f.watts : f.ftp;
    if (!typed.trim()) return kept;
    const w = numIn(typed);
    if (!f.test && old?.ftp === Math.round(w)) return kept;
    if (!f.test) return within(Math.round(w), FTP_RANGE) ? { ...none, ftp: Math.round(w), hr } : bad("tri.settings.badFtp");
    const r = ftpFromTest(w);
    return r.error ? { ...none, error: r.error } : { ...none, ftp: r.ftp, hr, test: { kind: "ftp20", watts: w } };
  }
  if (!f.test) {
    if (!f.css.trim()) return kept;
    const css = clockIn(f.css);
    if (css != null && old?.css != null && Math.round(old.css) === css) return kept; // 1:53.5 is shown as 1:54
    return within(css, CSS_RANGE) ? { ...none, css, hr } : bad("tri.settings.badCss");
  }
  if (!f.t400.trim() && !f.t200.trim()) return kept;
  const t400 = clockIn(f.t400), t200 = clockIn(f.t200);
  if (t400 == null || t200 == null) return bad("tri.threshold.badTimes");
  const r = cssFromTest(t400, t200);
  if (r.error) return { ...none, error: r.error };
  // Swapped or uneven times say so first; then what no one swims.
  return within(t400, T400_RANGE) && within(t200, T200_RANGE) ? { ...none, css: r.css, hr, test: { kind: "css", t400, t200 } } : bad("tri.threshold.badTimes");
}

/**
 * What a threshold from `date` does to the ones there are: `old` is the one its sessions are judged on now, `first` that none is older
 * (then it covers everything before it too), `next` the day a later one takes over. One from the same day is replaced.
 */
export function thresholdEffect(list: SportThreshold[], date: ISODate): { old: SportThreshold | null; first: boolean; next: ISODate | null } {
  const others = list.filter((x) => x.effectiveDate !== date).map((x) => x.effectiveDate).sort();
  return { old: sportThresholdOn(list, date), first: !others.some((d) => d < date), next: others.find((d) => d > date) ?? null };
}

/**
 * Four own bounds as typed, in the order they go: rising watts or beats, or paces that get faster (`pace`). All empty, or the same as the
 * automatic ones, is null: automatic, so they keep following the threshold. Undefined = they can't be used.
 */
export function readBounds(fields: string[], auto: readonly number[] | null, kind: "watts" | "hr" | "pace"): [number, number, number, number] | null | undefined {
  if (fields.every((f) => !f.trim())) return null;
  const v = fields.map((f) => (!f.trim() ? null : kind === "pace" ? clockIn(f) : Math.round(numIn(f))));
  const range = kind === "watts" ? [30, 1500] as const : kind === "hr" ? [40, 240] as const : [40, 400] as const;
  if (!v.every((x, i) => within(x, range) && (i === 0 || (kind === "pace" ? x < v[i - 1]! : x > v[i - 1]!)))) return undefined;
  return auto && v.every((x, i) => x === auto[i]) ? null : v as [number, number, number, number];
}

type Week = Pick<Settings, "runDays" | "longRunDay" | "gymDays" | "crossDays" | "gymMin">;
/** Bike and swim days are the sport's own, kept apart from the plain other-sport days ("Annat"), which run and gym days can't share. */
export const plainCross = (days: CrossDay[]) => days.filter((c) => !c.sport);
/** A sport's days replaced, everything else as it was: another sport's day, and one of a sport that is off, is never lost. */
export const withSportDays = (all: CrossDay[], sport: TriSport, days: { day: number; min: number }[]): CrossDay[] =>
  [...all.filter((c) => c.sport !== sport), ...days.map(({ day, min }) => ({ day, min, sport }))].sort((a, b) => a.day - b.day);

/** Indexed by weekday, 0 = Sunday. */
export interface WeekGrid {
  run: ("run" | "long" | null)[];
  rows: { sport: Exclude<SportKey, "run">; min: (number | null)[] }[];
  /** Minutes beyond running, and how many sports each day holds. */
  otherMin: number;
  perDay: number[];
}
/** The whole week as rows of sports over days: bike and swim when they are on, gym and other when they have a day. */
export function weekGrid(w: Week, sports: TriSport[]): WeekGrid {
  const days = [0, 1, 2, 3, 4, 5, 6];
  const plain = plainCross(w.crossDays), gym = (d: number) => d !== w.longRunDay && w.gymDays.includes(d);
  const minOf = (list: CrossDay[]) => days.map((d) => list.find((c) => c.day === d)?.min ?? null);
  const run = days.map((d) => (d === w.longRunDay ? "long" as const : w.runDays.includes(d) && !gym(d) && !plain.some((c) => c.day === d) ? "run" as const : null));
  const rows: WeekGrid["rows"] = [
    ...sports.map((sport) => ({ sport, min: minOf(w.crossDays.filter((c) => c.sport === sport)) })),
    { sport: "gym" as const, min: days.map((d) => (gym(d) ? w.gymMin : null)) },
    { sport: "other" as const, min: minOf(plain) },
  ].filter((r) => (r.sport !== "gym" && r.sport !== "other") || r.min.some((m) => m != null));
  return {
    run, rows,
    otherMin: rows.reduce((a, r) => a + r.min.reduce<number>((x, m) => x + (m || 0), 0), 0),
    perDay: days.map((d) => (run[d] ? 1 : 0) + rows.filter((r) => r.min[d] != null).length),
  };
}
