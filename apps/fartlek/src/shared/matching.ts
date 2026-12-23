import { slotGap } from "./slot";
import { daysBetween } from "./dates";
import { countsAsEasy, easyScore, type ZoneSecs } from "./zones";
import { disciplineOf, effortOf, isKeySession, workoutDiscipline, isSwimrun } from "./sports";
import { crossSportOf, isStrengthType, type Activity, type Workout } from "./types";

/**
 * Auto-match runs to planned workouts within one week, with manual overrides (D10, D11).
 * 1. Manual links win; manually unlinked workouts are left alone.
 * 2. Threshold-like runs (flagged, or named so) take threshold/interval workouts.
 * 3. Remaining runs take remaining run workouts by smallest distance gap; an easy run
 *    (80 % or more in zones 1–2) never takes a threshold or interval workout.
 * 4. Gym activities (and gym sessions logged in Fartlek, shared/gymlink.ts) fill strength workouts, the one a
 *    session was started from first, else the nearest day; other non-run activities fill cross-train workouts, never a gym one:
 *    one of the session's sport when it has one (yoga only ever fills yoga), the nearest day first.
 * 5. Two sessions of the same kind on one day with a time of day (shared/slot.ts): the morning's run goes to the morning's
 *    session, when the sizes are close enough that it could be either.
 * 6. A planned ride or swim with an effort (docs/decisions/fartlek-triathlon.md) takes only its own sport, the nearest day first and
 *    then the one it fits by size and time of day (`byRide`), so a hard ride goes to the day's hard session.
 * 7. A brick's two halves go first, by the clock: a session of the first's sport and one of the second's started right after it.
 * In 2 and 3 a gap under `SAME_SIZE_KM` is no gap, and the nearest day decides: a 7.2 km run on a Tuesday is Tuesday's 7.0, not Wednesday's 7.1.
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

/** Within this (km) a run was about as long as planned: which of two such sessions it was is decided by the day, not by the last hundred metres. */
const SAME_SIZE_KM = 1;

/**
 * Done before the plan was made: a plan made on a Wednesday already counts Tuesday's run as done and plans what comes on top, so
 * Tuesday's run can't fill Thursday's session. Not for a session since moved to a day before that.
 */
const beforePlan = (w: Workout, a: Activity) => !!w.plannedOn && w.plannedOn <= w.date && a.date < w.plannedOn;

interface Pair { w: Workout; a: Activity; g: number; d: number }
/** Best fits first: the size, where up to `SAME_SIZE_KM` off is no difference, then the nearest day, then the exact size. */
const byFit = (x: Pair, y: Pair) => Math.max(0, x.g - SAME_SIZE_KM) - Math.max(0, y.g - SAME_SIZE_KM) || x.d - y.d || x.g - y.g;
const pairOf = (w: Workout, a: Activity): Pair => ({ w, a, g: gap(w, a), d: Math.abs(daysBetween(w.date, a.date)) });

/** A run started at most this long (min) after the ride's time was up is the brick's run: shoes, a drink and stops the watch didn't count. */
const BRICK_GAP_MIN = 90;
const startMin = (a: Activity) => Date.parse(`${a.startTimeLocal.slice(0, 10)}T${a.startTimeLocal.slice(11, 19) || "00:00:00"}Z`) / 60_000;

