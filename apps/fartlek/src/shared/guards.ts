/*
 * The governor's guards that the week engine (nextweek.ts) reads (docs/decisions/fartlek-training-styles.md). A module of its own
 * so nextweek.ts can import it without importing the governor, which pulls in blockplan.ts and raceplan.ts: those read
 * `NEXT` while they load, and a cycle back to nextweek.ts would find it undefined. governor.ts re-exports these.
 */
import { NEXT } from "./nextweek";

/**
 * The long run's limits: no session more than `NEXT.spike` over the longest run of the last 30 days (`spikeKm`, not rounded; the
 * longest long run and the longest run of any kind count), and the ceiling in km and in minutes at easy pace (`ceilingKm`; the
 * longer time of a marathon plan with `marathon`). A style's long run is held to both.
 */
export function longLimits(longestKm: number, anyKm: number, easyPace: number | null, marathon: boolean): { spikeKm: number; ceilingKm: number } {
  const spikeKm = Math.max(longestKm, anyKm) * (1 + NEXT.spike);
  const ceilingKm = Math.min(NEXT.longCeiling.km, easyPace ? ((marathon ? NEXT.longCeiling.marathonMin : NEXT.longCeiling.min) * 60) / easyPace : Infinity);
  return { spikeKm, ceilingKm };
}
