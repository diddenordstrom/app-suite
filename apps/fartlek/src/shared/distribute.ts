/*
 * The distributor (docs/decisions/fartlek-training-styles.md): spends a week's budget the way a training style says. One generic
 * reading of a style's data, never code per style; the governor (governor.ts) gives the budget and clips what comes out.
 *
 * Step 3 moved the style's part of the long run here, step 4 the choice of quality sessions, step 5 putting a week's sessions on
 * its days (`build`). They read Fartlek's style (`STYLE_FARTLEK`) and its knobs; the race phase's blueprints and the long-run
 * track are still Fartlek's own code. The days between key sessions are the governor's rule (guards.ts `mayPrecedeLong`).
 */
import { BASE_ROTATION, baseSlotOf, focusSteps, SPICE, spiceSteps, type Focus, VO2, vo2Steps, addStrides, daysFor, daysOf, DOUBLE, doubleDays, easyFloorKm, easyMaxKm, GYM_MIN, isTimed, longFor, longRun, NEXT, qualityCapKm, repsByKm, stepsKm, subSteps,
  tempoLong, thresholdSteps, type PhaseItem, type Shape as WeekShape, type SuggestItem, type Thr, type WeekSeed } from "./nextweek";
import { addDays, weekday, type ISODate } from "./dates";
import { half, r1 } from "./num";
import { canSpace, intensityOf, loadKm, mayPrecedeLong, RECOVERY_RUN, SHAKEOUT, type IntensityClass } from "./guards";
import { THRESHOLD_WARM_COOL_MIN, type StepRefs, type WorkoutSteps } from "./steps";
import { blueprintById, blueprintTag, compileSlot, type BlueprintId, type PhaseSlot, type PhaseWeek } from "./blueprints";
import { activeStyle, type QualityStep, type Style } from "./style";
import { RACE_PHASE } from "./racephase";
import { tune } from "./tuning";
import { inTrackSpan, offTrackBase, railLong, RACE_PLAN, trackLong, wipOf, type LongTrack } from "./raceplan";
import type { BlockSeed } from "./blockplan";
import type { Volume } from "./governor";
import { LONG_DAY_SHARE } from "./governor";

/** What the style's long run needs to know about the week. */
export interface LongCtx {
  seed: BlockSeed;
  v: Volume;
  /** The week before's km (0 for the first week). */
  prevKm: number;
  ws: Pick<WeekSeed, "weekStart">;
  /** The longest long run so far, and the longest run of any kind. */
  longest: number;
  any: number;
  track: LongTrack | null;
}

/**
 * The style's long run for a week: `base` from its ladder (one step on the longest long run, held by the governor's spike rule and
 * ceilings inside `longRun`), its share of the week, the marathon's long-run track; `asked`, the share of the week it asks for
 * (the governor's `guardLongKm` allows up to half); `cap`, the style's own limits (a half's long run stays a half's, the peak
 * held near the race). The governor decides a recovery week's long run instead of `base`.
 */
export function styleLong(c: LongCtx): { base: number | null; asked: number; marathon: boolean; cap: (km: number | null) => number | null } {
  const { seed, v, ws, longest, any, track } = c;
  const fullKm = v.fullKm ?? v.km;
  // A marathon plan's build and race-phase weeks may give the long run more of the week (docs/decisions/fartlek-long-run-ceiling.md);
  // a week on its long-run track takes the track's run, up to half of the week (docs/decisions/fartlek-marathon-long-run-plan.md).
  const marathon = seed.phase?.race.kind === "marathon" || !!seed.track;
  const share = v.role === "build" && (marathon || (seed.longShareFrom != null && ws.weekStart >= seed.longShareFrom)) ? RACE_PLAN.marathonLongShare : 0;
  // The lighter week before the taper keeps its long run at the share of the week it keeps (`beforeTaper` at most): a week stepped
  // down to 75 % takes its long run down with it (docs/decisions/fartlek-peak-line.md).
  const preShare = v.preTaper ? Math.min(tune().lighter.beforeTaper, c.prevKm > 0 ? v.km / c.prevKm : tune().lighter.beforeTaper) : undefined;
  const long = longRun(longest, v.lighter, seed.refs.easyPace, any, marathon, preShare);
  const wip = seed.track ? wipOf(ws.weekStart, seed.track.raceDate) : seed.phase ? wipOf(ws.weekStart, seed.phase.race.date) : null;
  const entry = track && wip != null && v.role === "build" ? track.at(wip) : null;
  const onRail = track && wip != null && v.role === "build" && !entry;
  const base = long && entry ? trackLong(entry, long.km, fullKm)
    : long && onRail ? railLong(inTrackSpan(track, wip!) ? offTrackBase(long.km, fullKm, longest) : longFor(long.km, fullKm, longest, v.lighter, share), long.km, fullKm, longest, track.stepNeed(wip!))
    // The lighter week before the taper keeps its long run at `TUNE.lighter.beforeTaper` of the longest (`long`), not at the week's usual share.
    : long ? longFor(long.km, fullKm, longest, v.lighter && !v.preTaper, share) : null;
  // A marathon plan's build week asks for its 40 % (`share`), a week on the long-run track or right before the taper for half.
  const asked = Math.max(share, entry || v.preTaper ? LONG_DAY_SHARE.key : 0);
  const cap = (km: number | null) => {
    if (km == null) return null;
    // A half's long run stays a half's (docs/decisions/fartlek-peak-line.md): the marathon ceiling is far past what a half needs.
    const half = (seed.phase?.race.kind ?? seed.raceKind ?? seed.farRaceKind) === "half";
    if (half) km = Math.min(km, RACE_PLAN.halfLongMaxKm);
    // The long-run peak is held, not raised, in the build weeks close to the race (docs/decisions/fartlek-race-plan-skeleton.md).
    if (seed.phase && v.role === "build" && longest > 0) {
      const w = wipOf(ws.weekStart, seed.phase.race.date), h = RACE_PLAN.longPeak[seed.phase.race.kind];
      if (w >= h.holdTo && w <= h.holdFrom) km = Math.min(km, longest);
    }
    return km;
  };
  return { base, asked, marathon, cap };
}

