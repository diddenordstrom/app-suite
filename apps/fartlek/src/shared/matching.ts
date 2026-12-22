import { slotGap } from "./slot";
import { daysBetween } from "./dates";
import { countsAsEasy, easyScore, type ZoneSecs } from "./zones";
import { crossSportOf, isStrengthType, type Activity, type Workout } from "./types";

/**
 * Auto-match runs to planned workouts within one week, with manual overrides (D10, D11).
 * 1. Manual links win; manually unlinked workouts are left alone.
 * 2. Threshold-like runs (flagged, or named so) take threshold/interval workouts, longest first.
 * 3. Remaining runs take remaining run workouts by smallest distance gap (date only breaks ties); an easy run
 *    (80 % or more in zones 1–2) never takes a threshold or interval workout.
 * 4. Gym activities (and gym sessions logged in Fartlek, shared/gymlink.ts) fill strength workouts, the one a
 *    session was started from first, else the nearest day; other non-run activities fill cross-train workouts, never a gym one:
 *    one of the session's sport when it has one (yoga only ever fills yoga), the nearest day first.
 * 5. Two sessions of the same kind on one day with a time of day (shared/slot.ts): the morning's run goes to the morning's
 *    session, when the sizes are close enough that it could be either.
 * No long-run floor: closest gap wins (D10).
 */
export type MatchedBy = "manual" | "threshold" | "closest" | "cross";
export interface Match { workoutId: number; activityId: string; matchedBy: MatchedBy }

const THRESHOLD_WORDS = /(threshold|tröskel|troskel|tempo|interval|interv)/i;

export function stripDiacritics(s: string): string {
  return s.normalize("NFD").replace(/[̀-ͯ]/g, "");
}

export function looksLikeThreshold(a: Pick<Activity, "name" | "thresholdFlag">): boolean {
  return a.thresholdFlag || THRESHOLD_WORDS.test(stripDiacritics(a.name));
}

/** A run this calm (easy share of its time in the easy zones) is not offered as a threshold session, whatever its name. */
export const CALM_NOT_THRESHOLD = 0.8;

/** Whether to offer "mark as threshold": named like one, not already flagged, and not obviously calm. */
export function suggestThreshold(a: Pick<Activity, "name" | "thresholdFlag">, easy: number | null): boolean {
  return !a.thresholdFlag && looksLikeThreshold(a) && !(easy != null && easy >= CALM_NOT_THRESHOLD);
}

/** Distance (or duration) gap; durations convert at ~6 min/km so both scales compare. */
function gap(w: Workout, a: Activity): number {
  if (w.distanceKm != null) return Math.abs(a.distanceM / 1000 - w.distanceKm);
  if (w.durationMin != null) return Math.abs(a.durationS / 60 - w.durationMin) / 6;
  return 0;
}

/** How much worse in size (km) a pairing may be when the time of day says it is the right one. */
const SLOT_SLACK_KM = 2;
const slotKind = (w: Workout) => (w.type === "threshold" || w.type === "intervals" ? "hard" : w.type === "cross" ? `cross:${w.sport ?? ""}` : w.type);

/**
 * Size decides which session a run fills, so two much alike on one day (a double threshold) can land the wrong way round,
 * or the morning's run on the afternoon's session. Trades activities between such a pair when the start times fit better.
 */
function bySlots(matches: Match[], open: Workout[], byId: Map<string, Activity>): void {
  const of = (w: Workout) => matches.find((m) => m.workoutId === w.id);
  const timed = open.filter((w) => w.slot && w.type !== "strength");
  for (const w of timed) for (const v of timed) {
    if (w.id === v.id || w.date !== v.date || w.slot === v.slot || slotKind(w) !== slotKind(v)) continue;
    const mw = of(w), mv = of(v);
    if (!mw) continue;
    const a = byId.get(mw.activityId)!, b = mv ? byId.get(mv.activityId)! : null;
    if (a.date !== w.date || (b && b.date !== v.date)) continue;
    const now = slotGap(w, a) + (b ? slotGap(v, b) : 0), then = slotGap(v, a) + (b ? slotGap(w, b) : 0);
    const worse = gap(v, a) + (b ? gap(w, b) : 0) - gap(w, a) - (b ? gap(v, b) : 0);
    // Both runs are from v's time of day (a session and its cool-down saved apart): the one that fits v best has it, w is still open.
    if (mv && b && !slotGap(v, a) && !slotGap(v, b) && slotGap(w, a) && gap(v, a) < gap(v, b) && gap(v, a) - gap(w, a) <= SLOT_SLACK_KM) {
      mw.workoutId = v.id;
      matches.splice(matches.indexOf(mv), 1);
      continue;
    }
    if (then >= now || worse > SLOT_SLACK_KM) continue;
    mw.workoutId = v.id;
    if (mv) mv.workoutId = w.id;
  }
}

const planSize = (w: Workout) => w.distanceKm ?? (w.durationMin != null ? w.durationMin / 6 : 0);

