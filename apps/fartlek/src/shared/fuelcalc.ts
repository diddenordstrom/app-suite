/*
 * The race fuel calculator (docs/decisions/fartlek-calculators.md): how many grams of carbohydrate a race takes at a
 * rate, what the gel before the start and the course's stations cover, and when to take the rest. Pure and
 * client-side, like the pace calculator.
 */

export type Carry =
  | { kind: "gel"; gelG: number }
  | { kind: "flask"; count: number; flaskG: number; everyMin: number }
  | { kind: "mix"; everyMin: number };

export interface FuelInput {
  km: number;
  totalS: number;
  /** Carbohydrate per hour over the race (g/h). */
  gPerH: number;
  /** A gel or drink before the start, counted in the total. */
  pre: { g: number; minBefore: number } | null;
  /**
   * Stations on the course, each giving about `g`: the first at `firstKm` and then every `everyKm`, or at exactly
   * the listed `kms` (values at or before the start or at or after the finish are ignored).
   */
  course: { firstKm: number; everyKm: number; g: number } | { kms: number[]; g: number } | null;
  /** Take a gel within 10 minutes of a station just before it (default true); false keeps gels evenly spread. */
  snapToStations?: boolean;
  carry: Carry;
}

export interface FuelItem {
  /** Seconds from the start; negative before it. */
  atS: number;
  /** Km at that time on an even pace; null before the start. */
  km: number | null;
  kind: "pre" | "gel" | "flask" | "mix" | "station";
  /** The gel's or flask's number, from 1. */
  n: number;
  g: number;
  /** A gel moved to just before a station, for water to take it with. */
  beforeStation?: boolean;
}

export interface FuelPlan {
  totalG: number;
  preG: number;
  courseG: number;
  /** What is left to carry, and what is carried (whole gels round up; flasks hold at most their size). */
  needG: number;
  carriedG: number;
  /** Grams the flasks are short of the need; 0 otherwise. */
  shortG: number;
  /** Whole gels carried, for the gel kind. */
  gels: number;
  items: FuelItem[];
}

/** No intake in the last minutes: it would not reach the muscles before the finish. */
export const LAST_INTAKE_BEFORE_FINISH_S = 15 * 60;
/** The earliest first intake when there is no gel before the start. */
export const FIRST_INTAKE_S = 15 * 60;
/** A gel this close (either way) to a station moves to just before it, unless that is in the last 15 minutes. */
export const STATION_SNAP_S = 10 * 60;
/** How long before a station a moved gel is taken. */
export const BEFORE_STATION_S = 60;

/** The course's station distances, before the finish. */
export function stationKms(km: number, course: FuelInput["course"]): number[] {
  if (!course) return [];
  if ("kms" in course) return [...new Set(course.kms.filter((d) => Number.isFinite(d) && d > 0 && d < km))].sort((a, b) => a - b);
  if (!(course.everyKm > 0)) return [];
  const out: number[] = [];
  for (let d = course.firstKm > 0 ? course.firstKm : course.everyKm; d < km - 0.5; d += course.everyKm) out.push(d);
  return out;
}

/**
 * The plan. The gel before the start covers the first minutes of the race (its grams ÷ the rate), so the first
 * intake comes after that; the last comes at least 15 minutes before the finish. Gels spread evenly over that
 * window and then move to just before a station within 10 minutes, so there is water to take them with.
 */
export function fuelPlan(input: FuelInput): FuelPlan {
  const { km, totalS: T, gPerH, carry } = input;
  const pace = km > 0 ? T / km : 0;
  const kmAt = (s: number) => (pace > 0 ? s / pace : 0);
  const totalG = Math.round((gPerH * T) / 3600);
  const preG = input.pre ? Math.max(0, input.pre.g) : 0;
  const stations = stationKms(km, input.course);
  const courseG = stations.length * (input.course?.g ?? 0);
  const needG = Math.max(0, totalG - preG - courseG);
  const covered = gPerH > 0 ? (preG / gPerH) * 3600 : 0;
  const first = Math.min(Math.max(covered, input.pre ? 0 : FIRST_INTAKE_S, carry.kind === "gel" ? FIRST_INTAKE_S : 0), T / 2);
  const last = Math.max(first, T - LAST_INTAKE_BEFORE_FINISH_S);

  const items: FuelItem[] = [];
  let carriedG: number, shortG = 0, gels = 0;
  if (carry.kind === "gel") {
    const g = Math.max(1, carry.gelG);
    gels = Math.ceil(needG / g);
    carriedG = gels * g;
    const times = gels === 1 ? [(first + last) / 2] : Array.from({ length: gels }, (_, i) => first + ((last - first) * i) / (gels - 1));
    const stationS = (input.snapToStations === false ? [] : stations).map((d) => d * pace);
    const used = new Set<number>();
    times.forEach((t, i) => {
      const near = stationS.map((s, j) => ({ s, j })).filter(({ s, j }) => !used.has(j) && Math.abs(s - t) <= STATION_SNAP_S && s - BEFORE_STATION_S <= last).sort((a, b) => Math.abs(a.s - t) - Math.abs(b.s - t))[0];
      if (near) used.add(near.j);
      const at = near ? Math.max(0, near.s - BEFORE_STATION_S) : t;
      items.push({ atS: at, km: kmAt(at), kind: "gel", n: i + 1, g, ...(near ? { beforeStation: true } : {}) });
    });
  } else {
    const every = Math.max(5, carry.everyMin) * 60;
    const times: number[] = [];
    for (let t = Math.max(first, every); t <= last + 1; t += every) times.push(t);
    if (!times.length) times.push(first);
    if (carry.kind === "flask") {
      const cap = Math.max(0, carry.count) * Math.max(0, carry.flaskG);
      carriedG = Math.min(needG, cap);
      shortG = needG - carriedG;
      const per = carriedG / times.length;
      times.forEach((t, i) => items.push({ atS: t, km: kmAt(t), kind: "flask", n: Math.min(carry.count, Math.floor((per * i) / Math.max(1, carry.flaskG) + 1e-9) + 1), g: per }));
    } else {
      carriedG = needG;
      const per = needG / times.length;
      times.forEach((t, i) => items.push({ atS: t, km: kmAt(t), kind: "mix", n: i + 1, g: per }));
    }
  }
  stations.forEach((d, i) => items.push({ atS: d * pace, km: d, kind: "station", n: i + 1, g: input.course!.g }));
  items.sort((a, b) => a.atS - b.atS || (a.kind === "station" ? 1 : -1));
  if (input.pre) items.unshift({ atS: -input.pre.minBefore * 60, km: null, kind: "pre", n: 1, g: preG });
  return { totalG, preG, courseG, needG, carriedG, shortG, gels, items };
}
