import { powerLoad } from "./power";
import { EFFORT_IF } from "./sports";
import type { Effort, SportThreshold } from "./types";

/*
 * The load of a ride and a swim against that sport's own threshold (docs/decisions/fartlek-triathlon.md), on the scale of running's:
 * 100 for an hour at threshold. A ride's intensity is squared like a run's. A swim's is cubed, since drag grows with about the square
 * of the speed and the power it takes with about the cube.
 */

/** What a planned or done session of a sport is judged on: its threshold row, or as much of it as is known. */
export type SportRef = Pick<SportThreshold, "ftp" | "css" | "hr">;

/** The ceiling of a load an hour, as a share of threshold's: 1.2² like the other loads. For a swim it stops a pool set to twice its length from counting eight times. */
export const MAX_HOURLY = 1.44;

/** Share of planned pool time that is spent swimming; only for a swim planned in minutes. */
export const SWIM_POOL_SHARE = 0.85;

/** Pace of a planned swim without a CSS (s per 100 m), and speed of a ride planned in km only (km/h). Rough on purpose, and shown as estimated. */
export const SWIM_PACE_DEFAULT = 150;
export const BIKE_KMH_DEFAULT = 27;

/** `watts`: normalized power, else the average. */
export const bikeLoad = (durationS: number, watts: number, ftp: number): number => powerLoad(durationS, watts, ftp);

/** Swim speed as a share of CSS speed, over the time actually swum. */
export const swimIntensity = (swumS: number, metres: number, css: number): number => css / (swumS / (metres / 100));
/** An hour's share of 100 at an intensity. */
export const swimHourly = (intensity: number): number => Math.min(intensity ** 3, MAX_HOURLY);
/** `swumS`: seconds in the water, without the rests at the wall. */
export const swimLoad = (swumS: number, metres: number, css: number): number => Math.round((swumS / 3600) * swimHourly(swimIntensity(swumS, metres, css)) * 100);

/** Open water: the watch loses its position at every stroke, and a distance 10 % off is a load 30 % off. */
export const isOpenWater = (typeKey: string): boolean => /open_water/.test(typeKey);

/** Load of a planned ride by its effort; FTP cancels out, so only the time matters. */
export const plannedBikeLoad = (hours: number, effort: Effort): number => Math.round(hours * EFFORT_IF.bike[effort] ** 2 * 100);
/** Load of a planned swim: its metres at the effort's pace, else its minutes less the rests at the wall. */
export function plannedSwimLoad(w: { distanceKm: number | null; durationMin: number | null }, effort: Effort, css: number): number {
  const intensity = EFFORT_IF.swim[effort];
  const hours = w.distanceKm ? (w.distanceKm * 10 * css) / intensity / 3600 : ((w.durationMin ?? 0) / 60) * SWIM_POOL_SHARE;
  return Math.round(hours * swimHourly(intensity) * 100);
}