/* ---------- Quality sessions (step 4) ---------- */

/** The session of a race week that isn't the race (a B race's mini-taper, the A race week): short and sharp. */
export const RACE_SHARPEN: Thr = { reps: 4, min: 3, rest: 2 };

/** A ladder's rung `i` of a style's session (the last one repeats), as a copy. */
export function ladderRung(style: Style, id: string, i: number): Thr {
  const L = sessionOf(style, id).ladder;
  return { ...L[Math.max(0, Math.min(i, L.length - 1))] };
}
const sessionOf = (style: Style, id: string) => style.quality.sessions.find((q) => q.id === id)!;
const topOf = (style: Style, id: string) => sessionOf(style, id).ladder.length - 1;

/**
 * Where the runner is on each ladder along a plan: a ladder's next rung is `base + next`. `base` starts where the history left it
 * (the threshold rung of the seed, the undertröskel rungs), `next` counts the rungs climbed in the plan; the blueprints' steps
 * of the race phase likewise.
 */
export interface Progress { base: Record<string, number>; next: Record<string, number>; steps: Record<string, number> }
export const progressOf = (seed: Pick<BlockSeed, "rung" | "subRung" | "shortRung" | "phase">): Progress => ({
  base: { threshold: seed.rung, sub: seed.subRung ?? 0, short: seed.shortRung ?? 0 }, next: {}, steps: { ...(seed.phase?.steps ?? {}) },
});
const wantOf = (style: Style, p: Progress, id: string) => Math.min((p.base[id] ?? 0) + (p.next[id] ?? 0), topOf(style, id));
/**
 * The main session's next rung, climbed: a one-session week takes it whether or not the budget then steps it down. A hard main
 * session is fitted to the budget later (`withinQuality`); a controlled one is stepped down here, never under its first rung.
 */
function takeMain(style: Style, p: Progress, km: number, refs: StepRefs): { r: Thr; cls: IntensityClass } {
  const id = style.quality.steps[0].sessions[0], cls = sessionOf(style, id).intensity;
  const at = (p.base[id] ?? 0) + (p.next[id] ?? 0);
  p.next[id] = (p.next[id] ?? 0) + 1;
  if (cls === "hard") return { r: ladderRung(style, id, at), cls };
  const fit = fitStep(style, { minDays: 0, sessions: [id], stepDown: [id] }, { [id]: at }, km, refs);
  return { r: ladderRung(style, id, fit?.[id] ?? 0), cls };
}

/**
 * The threshold ladder held in the race phase (docs/decisions/fartlek-phased-road.md, step 4): the top rung reached, as maintenance;
 * it never climbs here.
 */
function holdMain(style: Style, p: Progress, km: number, refs: StepRefs): { r: Thr; cls: IntensityClass } {
  const id = style.quality.steps[0].sessions[0], cls = sessionOf(style, id).intensity;
  const at = Math.max(0, (p.base[id] ?? 0) + (p.next[id] ?? 0) - 1);
  if (cls === "hard") return { r: ladderRung(style, id, at), cls };
  const fit = fitStep(style, { minDays: 0, sessions: [id], stepDown: [id] }, { [id]: at }, km, refs);
  return { r: ladderRung(style, id, fit?.[id] ?? 0), cls };
}

/**
 * A step of several quality sessions at the rungs wanted, or null when the week's km can't hold them in the governor's quality
 * budget (`qualityCapKm`). Held to the climb order first, then stepped down in the step's order until it fits.
 */
export function fitStep(style: Style, step: QualityStep, wants: Record<string, number>, km: number, refs: StepRefs): Record<string, number> | null {
  const pace = refs.thresholdPace;
  if (!pace) return null;
  const at: Record<string, number> = {};
  let climbing = false;
  for (const id of step.climb ?? step.sessions) {
    at[id] = climbing ? 0 : Math.max(0, Math.min(wants[id] ?? 0, topOf(style, id)));
    if (at[id] < topOf(style, id)) climbing = true;
  }
  // The governor's budget, by the intensity classes of the step's sessions, and their reps' load (`loadKm`).
  const cap = qualityCapKm(km, refs, step.sessions.map((id) => sessionOf(style, id).intensity)) + 0.05;
  const work = () => step.sessions.reduce((s, id) => {
    const r = ladderRung(style, id, at[id]);
    return s + loadKm(r.reps, r.min, sessionOf(style, id).intensity, refs);
  }, 0);
  for (;;) {
    if (work() <= cap) return at;
    const down = (step.stepDown ?? []).find((id) => at[id] > 0);
    if (!down) return null;
    at[down]--;
  }
}

