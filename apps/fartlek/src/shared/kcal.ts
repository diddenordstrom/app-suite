import type { BodyWeight } from "./types";

/**
 * Energy a run costs, from body weight and distance. Running's net cost is close to 1 kcal per kg per km
 * whatever the pace (a flat rule of thumb, within about ±10 %), so no heart rate, age or sex is needed.
 * It is an estimate to be shown as "≈", not a number to plan by.
 */
export const RUN_KCAL_PER_KG_KM = 1.0;

export function runKcal(distanceM: number, kg: number): number {
  return Math.round(RUN_KCAL_PER_KG_KM * kg * (distanceM / 1000));
}

/**
 * The weight to use on a date: the newest weigh-in on or before it, else the oldest one after it
 * (a run before the first entry is better served by that than by nothing). Null without any weigh-in.
 * `weights` is sorted oldest first.
 */
export function weightOn(weights: BodyWeight[], date: string): number | null {
  let found: BodyWeight | undefined;
  for (const w of weights) { if (w.date <= date) found = w; else break; }
  return (found ?? weights[0])?.kg ?? null;
}