/** Minutes between what was planned and done; a distance counts as the time it took. A swim is planned in metres, where rests don't count. */
function minutesOff(w: Workout, a: Activity): { off: number; share: number } {
  const done = a.durationS / 60, km = a.distanceM / 1000;
  const byKm = w.distanceKm != null && km > 0 && (w.durationMin == null || w.sport === "swim");
  const plan = byKm ? (w.distanceKm! / km) * done : w.durationMin;
  return plan ? { off: Math.abs(done - plan), share: done / plan } : { off: 0, share: 1 };
}
/** Within this (min) a ride or swim was about as long as planned, and the time of day or what it was called decides. */
const SAME_SIZE_MIN = 10;
/** A ride under this share of the plan doesn't fill another day's: a short ride to work is not Saturday's long one. */
const OTHER_DAY_SHARE = 0.5;
interface Ride { w: Workout; a: Activity; d: number; off: number; slot: number; kind: number }
/** The nearest day, then the size, then the time of day, then a hard session for one named as hard, then the exact size. */
const byRide = (x: Ride, y: Ride) => x.d - y.d || Math.max(0, x.off - SAME_SIZE_MIN) - Math.max(0, y.off - SAME_SIZE_MIN) || x.slot - y.slot || x.kind - y.kind || x.off - y.off;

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
  const fill = (w: Workout, a: Activity, matchedBy: MatchedBy) => {
    matches.push({ workoutId: w.id, activityId: a.id, matchedBy });
    usedA.add(a.id);
    usedW.add(w.id);
  };

  // Bricks, on their own day: a half linked by hand is taken as it is, and the other half looks for its neighbour.
  const bricks = workouts.flatMap((second) => {
    const first = second.brickOf != null ? workouts.find((w) => w.id === second.brickOf) : null;
    if (!first) return [];
    const forHalf = (w: Workout) => {
      const linked = matches.find((m) => m.workoutId === w.id);
      if (linked) return [byId.get(linked.activityId)!];
      return open.includes(w) ? activities.filter((a) => !usedA.has(a.id) && a.date === w.date && disciplineOf(a.typeKey) === workoutDiscipline(w)) : [];
    };
    return forHalf(first).flatMap((a) => forHalf(second).map((b) => ({ first, second, a, b, wait: startMin(b) - startMin(a) - a.durationS / 60 })));
  }).filter((p) => p.wait > -5 && p.wait <= BRICK_GAP_MIN).sort((x, y) => minutesOff(x.first, x.a).off + minutesOff(x.second, x.b).off - minutesOff(y.first, y.a).off - minutesOff(y.second, y.b).off);
  const inBrick = new Set<number>();
  for (const p of bricks) {
    if (inBrick.has(p.first.id)) continue;
    const halves = [[p.first, p.a], [p.second, p.b]] as const;
    if (halves.some(([w, a]) => !usedW.has(w.id) && usedA.has(a.id))) continue;
    for (const [w, a] of halves) { if (!usedW.has(w.id)) fill(w, a, a.isRun ? "closest" : "cross"); inBrick.add(w.id); }
  }

  const runs = activities.filter((a) => a.isRun && !usedA.has(a.id));

  const take = (pairs: Pair[], matchedBy: MatchedBy) => {
    for (const p of pairs.sort(byFit)) {
      if (usedW.has(p.w.id) || usedA.has(p.a.id)) continue;
      matches.push({ workoutId: p.w.id, activityId: p.a.id, matchedBy });
      usedW.add(p.w.id);
      usedA.add(p.a.id);
    }
  };
  const isHard = (w: Workout) => w.type === "threshold" || w.type === "intervals";
  take(open.filter(isHard).flatMap((w) => runs.filter((a) => looksLikeThreshold(a) && !beforePlan(w, a)).map((a) => pairOf(w, a))), "threshold");

  const runW = open.filter((w) => !usedW.has(w.id) && w.type !== "cross" && w.type !== "strength");
  take(runW.flatMap((w) => runs.filter((a) => !usedA.has(a.id) && !beforePlan(w, a) && !(isHard(w) && tooEasy(a))).map((a) => pairOf(w, a))), "closest");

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
    const cands = gyms.filter((g) => !usedA.has(g.id) && !beforePlan(w, g));
    if (!cands.length) continue;
    cands.sort((x, y) => Math.abs(daysBetween(w.date, x.date)) - Math.abs(daysBetween(w.date, y.date)));
    matches.push({ workoutId: w.id, activityId: cands[0].id, matchedBy: "cross" });
    usedA.add(cands[0].id);
    usedW.add(w.id);
  }

  const rides = open.filter((w) => effortOf(w) && !usedW.has(w.id)).flatMap((w) => activities.filter((a) => !usedA.has(a.id) && !beforePlan(w, a) && disciplineOf(a.typeKey) === w.sport).map((a) => {
    const { off, share } = minutesOff(w, a);
    return { w, a, d: Math.abs(daysBetween(w.date, a.date)), off, share, slot: slotGap(w, a), kind: Number(isKeySession(w) !== looksLikeThreshold(a)) };
  })).filter((p) => p.d === 0 || p.share >= OTHER_DAY_SHARE).sort(byRide);
  for (const p of rides) if (!usedW.has(p.w.id) && !usedA.has(p.a.id)) fill(p.w, p.a, "cross");

  const others = activities.filter((a) => !a.isRun && !isStrengthType(a.typeKey) && !usedA.has(a.id));
  // Sessions with a named sport first, so an unnamed one doesn't take the swim a planned swim wanted.
  const crossW = open.filter((w) => w.type === "cross" && !effortOf(w) && !usedW.has(w.id)).sort((x, y) => Number(!x.sport || x.sport === "other") - Number(!y.sport || y.sport === "other"));
  for (const w of crossW) {
    const fits = (o: Activity) => {
      const s = crossSportOf(o.typeKey);
      return w.sport && w.sport !== "other" ? s === w.sport : s !== "yoga";
    };
    const a = others.filter((o) => !usedA.has(o.id) && !beforePlan(w, o) && fits(o))
      .sort((x, y) => Math.abs(daysBetween(w.date, x.date)) - Math.abs(daysBetween(w.date, y.date)))[0];
    if (!a) continue;
    matches.push({ workoutId: w.id, activityId: a.id, matchedBy: "cross" });
    usedA.add(a.id);
    usedW.add(w.id);
  }
  bySlots(matches, open.filter((w) => !inBrick.has(w.id) && !effortOf(w) && !isSwimrun(w)), byId);
  return matches;
}