/** What the governor says about quality in a week after a race (docs/decisions/fartlek-post-race-recovery.md). */
export interface QualityGate { gated: boolean; short: boolean }

export interface QualityCtx {
  seed: BlockSeed;
  v: Volume;
  /** The week's Monday; with the race plan's date it places the VO2 weeks (`VO2`). Absent: none. */
  weekStart?: ISODate;
  /** The week's km for the quality sessions: what a key-sessions week would have been. */
  fullKm: number;
  runDays: number;
  /** The run days and the long run's day as weekdays (0 = Sunday), for the governor's spacing; absent = not checked. */
  days?: { runDays: readonly number[]; longDay: number };
  longKm: number | null;
  maxKm: number | null;
  phase: PhaseWeek | null;
  gate: QualityGate;
  style?: Style;
}

/**
 * The week's quality sessions, and the race phase's (`phased`): the governor's gate after a race first; then the race phase's
 * blueprints; a race week's sharpener; a lighter week's session; else the most sessions the run days and the budget hold
 * (docs/decisions/fartlek-second-threshold.md). Moves `p` on: a rung only counts as climbed when the week got it, not a step down.
 */
export function qualityWeek(c: QualityCtx, p: Progress): QualityOut {
  const style = c.style ?? activeStyle();
  const { seed, v } = c;
  const lighter = { r: { ...style.quality.lighter }, cls: style.quality.lighterIntensity ?? ("hard" as IntensityClass) };
  if (c.gate.gated) return routed(c.gate.short ? [lighter] : []);
  if (c.phase && seed.phase) {
    // The phase's sessions: a held one (a share of the step) only in a lighter or taper week; where the week or the day can't hold
    // the blueprint (or its fallback) the plain session of the week stays instead, so the runner always gets a week.
    const stepOf = (id: BlueprintId) => p.steps[id] ?? 0;
    const ctx = { weekKm: c.fullKm, maxKm: c.maxKm, paces: seed.phase.paces };
    const item = (x: NonNullable<ReturnType<typeof compileSlot>>) => {
      if (!x.held) p.steps[x.id] = Math.min(x.step + 1, blueprintById(x.id).steps.length - 1);
      return { steps: x.steps, blueprint: blueprintTag(x.id, x.step, x.held) };
    };
    const slot = (x: PhaseSlot | null) => (x && v.role === "build" && x.held != null ? { ...x, held: undefined } : x);
    // A B race inside the template takes that week's session (docs/decisions/fartlek-phased-road.md, step 7): the long run for a
    // race of `B_LONG_KM` or more, else the race-pace session; it counts as the week's training.
    const other = c.weekStart ? (seed.otherRaces ?? []).find((o) => o.date >= c.weekStart! && o.date <= addDays(c.weekStart!, 6)) : undefined;
    const longRace = !!other && (other.distanceKm ?? 0) >= B_LONG_KM;
    const lSlot = longRace ? null : slot(c.phase.long), qSlot = other && !longRace ? null : slot(c.phase.quality);
    const hold = seed.phase.injury;
    const l = lSlot && c.longKm != null ? compileSlot(lSlot, stepOf, { ...ctx, longKm: c.longKm }, hold) : null;
    const q = qSlot ? compileSlot(qSlot, stepOf, ctx, hold) : null;
    const phased = { long: l ? item(l) : null, quality: q ? [{ ...item(q), ...(qSlot?.day ? { date: qSlot.day } : {}) }] : [] };
    // A quality session of the phase takes the threshold session's place. The ladder is held at its top rung as maintenance every
    // other phase week (8, 6 and 4 weeks out), at any volume, when the run days hold a third key session; it is third in what goes
    // first, so a week with too few days drops it before the long run and the race-pace session (docs/decisions/fartlek-phased-road.md).
    const wip = c.weekStart ? wipOf(c.weekStart, seed.phase.race.date) : 0;
    const holds = v.role === "build" && wip % 2 === 0, third = holds && c.runDays >= NEXT.secondMinDays;
    const maintains = !other && !!(q || (!qSlot && !c.phase.quality));
    const list = other ? [] : maintains ? (third ? [holdMain(style, p, v.km, seed.refs)] : []) : v.lighter ? [lighter] : [takeMain(style, p, v.km, seed.refs)];
    // The plan says why it went (docs/decisions/fartlek-phased-road.md, step 4).
    return { ...routed(list, phased), ...(maintains && holds && !third ? { went: "maintenance" as const } : {}) };
  }
  if (v.role === "race") return routed([{ r: { ...RACE_SHARPEN }, cls: "hard" }]);
  if (v.lighter) return routed([lighter]);
  // Every other build week of a race plan's VO2 window trades its first hard session for VO2 intervals (`VO2`); the threshold
  // ladder doesn't climb in that week, since the session it would climb on isn't run.
  // Base rotates its main session (`BASE_ROTATION`, docs/decisions/fartlek-phased-road.md, step 5); the ladder climbs only in its own weeks.
  const slot = inBase(c, style) ? baseSlotOf(c.weekStart!) : null;
  if (slot === "tempo" || slot === "fartlek" || slot === "hills") {
    const keep = { base: { ...p.base }, next: { ...p.next } };
    const out = plainWeek(c, p, style);
    p.base = keep.base; p.next = keep.next;
    const first = out.thr[0];
    return first && !first.vo2 ? { ...out, thr: [{ ...first, focus: slot, alt: first }, ...out.thr.slice(1)] } : out;
  }
  const vo2 = vo2Rung(c, slot === "vo2");
  if (vo2) {
    const keep = { base: { ...p.base }, next: { ...p.next } };
    const out = plainWeek(c, p, style);
    p.base = keep.base; p.next = keep.next;
    return { ...out, thr: [{ ...vo2, alt: out.thr[0] ?? lighter.r }, ...out.thr.slice(1)] };
  }
  return plainWeek(c, p, style);
}

