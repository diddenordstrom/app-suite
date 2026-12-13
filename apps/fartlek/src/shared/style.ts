/*
 * Training styles (docs/decisions/fartlek-training-styles.md): *what* a week holds, as data. A style is read by one generic
 * distributor, never by code of its own, so a runner's own style is only another object. The governor (governor.ts) decides
 * how much, and no style loosens a guard.
 *
 * Styles have names of their own. A style inspired by a coach's ideas may say so in its description, with a line that
 * Fartlek is not affiliated with or endorsed by them; no book's tables, text or trademarked terms are used.
 *
 * Step 1 of the refactor: the shape, and Fartlek's own plan as the first style, read from the constants the engine uses.
 * The engine doesn't read styles yet.
 */
import { NEXT, type Thr } from "./nextweek";
import { TUNE, type Tuning } from "./tuning";
import type { IntensityClass } from "./governor";

/** One quality session type: its ladder of rungs (one a week, the last repeats) and how hard it is. */
export interface QualitySession {
  id: string;
  intensity: IntensityClass;
  ladder: readonly Thr[];
}

/** One step of how many quality sessions a week holds: from `minDays` run days, the sessions it adds. */
export interface QualityStep {
  minDays: number;
  sessions: readonly string[];
}

export interface Style {
  id: string;
  /** The name shown to the runner (Swedish, the app's language). */
  name: string;
  /** What the style is about, and whose ideas inspired it, if any; shown in its ⓘ. */
  description: string;
  /** The knobs the runner may turn (today the engine's tuning values; the admin overrides apply to them). */
  knobs: Tuning;
  /** The quality session types the style uses, and how many a week holds by run days (the governor's budget decides if they fit). */
  quality: { sessions: readonly QualitySession[]; steps: readonly QualityStep[]; lighter: Thr };
  /** How many build weeks before a lighter one, when form doesn't call for one earlier. */
  rhythm: { buildWeeks: number };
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
    steps: [
      { minDays: 0, sessions: ["threshold"] },
      { minDays: NEXT.secondMinDays, sessions: ["threshold", "sub"] },
      { minDays: NEXT.thirdMinDays, sessions: ["threshold", "sub", "short"] },
    ],
    lighter: NEXT.lighterThr,
  },
  rhythm: { buildWeeks: 3 },
};

export const STYLES: Record<string, Style> = { fartlek: STYLE_FARTLEK };
export const DEFAULT_STYLE = STYLE_FARTLEK.id;