/**
 * `zonesOf` gives a run's time in heart-rate zones (the user's own, else the watch's). A run that counts as easy
 * (`countsAsEasy`: most of it in zones 1–2) and isn't named or flagged as threshold never takes a threshold or
 * interval workout by size alone; a threshold session needs tempo effort or more. Without zones nothing is ruled out.
 */
export function matchWeek(workouts: Workout[], activities: Activity[], zonesOf?: (a: Activity) => ZoneSecs | null): Match[] {
  const tooEasy = (a: Activity) => {
    if (looksLikeThreshold(a) || !zonesOf) return false;
    const score = easyScore(zonesOf(a));
    return score != null && countsAsEasy(score);
  };
  const matches: Match[] = [];
  const usedA = new Set<string>();
  const usedW = new Set<number>();
  const byId = new Map(activities.map((a) => [a.id, a]));

  for (const w of workouts) {
    if (w.manualActivityId && byId.has(w.manualActivityId) && !usedA.has(w.manualActivityId)) {
      matches.push({ workoutId: w.id, activityId: w.manualActivityId, matchedBy: "manual" });
      usedA.add(w.manualActivityId);
      usedW.add(w.id);
    }
  }
  const open = workouts.filter((w) => !usedW.has(w.id) && !w.manualUnlinked && !w.manualActivityId && w.status !== "dropped" && w.type !== "rest");
  const runs = activities.filter((a) => a.isRun && !usedA.has(a.id));

  const thrWorkouts = open.filter((w) => w.type === "threshold" || w.type === "intervals").sort((a, b) => planSize(b) - planSize(a));
  for (const w of thrWorkouts) {
    const cands = runs.filter((a) => !usedA.has(a.id) && looksLikeThreshold(a));
    if (!cands.length) break;
    cands.sort((x, y) => gap(w, x) - gap(w, y) || Math.abs(daysBetween(w.date, x.date)) - Math.abs(daysBetween(w.date, y.date)));
    matches.push({ workoutId: w.id, activityId: cands[0].id, matchedBy: "threshold" });
    usedA.add(cands[0].id);
    usedW.add(w.id);
  }

  const runW = open.filter((w) => !usedW.has(w.id) && w.type !== "cross" && w.type !== "strength");
  const pairs: { w: Workout; a: Activity; g: number; d: number }[] = [];
  for (const w of runW) for (const a of runs) if (!usedA.has(a.id) && !((w.type === "threshold" || w.type === "intervals") && tooEasy(a))) pairs.push({ w, a, g: gap(w, a), d: Math.abs(daysBetween(w.date, a.date)) });
  pairs.sort((x, y) => x.g - y.g || x.d - y.d);
  for (const p of pairs) {
    if (usedW.has(p.w.id) || usedA.has(p.a.id)) continue;
    matches.push({ workoutId: p.w.id, activityId: p.a.id, matchedBy: "closest" });
    usedW.add(p.w.id);
    usedA.add(p.a.id);
  }

  const gyms = activities.filter((a) => isStrengthType(a.typeKey) && !usedA.has(a.id));
  const gymW = open.filter((w) => w.type === "strength" && !usedW.has(w.id));
  // A gym session started from a planned one fills that one first.
  for (const g of gyms) {
    const w = gymW.find((x) => x.id === g.forWorkout && !usedW.has(x.id));
    if (!w) continue;
    matches.push({ workoutId: w.id, activityId: g.id, matchedBy: "cross" });
    usedA.add(g.id);
    usedW.add(w.id);
  }
  for (const w of gymW.filter((x) => !usedW.has(x.id))) {
    const cands = gyms.filter((g) => !usedA.has(g.id));
    if (!cands.length) break;
    cands.sort((x, y) => Math.abs(daysBetween(w.date, x.date)) - Math.abs(daysBetween(w.date, y.date)));
    matches.push({ workoutId: w.id, activityId: cands[0].id, matchedBy: "cross" });
    usedA.add(cands[0].id);
    usedW.add(w.id);
  }

  const others = activities.filter((a) => !a.isRun && !isStrengthType(a.typeKey) && !usedA.has(a.id));
  // Sessions with a named sport first, so an unnamed one doesn't take the swim a planned swim wanted.
  const crossW = open.filter((w) => w.type === "cross" && !usedW.has(w.id)).sort((x, y) => Number(!x.sport || x.sport === "other") - Number(!y.sport || y.sport === "other"));
  for (const w of crossW) {
    const fits = (o: Activity) => {
      const s = crossSportOf(o.typeKey);
      return w.sport && w.sport !== "other" ? s === w.sport : s !== "yoga";
    };
    const a = others.filter((o) => !usedA.has(o.id) && fits(o))
      .sort((x, y) => Math.abs(daysBetween(w.date, x.date)) - Math.abs(daysBetween(w.date, y.date)))[0];
    if (!a) continue;
    matches.push({ workoutId: w.id, activityId: a.id, matchedBy: "cross" });
    usedA.add(a.id);
    usedW.add(w.id);
  }
  bySlots(matches, open, byId);
  return matches;
}