/** A B race of this many km or more inside the template takes the week's long run; a shorter one its race-pace session. */
export const B_LONG_KM = 15;

/** The A race a plan's weeks lead to, or null. */
const raceAtOf = (seed: BlockSeed) => seed.raceDate ?? seed.track?.raceDate ?? (seed.race?.priority === "A" ? seed.race.date : null);

/**
 * A base build week of Fartlek's style from `BASE_ROTATION.minWeekKm`: no A race plan (the runner is in base for good), or a week
 * before the plan's first build week. A plan whose build week isn't known (`buildFrom`) keeps its weeks as they were.
 */
function inBase(c: QualityCtx, style: Style): boolean {
  if (!c.seed.rotate || !c.weekStart || c.v.role !== "build" || c.v.lighter || style.id !== "fartlek" || c.fullKm < BASE_ROTATION.minWeekKm) return false;
  if (c.seed.buildFrom) return c.weekStart < c.seed.buildFrom;
  return !raceAtOf(c.seed);
}

/**
 * The VO2 session of the week (`VO2`), or null: a race plan's build phase (from `buildFrom` to the race phase), every other week
 * (even weeks out), or base's turn for it (`base`); the biggest rung that fits.
 */
function vo2Rung(c: QualityCtx, base = false): Thr | null {
  const raceAt = raceAtOf(c.seed);
  if (!c.weekStart || c.v.role !== "build" || c.fullKm < VO2.minWeekKm) return null;
  if (!base) {
    if (!raceAt || !c.seed.buildFrom || c.weekStart < c.seed.buildFrom) return null;
    const wip = wipOf(c.weekStart, raceAt);
    if (wip <= RACE_PHASE.weeks || wip % 2 !== 0) return null;
  }
  const pace = c.seed.refs.thresholdPace ? c.seed.refs.thresholdPace - VO2.fasterSec : null;
  const workKm = (r: { reps: number; min: number }) => (pace ? (r.reps * r.min * 60) / pace : r.reps * r.min / 4.5);
  const fit = [...VO2.rungs].reverse().find((r) => workKm(r) <= c.fullKm * VO2.workOfWeek) ?? VO2.rungs[0];
  return { ...fit, vo2: true };
}

/** The week's sessions outside the race phase, a race week and a lighter week: the style's steps and ladders. */
function plainWeek(c: QualityCtx, p: Progress, style: Style): QualityOut {
  const { seed, v } = c;
  // The step with the most sessions the run days allow and the week holds; else the main ladder alone.
  const steps = style.quality.steps.filter((s) => s.sessions.length > 1 && c.runDays >= s.minDays).sort((a, b) => b.minDays - a.minDays);
  for (const step of steps) {
    // The governor: a step of several sessions only when the run days keep them apart (one controlled session may be the day
    // before the long run).
    const classes = step.sessions.map((id) => sessionOf(style, id).intensity);
    if (c.days && !canSpace(c.days.runDays, c.days.longDay, step.sessions.length, mayPrecedeLong("controlled", "easy", classes.length) && classes.includes("controlled"))) continue;
    const wants = Object.fromEntries(step.sessions.map((id) => [id, wantOf(style, p, id)]));
    const at = fitStep(style, step, wants, v.km, seed.refs);
    if (!at) continue;
    const climb = step.climb ?? step.sessions, last = climb[climb.length - 1];
    const climber = climb.slice(0, -1).find((id) => wants[id] < topOf(style, id));
    if (climber) {
      if (at[climber] === wants[climber]) p.next[climber] = (p.next[climber] ?? 0) + 1;
      // The last ladder is held on its first rung while the others climb: it goes on from `resume` afterwards.
      p.base[last] = step.resume ?? 0;
      p.next[last] = 0;
    } else if (at[last] === wants[last]) p.next[last] = (p.next[last] ?? 0) + 1;
    return routed(step.sessions.map((id) => ({ r: ladderRung(style, id, at[id]), cls: sessionOf(style, id).intensity })));
  }
  return routed([takeMain(style, p, v.km, seed.refs)]);
}

