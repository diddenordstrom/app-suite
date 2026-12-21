/**
 * "From a race" (docs/decisions/fartlek-calculators.md): one race time to the other distances (Riegel) and to
 * training paces (the pace the runner could hold for an hour, by the same formula, then the app's pace zones).
 */
import { RIEGEL_EXPONENT, riegel } from "./bestefforts";
import { paceZonesFromThreshold } from "./pacezones";
import type { PaceZoneBounds } from "./types";

export type RaceDistId = "5" | "10" | "half" | "full";

/** The slider of one distance: its range (just under the world record to slow), the slider step and the − / + step, in seconds. */
export interface RaceRange { id: RaceDistId; km: number; min: number; max: number; step: number; fine: number; def: number }

export const RACE_DISTANCES: readonly RaceRange[] = [
  { id: "5", km: 5, min: 12 * 60, max: 45 * 60, step: 15, fine: 1, def: 22 * 60 },
  { id: "10", km: 10, min: 25 * 60, max: 100 * 60, step: 15, fine: 1, def: 45 * 60 },
  { id: "half", km: 21.0975, min: 55 * 60, max: 210 * 60, step: 60, fine: 5, def: 100 * 60 },
  { id: "full", km: 42.195, min: 120 * 60, max: 390 * 60, step: 60, fine: 5, def: 210 * 60 },
];

/** The standard distance a race of `km` is, else null. */
export const raceDistOf = (km: number): RaceDistId | null => RACE_DISTANCES.find((d) => Math.abs(d.km - km) < 0.05)?.id ?? null;

/** The time over `toKm` from a race of `fromS` over `fromKm`: T2 = T1 × (D2 / D1)^1.06. */
export const timeAt = (fromS: number, fromKm: number, toKm: number): number => riegel(fromS, fromKm * 1000, toKm * 1000);

/** The distance in km a runner could cover in an hour, by Riegel from a race: d60 = D × (3600 / T)^(1 / 1.06). */
export const hourKm = (fromS: number, fromKm: number): number => fromKm * (3600 / fromS) ** (1 / RIEGEL_EXPONENT);

export interface FromRace { hourKm: number; /** Threshold pace, s/km. */ thresholdPace: number; zones: PaceZoneBounds }

/** Threshold pace (the pace for that hour) and the five pace zones from it. */
export function fromRace(fromS: number, fromKm: number): FromRace {
  const d60 = hourKm(fromS, fromKm);
  const thresholdPace = 3600 / d60;
  return { hourKm: d60, thresholdPace, zones: paceZonesFromThreshold(thresholdPace) };
}

/** A typed time as seconds: `44:37`, `1:39:20`, or plain minutes (`45`); null when it is not a time. */
export function parseRaceTime(text: string): number | null {
  const parts = text.trim().replace(/\./g, ":").split(":");
  if (!parts.length || parts.length > 3 || parts.some((p) => !/^\d{1,3}$/.test(p))) return null;
  const n = parts.map(Number);
  if (n.length === 1) return n[0] * 60;
  if (n.slice(1).some((v) => v > 59)) return null;
  return n.length === 2 ? n[0] * 60 + n[1] : n[0] * 3600 + n[1] * 60 + n[2];
}
