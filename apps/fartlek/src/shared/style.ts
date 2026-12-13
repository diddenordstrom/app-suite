/*
 * Training styles (docs/decisions/fartlek-training-styles.md): *what* a week holds, as data. A style is read by one generic
 * distributor, never by code of its own, so a runner's own style is only another object. The governor (governor.ts) decides
 * how much, and no style loosens a guard.
 *
 * Styles have names of their own. A style inspired by a coach's ideas may say so in its description, with a line that
 * Fartlek is not affiliated with or endorsed by them; no book's tables, text or trademarked terms are used.
 *
 * Fartlek's own plan is the first style, read from the constants the engine has used. Since step 4 the distributor
 * (distribute.ts) reads its quality sessions from here; since step 6 a style's knobs are the base of the runner's tuning, and
 * since step 7 each runner has a style (`Settings.style`), put in force with `withStyle` where plans are made (server/repo.ts `tuned`).
 */
import { NEXT, type Thr } from "./nextweek";
import { TUNE, type Tuning } from "./tuning";
import type { IntensityClass } from "./governor";
import type { StyleId } from "./types";

/**
 * One quality session type: its ladder of rungs (one a week, the last repeats) and how hard it is. How much its reps weigh in the
 * quality budget is the governor's (`LOAD_WEIGHT` by intensity class in guards.ts), never the style's.
 */
export interface QualitySession {
  id: string;
  intensity: IntensityClass;
  ladder: readonly Thr[];
}

/**
 * One step of how many quality sessions a week holds, from `minDays` run days. `sessions`: in the order they are placed (the
 * first is the week's main session; the first step is the one-session week, always there). With more than one: `climb`, the order
 * the ladders climb in (one still climbing holds the ones after it on their first rung, and the last resumes from rung `resume`
 * once the others are at the top); `stepDown`, the order they step down in when the week can't hold them (a session not listed
 * never steps down: a step that doesn't fit then gives way to the one below).
 */
export interface QualityStep {
  minDays: number;
  sessions: readonly string[];
  climb?: readonly string[];
  stepDown?: readonly string[];
  resume?: number;
}

export interface Style {
  id: string;
  /** The name shown to the runner (Swedish, the app's language). */
  name: string;
  /** What the style is about, and whose ideas inspired it, if any; shown in its ⓘ. */
  description: string;
  /** The knobs the runner may turn (today the engine's tuning values; the admin overrides apply to them). */
  knobs: Tuning;
  /**
   * The quality session types the style uses, and how many a week holds by run days (the governor's budget decides if they fit);
   * `lighter`: the session of a lighter week (and of the days after a race while the governor gates the ladder). `small`: what a
   * week under the governor's `QUALITY_FROM_KM` gets instead of quality (one of its easy runs as a fartlek, or nothing).
   */
  quality: { sessions: readonly QualitySession[]; steps: readonly QualityStep[]; lighter: Thr; small: "fartlek" | null };
  /**
   * How many build weeks before a lighter one, when form doesn't call for one earlier: `buildWeeks` by default, and the rhythms
   * a runner may pick for a block of their own in "Skapa block" (`options`, build weeks before the lighter one: 3 is 3:1).
   */
  rhythm: { buildWeeks: number; options: readonly number[] };
}

/** Fartlek's own plan: threshold first, undertröskel from five run days, short undertröskel from six, an easy long run. */
export const STYLE_FARTLEK: Style = {
  id: "fartlek",
  name: "Fartlek",
  description: "Tröskel först, undertröskel när veckan bär det, lugna långpass.",
  knobs: TUNE,
  quality: {
    sessions: [
      { id: "threshold", intensity: "hard", ladder: NEXT.ladder },
      { id: "sub", intensity: "controlled", ladder: NEXT.subLadder },
      { id: "short", intensity: "controlled", ladder: NEXT.shortLadder },
    ],
    // docs/decisions/fartlek-second-threshold.md: undertröskel climbs first while threshold stays on 3 × 8, then the short reps,
    // then threshold from its second rung. Over the budget threshold steps down first; in step 3 the second session never does.
    steps: [
      { minDays: 0, sessions: ["threshold"] },
      { minDays: NEXT.secondMinDays, sessions: ["threshold", "sub"], climb: ["sub", "threshold"], stepDown: ["threshold", "sub"], resume: 1 },
      { minDays: NEXT.thirdMinDays, sessions: ["threshold", "sub", "short"], climb: ["sub", "short", "threshold"], stepDown: ["threshold", "short"], resume: 1 },
    ],
    lighter: NEXT.lighterThr,
    small: "fartlek",
  },
  // 4:1 (added 2026-12-13): four build weeks and a lighter one, a five-week block. The ramp spreads the same climb over four weeks,
  // so each step is smaller and form goes a little deeper before the lighter week; the governor's guards hold as in any block.
  rhythm: { buildWeeks: 3, options: [1, 2, 3, 4] },
};

export const STYLES: Record<StyleId, Style> = { fartlek: STYLE_FARTLEK };
export const DEFAULT_STYLE: StyleId = "fartlek";

/** A style by id; Fartlek's for one that doesn't exist (a stored id from a style since removed). */
export const styleById = (id: string | null | undefined): Style => STYLES[id as StyleId] ?? STYLE_FARTLEK;

let active: Style = STYLE_FARTLEK;
/** The style in force: Fartlek's, or the runner's while `withStyle` runs. */
export const activeStyle = (): Style => active;

/** Runs `fn` (synchronously, a plan being made) with this style in force; with its knobs too, use `withTuning`'s `base`. */
export function withStyle<T>(style: Style, fn: () => T): T {
  const prev = active;
  active = style;
  try { return fn(); } finally { active = prev; }
}

/**
 * 4:1 (four build weeks, then a lighter one) suits a runner whose volume is already high and steady (agreed with the owner on
 * 2026-12-13): the last `weeks` run weeks each within `band` of their mean, and that mean at least `minKm`.
 */
export const STEADY_FOR_LONG_RHYTHM = { weeks: 6, band: 0.1, minKm: 40 } as const;

/**
 * The rhythms "Skapa block" offers a runner, as build weeks before the lighter one: the style's, without the ones longer than
 * 3:1 for a careful profile (a profile only tightens), and 4:1 only when the volume is steady (`STEADY_FOR_LONG_RHYTHM`).
 * `weeksKm`: run km of the weeks before, oldest first.
 */
export function rhythmsFor(style: Style, normalProfile: boolean, weeksKm: number[]): number[] {
  const S = STEADY_FOR_LONG_RHYTHM, recent = weeksKm.slice(-S.weeks);
  const mean = recent.length ? recent.reduce((a, b) => a + b, 0) / recent.length : 0;
  const steady = recent.length === S.weeks && mean >= S.minKm && recent.every((k) => Math.abs(k - mean) <= mean * S.band);
  return style.rhythm.options.filter((b) => b <= style.rhythm.buildWeeks || (normalProfile && steady));
}
