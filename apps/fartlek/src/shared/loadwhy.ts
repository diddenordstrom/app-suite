import { fmtPlanMin, fmtPace100, fmtWatts } from "./format";
import { hrIntensity, type ActivityLoad } from "./load";
import { bikeLoad, swimLoad, type SportRef } from "./sportload";
import type { Activity, Msg, TriSport } from "./types";

/* Where a ride's or a swim's load comes from, in words: messages for the client to translate (docs/decisions/fartlek-triathlon.md). */

/**
 * The numbers behind one activity's load, and a second message when they are shaky. `runHr`: the running threshold heart rate, which
 * heart rate is judged on while the sport has none. Empty for a load that rests on time or how it felt: its method says all there is.
 */
export function loadWhy(a: Pick<Activity, "distanceM" | "durationS" | "avgHr" | "avgPower" | "normPower" | "swimS">, l: ActivityLoad, ref: SportRef | null, runHr: number | null = null): Msg[] {
  const load = l.load, time = fmtPlanMin(a.durationS / 60), hr = ref?.hr ?? runHr;
  // Normalized power is often a few watts over the average the page shows, so it is called by its name when the two differ.
  if (l.method === "pTSS" && ref?.ftp) return [{ key: a.normPower && a.normPower !== a.avgPower ? "tri.load.bikeNp" : "tri.load.bikePower", params: { watts: fmtWatts(a.normPower ?? a.avgPower), ftp: fmtWatts(ref.ftp), time, load } }];
  if (l.method === "sTSS" && ref?.css) {
    const swum = a.swimS || a.durationS;
    const why: Msg = { key: "tri.load.swimPace", params: { metres: Math.round(a.distanceM), time: fmtPlanMin(swum / 60), pace: fmtPace100(swum / (a.distanceM / 100)), css: fmtPace100(ref.css), load } };
    return l.rough ? [why, { key: `tri.load.${l.rough}` }] : [why];
  }
  if (l.method === "hrTSS" && a.avgHr && hr) return [{ key: "tri.load.hr", params: { bpm: a.avgHr, hr, time, load } }];
  return [];
}

const to5 = (v: number) => Math.round(v / 5) * 5;
/** An easy hour in the runner's own numbers, for the sport's settings page: "En timme på 180 W blir 54". Null without a threshold. */
export function loadExample(sport: TriSport, ref: SportRef | null, restingHr: number | null): Msg | null {
  if (sport === "bike" && ref?.ftp) {
    const watts = to5(ref.ftp * 0.735);
    return { key: "tri.load.example.bike", params: { watts: fmtWatts(watts), load: bikeLoad(3600, watts, ref.ftp) } };
  }
  if (sport === "swim" && ref?.css) {
    const pace = to5(ref.css * 1.1);
    return { key: "tri.load.example.swim", params: { pace: fmtPace100(pace), load: swimLoad(3600, (3600 / pace) * 100, ref.css) } };
  }
  if (!ref?.hr) return null;
  const bpm = to5(ref.hr * 0.85);
  return { key: "tri.load.example.hr", params: { bpm, load: Math.round(Math.min(hrIntensity(bpm, ref.hr, restingHr), 1.2) ** 2 * 100) } };
}