/** The week's quality sessions by how hard they are: hard ones as threshold sessions, controlled ones as undertröskel (in order). */
export interface QualityOut { thr: Thr[]; sub: Thr | null; short: Thr | null; extra: Thr[]; phased?: WeekShape["phase"];
  /** The race phase's threshold maintenance went: the week's run days hold no third key session (`NEXT.secondMinDays`). */
  went?: "maintenance" }
function routed(list: { r: Thr; cls: IntensityClass }[], phased?: WeekShape["phase"]): QualityOut {
  const hard = list.filter((x) => x.cls === "hard").map((x) => x.r), soft = list.filter((x) => x.cls !== "hard").map((x) => x.r);
  return { thr: hard, sub: soft[0] ?? null, short: soft[1] ?? null, extra: soft.slice(2), ...(phased ? { phased } : {}) };
}

/* ---------- A week's sessions on its days (step 5) ---------- */

/**
 * A small week's fartlek (docs/decisions/fartlek-training-styles.md): a run at any pace, varied along the way, at most `maxMin`
 * minutes at easy pace (`fallbackKm` without one).
 */
export const FARTLEK = { maxMin: 45, fallbackKm: 7 } as const;

/** How many days apart a quality session the day before the long run counts as losing against one the day after it. */
const BEFORE_LONG_COST = 0.5;

/** How many days apart a quality session on the day after gym counts as losing: a soft rule, never a lock. */
const AFTER_GYM_COST = 1.5;

/** Warm-up and cool-down (min) a threshold session tries, shortest last, to stay under the 30-day rule. */
const WARM_COOL: [number, number][] = [[THRESHOLD_WARM_COOL_MIN, THRESHOLD_WARM_COOL_MIN], [10, 8], [8, 8], [8, 5], [5, 5]];

/** A threshold (or undertröskel) session's steps, its warm-up and cool-down shortened when it would be over `maxKm`. */
function thresholdFor(s: Thr, refs: StepRefs, maxKm: number | null | undefined, sub = false): WorkoutSteps {
  const make = (cool: number, warm: number) => (s.vo2 ? vo2Steps(s, refs, cool, warm) : s.focus ? repsByKm(focusSteps(s, s.focus, refs, cool, warm), refs) : repsByKm(sub ? subSteps(s, cool, warm) : thresholdSteps(s.reps, s.min, s.rest, cool, warm), refs));
  let steps = make(THRESHOLD_WARM_COOL_MIN, THRESHOLD_WARM_COOL_MIN);
  for (const [warm, cool] of WARM_COOL) {
    steps = make(cool, warm);
    if (maxKm == null || stepsKm(steps, refs) <= maxKm + 0.05) break;
  }
  return steps;
}

/**
 * One concrete week for a shape, key sessions first: the long run on the long-run day at its ladder's km,
 * the threshold sessions on the run days furthest from the hard days, then easy zone 2 runs share what is
 * left of the week's km (a run too short is dropped; none is longer than the long run).
 */
export function build(seed: Pick<WeekSeed, "weekStart" | "runDays" | "longRunDay" | "qualityDay" | "refs" | "extra">, shape: WeekShape): SuggestItem[] {
  // A run under half a km is no run: a long run squeezed to 0 km by a small lighter week (a beginner's first week) is left
  // out rather than planned, which the server would refuse to save (docs/decisions/fartlek-onboarding.md).
  const items = buildRuns(seed, shape).filter((it) => isTimed(it.type) || it.km >= 0.5);
  const { days } = daysOf(seed);
  if (seed.extra) {
    // The days the runner gave: gym and other sport go there, beside a run only on the long-run day (it is never moved).
    for (const d of days) {
      const wd = weekday(d);
      if (seed.extra.gym.includes(wd)) items.push({ date: d, type: "strength", km: 0, durationMin: seed.extra.gymMin ?? GYM_MIN, steps: null });
      const c = seed.extra.cross.find((x) => x.day === wd);
      if (c && c.min > 0) items.push({ date: d, type: "cross", km: 0, durationMin: c.min, steps: null });
    }
  }
  return items.sort((a, b) => a.date.localeCompare(b.date));
}


