/*
 * The distributor (docs/decisions/fartlek-training-styles.md): spends a week's budget the way a training style says. One generic
 * reading of a style's data, never code per style; the governor (governor.ts) gives the budget and clips what comes out.
 *
 * Step 3 moved the style's part of the long run here, step 4 the choice of quality sessions. Both read Fartlek's style
 * (`STYLE_FARTLEK`) and its knobs; the race phase's blueprints and the long-run track are still Fartlek's own code.
 */
import { longFor, longRun, NEXT, qualityCapKm, type Shape as WeekShape, type Thr, type WeekSeed } from "./nextweek";
import type { StepRefs } from "./steps";
import { blueprintById, blueprintTag, compileSlot, type BlueprintId, type PhaseSlot, type PhaseWeek } from "./blueprints";
import { RACE_PHASE } from "./racephase";
import { STYLE_FARTLEK, type QualityStep, type Style } from "./style";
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
/** The main session's next rung, climbed: a one-session week takes it whether or not the budget then steps it down. */
function takeMain(style: Style, p: Progress): Thr {
  const id = style.quality.steps[0].sessions[0];
  const at = (p.base[id] ?? 0) + (p.next[id] ?? 0);
  p.next[id] = (p.next[id] ?? 0) + 1;
  return ladderRung(style, id, at);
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
  const cap = qualityCapKm(km, refs, step.sessions.length) + 0.05;
  const work = () => step.sessions.reduce((s, id) => {
    const r = ladderRung(style, id, at[id]);
    return s + (r.reps * r.min * 60 * sessionOf(style, id).weight) / pace;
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
  /** The week's km for the quality sessions: what a key-sessions week would have been. */
  fullKm: number;
  runDays: number;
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
export function qualityWeek(c: QualityCtx, p: Progress): { thr: Thr[]; sub: Thr | null; short: Thr | null; phased?: WeekShape["phase"] } {
  const style = c.style ?? STYLE_FARTLEK;
  const { seed, v } = c;
  if (c.gate.gated) return { thr: c.gate.short ? [{ ...style.quality.lighter }] : [], sub: null, short: null };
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
    const lSlot = slot(c.phase.long), qSlot = slot(c.phase.quality);
    const hold = seed.phase.injury;
    const l = lSlot && c.longKm != null ? compileSlot(lSlot, stepOf, { ...ctx, longKm: c.longKm }, hold) : null;
    const q = qSlot ? compileSlot(qSlot, stepOf, ctx, hold) : null;
    const phased = { long: l ? item(l) : null, quality: q ? [{ ...item(q), ...(qSlot?.day ? { date: qSlot.day } : {}) }] : [] };
    // A quality session of the phase takes the threshold session's place, the ladder stays as a third from `highKm` a week.
    const third = v.role === "build" && c.fullKm >= RACE_PHASE.highKm && c.runDays >= NEXT.secondMinDays;
    const thr = q || (!qSlot && !c.phase.quality) ? (third ? [takeMain(style, p)] : []) : v.lighter ? [{ ...style.quality.lighter }] : [takeMain(style, p)];
    return { thr, sub: null, short: null, phased };
  }
  if (v.role === "race") return { thr: [{ ...RACE_SHARPEN }], sub: null, short: null };
  if (v.lighter) return { thr: [{ ...style.quality.lighter }], sub: null, short: null };
  // The step with the most sessions the run days allow and the week holds; else the main ladder alone.
  const steps = style.quality.steps.filter((s) => s.sessions.length > 1 && c.runDays >= s.minDays).sort((a, b) => b.minDays - a.minDays);
  for (const step of steps) {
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
    const [main, ...more] = step.sessions.map((id) => ladderRung(style, id, at[id]));
    return { thr: [main], sub: more[0] ?? null, short: more[1] ?? null };
  }
  return { thr: [takeMain(style, p)], sub: null, short: null };
}