function buildRuns(seed: Pick<WeekSeed, "weekStart" | "runDays" | "longRunDay" | "qualityDay" | "refs" | "extra">, shape: WeekShape): SuggestItem[] {
  const { days, slots, longDay } = daysOf(seed);
  const items: SuggestItem[] = [];
  const total = half(shape.km);
  const longKm = shape.longKm ?? Math.max(NEXT.easyMinKm, half(total * NEXT.longShare));
  const phaseLong = shape.phase?.long ?? null;
  const longSteps = phaseLong ? phaseLong.steps : shape.tempo ? tempoLong(longKm, shape.tempo) : null;
  // The spice offers (docs/decisions/fartlek-phased-road.md, step 6): only on an easy long run, never changing it.
  const offers = !longSteps && shape.spice && longKm >= SPICE.fromKm ? spiceSteps(longKm, shape.spice) : null;
  items.push({ date: longDay, type: "long", km: longSteps ? stepsKm(longSteps, seed.refs) : longKm, durationMin: null, steps: longSteps, ...(phaseLong ? { blueprint: phaseLong.blueprint } : {}), ...(offers ? { offers } : {}) });
  if (slots.length === 1) return items;

  // A quality session's most km: the spike rule, and the room the week leaves (a small week's warm-up and cool-down shorten first).
  const qMax = shape.qualityMaxKm != null ? Math.min(shape.maxKm ?? Infinity, shape.qualityMaxKm) : shape.maxKm;
  // The phase's quality sessions come first, then the threshold ones, on the run days furthest from the hard days.
  // A small week's fartlek (`Shape.fartlek`) takes the quality session's day and size: the room beside the long run its share of
  // the runs, or what the easy runs (each shorter than the long run) can't carry, at most `FARTLEK.maxMin` at easy pace.
  const mostEasy = Math.max(NEXT.easyMinKm, Math.min(shape.longKm == null ? Infinity : longKm - 1, easyMaxKm(seed.refs)));
  const room = total - longKm, otherRuns = Math.max(0, slots.length - 2);
  const fartlekCap = seed.refs.easyPace ? half((FARTLEK.maxMin * 60) / seed.refs.easyPace) : FARTLEK.fallbackKm;
  const fartlekKm = shape.fartlek && !shape.thr.length && room >= NEXT.easyMinKm
    ? Math.max(NEXT.easyMinKm, Math.min(fartlekCap, room, Math.max(half(room / (otherRuns + 1)), half(room - otherRuns * mostEasy)))) : 0;
  const quals: (Omit<PhaseItem, "steps"> & { steps: WorkoutSteps | null; date?: ISODate; fartlekKm?: number; vo2?: boolean; alt?: WorkoutSteps; focus?: Focus; swap?: WorkoutSteps })[] = [
    ...(shape.phase?.quality ?? []),
    ...(fartlekKm ? [{ steps: null, blueprint: "", fartlekKm }] : []),
    ...shape.thr.map((s) => ({ steps: thresholdFor(s, seed.refs, qMax), blueprint: "", ...(s.vo2 ? { vo2: true, alt: s.alt ? thresholdFor(s.alt, seed.refs, qMax) : undefined } : {}),
      ...(s.focus ? { focus: s.focus, alt: s.alt ? thresholdFor({ ...s.alt, focus: undefined }, seed.refs, qMax) : undefined, ...(s.focus === "hills" ? { swap: thresholdFor({ ...s, focus: "fartlek" }, seed.refs, qMax) } : {}) } : {}) })),
    ...(shape.sub ? [{ steps: thresholdFor(shape.sub, seed.refs, qMax, true), blueprint: "" }] : []),
    ...(shape.short ? [{ steps: thresholdFor(shape.short, seed.refs, qMax, true), blueprint: "" }] : []),
    ...(shape.extra ?? []).map((x) => ({ steps: thresholdFor(x, seed.refs, qMax, true), blueprint: "" })),
  ].slice(0, Math.max(0, slots.length - 1));
  // The runner's quality day (settings `qualityDay`, docs/decisions/fartlek-block-planner.md): the week's first quality session without
  // a day of its own (the threshold session, or a small week's fartlek) goes there, when it is a run day other than the long run's.
  // The others are then placed around it as around any hard day.
  const qDay = seed.qualityDay == null ? null : slots.find((d) => weekday(d) === seed.qualityDay && d !== longDay) ?? null;
  const firstFree = quals.findIndex((q) => !q.date);
  if (qDay && firstFree >= 0 && !quals.some((q) => q.date === qDay)) quals[firstFree] = { ...quals[firstFree], date: qDay };
  const thr = quals;
  const others = slots.filter((d) => d !== longDay);
  // Days apart around the week: the long run comes back on the same day every week, so a Monday is next to
  // the Sunday long run before it, not six days from it.
  const idx = (d: ISODate) => days.indexOf(d);
  const apart = (a: ISODate, b: ISODate) => { const g = Math.abs(idx(a) - idx(b)); return Math.min(g, 7 - g); };
  const hardDays: ISODate[] = [longDay];
  const thrDays: ISODate[] = [];
  // The day after gym takes a quality session only when every other day is worse by more than this many days apart.
  const gym = seed.extra?.gym ?? [];
  const afterGym = (d: ISODate) => gym.includes(weekday(addDays(d, -1)));
  // Sessions with a day of their own (the race phase's) keep it; the others go where they are furthest from every hard day.
  const free = thr.map((q, k) => (q.date && others.includes(q.date) && thr.findIndex((x) => x.date === q.date) === k ? null : k)).filter((k): k is number => k != null);
  const placed: (ISODate | null)[] = thr.map((q, k) => (free.includes(k) ? null : q.date!));
  for (const d of placed) if (d) hardDays.push(d);
  const open = others.filter((d) => !placed.includes(d));
  if (free.length >= 2) {
    // Two or more: the days (and which session on which) with the widest smallest gap between all the hard days (so
    // tue/thu/sun rather than wed and then the day after the long run), fewer days after gym on a tie, earlier on a tie after
    // that. With three, an undertröskel session the day before the long run doesn't count as a gap (step 3: the long run is all easy).
    // The governor's one exception to hard next to hard: a controlled session the day before an all-easy long run.
    const longClass = intensityOf(items[0]);
    const nextToLong = (k: number) => mayPrecedeLong(intensityOf({ type: "threshold", steps: thr[k].steps }), longClass, free.length);
    // The day before the long run, around the week: the long run comes back on the same day, so with the long run on the week's
    // first day the day before it is the week's last.
    const beforeLong = (d: ISODate) => (idx(d) + 1) % 7 === idx(longDay);
    let best: { days: ISODate[]; gap: number; adjacent: number; gym: number } | null = null;
    const pick = (chosen: ISODate[]) => {
      if (chosen.length === free.length) {
        const fixed = hardDays.map((d) => ({ d, k: -1, long: d === longDay }));
        const mine = chosen.map((d, j) => ({ d, k: free[j], long: false }));
        const all = [...fixed, ...mine];
        let gap = Infinity, adjacent = 0;
        for (const a of mine) for (const b of all) {
          // Only the day before the long run: the day after it is for recovering.
          if (a === b || (b.long && nextToLong(a.k) && beforeLong(a.d))) continue;
          const g = apart(a.d, b.d);
          gap = Math.min(gap, g);
          // Each pair once (two of mine are met twice).
          if (g <= 1 && (b.k === -1 || a.k < b.k)) adjacent++;
        }
        const gym = chosen.filter(afterGym).length;
        // The widest smallest gap; when the days can't keep every hard day apart, as few hard days next to each other as they
        // allow (the stress test found three quality sessions on three days in a row after a Monday long run, docs/decisions/
        // fartlek-training-styles.md); then fewer days after gym; then earlier.
        if (!best || gap > best.gap || (gap === best.gap && (adjacent < best.adjacent || (adjacent === best.adjacent && gym < best.gym)))) best = { days: [...chosen], gap, adjacent, gym };
        return;
      }
      for (const d of open) if (!chosen.includes(d)) pick([...chosen, d]);
    };
    pick([]);
    const chosen = (best as { days: ISODate[] } | null)?.days ?? open.slice(0, free.length);
    free.forEach((k, j) => { placed[k] = chosen[j]; hardDays.push(chosen[j]); });
  } else for (const k of free) {
    // The free run day furthest from every hard day so far; earlier wins a tie. Next to the long run either way (three days in a row
    // around it), the day after it: the governor's `mayFollowLong`, so the long run is run on fresh legs.
    let best: ISODate | null = null, gap = -Infinity;
    for (const d of open) {
      if (placed.includes(d)) continue;
      const g = Math.min(...hardDays.map((h) => apart(h, d))) - (afterGym(d) ? AFTER_GYM_COST : 0) - ((idx(d) + 1) % 7 === idx(longDay) ? BEFORE_LONG_COST : 0);
      if (g > gap) { gap = g; best = d; }
    }
    placed[k] = best!;
    hardDays.push(best!);
  }
  thrDays.push(...placed.map((d) => d!));
  let used = items[0].km;
  thr.forEach((q, k) => {
    if (!q.steps) { used += q.fartlekKm ?? 0; items.push({ date: thrDays[k], type: "fartlek", km: q.fartlekKm ?? 0, durationMin: null, steps: null }); return; }
    const km = stepsKm(q.steps, seed.refs);
    used += km;
    items.push({ date: thrDays[k], type: "threshold", km, durationMin: null, steps: q.steps, ...(q.blueprint ? { blueprint: q.blueprint } : {}), ...(q.vo2 ? { vo2: true, alt: q.alt } : {}), ...(q.focus ? { focus: q.focus, alt: q.alt, ...(q.swap ? { swap: q.swap } : {}) } : {}) });
  });

  // Zone 2 fills the rest: halves, the last run takes what is left so the week adds up. As few easy runs as
  // keep each under `TUNE.easy.ofLong` of the long run (never shorter than the minimum), on the first run days;
  // the last ones stay free.
  let easyDays = others.filter((d) => !thrDays.includes(d));
  let rest = total - used;
  // A rest just under the shortest run becomes that run (a small week ends at most `easyLiftKm` over its target), so a small
  // lighter week isn't left 2–3 km under it with a run day free (docs/decisions/fartlek-small-weeks.md).
  if (easyDays.length && rest > 0 && rest < NEXT.easyMinKm && rest >= NEXT.easyMinKm - NEXT.easyLiftKm) rest = NEXT.easyMinKm;
  const floor = easyFloorKm(seed.refs);
  const easyMax = Math.max(floor, tune().easy.ofLong * items[0].km);
  // As many easy runs as keep each under its share of the long run, and at least as many as the week's volume
  // calls for (`daysFor`: 5 run days from 50 km): otherwise a growing long run lets the easy runs grow with it,
  // a free day never changes the plan, and the week is never offered the day it needs.
  const want = Math.max(1, Math.ceil(rest / easyMax - 1e-9), daysFor(total) - 1 - thr.length);
  // An easy run stays shorter than a long run on its ladder (a long run from a share of the week leaves them be), and
  // under `NEXT.easyMaxMin`: what doesn't fit is the week's shortfall, which the run-day advice answers with a day or doubles.
  const most = Math.max(NEXT.easyMinKm, Math.min(shape.longKm == null ? Infinity : longKm - 1, easyMaxKm(seed.refs)));
  // A day goes when its runs would be under the floor, as long as the days left can still carry the rest under `most`.
  const thin = (n: number) => n > 1 && rest / n < floor && rest / (n - 1) <= most;
  while (easyDays.length && (easyDays.length > want || thin(easyDays.length) || rest < NEXT.easyMinKm)) easyDays = easyDays.slice(0, -1);
  // Doubles (docs/decisions/fartlek-gym-cross-days.md): when the week wants more runs than its run days hold, or its easy runs
  // can't carry the rest, a short easy run goes after gym (or cross-training, when allowed), never the day before the long run.
  const dbl = doubleDays(seed, days, longDay);
  if (dbl.length && rest > 0) {
    const missing = want - easyDays.length;
    const short = rest - easyDays.length * most;
    const size = seed.extra?.doubles === "runs" ? DOUBLE.runKm : DOUBLE.km;
    let k = Math.min(dbl.length, Math.max(missing, short > tune().shortKm ? Math.ceil(short / size) : 0));
    const km = k > 0 ? Math.min(size, half(rest / (easyDays.length + k))) : 0;
    if (km < NEXT.easyMinKm) k = 0;
    for (const d of dbl.slice(0, k)) items.push({ date: d, type: "easy", km, durationMin: null, steps: null, double: true });
    rest -= k * km;
  }
  // The shakeout (`SHAKEOUT`, docs/decisions/fartlek-shakeout.md): on four run days or more, the day before the long run carries a
  // short easy run and the other easy runs (two or more) split the rest, as long as each of them stays between the floor and `most`. A day before
  // the long run that the volume alone would leave free comes back as the shakeout.
  const shakeDay = slots.length > RECOVERY_RUN.maxDays && !shape.phase ? others.find((d) => addDays(d, 1) === longDay && !thrDays.includes(d)) ?? null : null;
  let shake = 0;
  if (shakeDay && rest > 0) {
    const mids = easyDays.filter((d) => d !== shakeDay);
    const minKm = seed.refs.easyPace ? Math.max(NEXT.easyMinKm, half((SHAKEOUT.minMin * 60) / seed.refs.easyPace)) : NEXT.easyMinKm;
    const maxKm = seed.refs.easyPace ? Math.max(minKm, half((SHAKEOUT.maxMin * 60) / seed.refs.easyPace)) : SHAKEOUT.fallbackKm;
    const km = Math.min(maxKm, Math.max(minKm, half(rest * SHAKEOUT.share)));
    const each = mids.length ? (rest - km) / mids.length : 0;
    // Only beside two easy runs or more (a lone easy run stays the week's medium-long one), and never on the week's last day
    // without a run.
    const runs = new Set([longDay, ...thrDays, ...mids, shakeDay]).size;
    if (mids.length >= 2 && runs < days.length && each >= Math.max(floor, km) && each <= most) { easyDays = [...mids, shakeDay].sort(); shake = km; }
  }
  if (easyDays.length) {
    const plain = easyDays.filter((d) => !(shake && d === shakeDay));
    const left = rest - shake;
    const each = Math.min(most, half(left / plain.length));
    easyDays.forEach((d) => {
      const k = plain.indexOf(d);
      if (k < 0) { items.push({ date: d, type: "easy", km: shake, durationMin: null, steps: null, shakeout: true }); return; }
      const km = k === plain.length - 1 ? Math.min(most, r1(left - each * (plain.length - 1))) : each;
      items.push({ date: d, type: "easy", km, durationMin: null, steps: null });
    });
  }
  // Active recovery (`RECOVERY_RUN`): on three run days or fewer, an easy run the day after a quality session with a key session the
  // day after it is short, and its km go to the week's other easy runs as far as they hold them. With more run days the easy runs
  // between key sessions are the week's volume and keep their length.
  const keyOn = (d: ISODate) => d === longDay || thrDays.includes(d);
  const recovery = slots.length > RECOVERY_RUN.maxDays ? [] : items.filter((it) => it.type === "easy" && !it.double && thrDays.includes(addDays(it.date, -1)) && keyOn(addDays(it.date, 1)));
  if (recovery.length) {
    const cap = seed.refs.easyPace ? Math.max(NEXT.easyMinKm, half((RECOVERY_RUN.min * 60) / seed.refs.easyPace)) : RECOVERY_RUN.fallbackKm;
    const others = items.filter((it) => it.type === "easy" && !it.double && !recovery.includes(it));
    for (const r of recovery) {
      if (r.km <= cap) { r.recovery = true; continue; }
      let extra = r1(r.km - cap);
      r.km = cap;
      r.recovery = true;
      for (const o of others) {
        const add = Math.min(extra, Math.max(0, r1(most - o.km)));
        o.km = r1(o.km + add);
        extra = r1(extra - add);
      }
    }
  }
  // Without a ladder to step from (no run in 30 days), the long run takes what no easy run could.
  if (shape.longKm == null && !easyDays.length && rest > 0) items[0].km = half(items[0].km + rest);
  addStrides(items, seed.refs, shape.strides ?? NEXT.stridesPerWeek);
  return items;
}

