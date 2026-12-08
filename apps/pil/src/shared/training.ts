import { BOGEY_3DART, isFinishable } from "./checkout";
import { type Dart, dartScore, isDouble, isValidDart } from "./dart";
import { hashString, mulberry32 } from "./ghost";
import type { MatchEvent } from "./match";

/**
 * Training modes. Like x01.ts, each mode is a pure replay of a MatchEvent list: `playTraining(config, events)`.
 * Undo is `playTraining(config, undo(events))` with match.ts's undo(). Events after the session has finished
 * are ignored. A dart outside the board throws.
 */

export type TrainingMode = "clock" | "bobs27" | "checkout";
export const TRAINING_MODES: readonly TrainingMode[] = ["clock", "bobs27", "checkout"];

export type ClockRing = "single" | "double" | "treble";
export type CheckoutRange = "41-100" | "61-121" | "2-170" | { fixed: number };
export type DartsPerAttempt = 3 | 9;

/** The options a session is stored with (the part of the config that is not the seed). */
export interface ClockOptions {
  ring: ClockRing;
}
export type Bobs27Options = Record<string, never>;
export interface CheckoutOptions {
  range: CheckoutRange;
  dartsPerAttempt: DartsPerAttempt;
}
export type TrainingOptions = ClockOptions | Bobs27Options | CheckoutOptions;

export type TrainingConfig =
  | ({ mode: "clock" } & ClockOptions)
  /** Always 3 darts per round, rounds 1-20 on D1-D20, round 21 on the inner bull. */
  | { mode: "bobs27" }
  /** `seed` is the session id: the targets are a pure function of it. */
  | ({ mode: "checkout"; seed: string } & CheckoutOptions);

export const CHECKOUT_ATTEMPTS = 10;
export const BOBS27_START = 27;
/** 27 + 3 x 2 x (1 + ... + 20) + 3 x 50. */
export const BOBS27_MAX = 1437;
export const CLOCK_TARGETS = 21;

/** Shape shared by all modes, for lists and personal bests. */
export interface TrainingBase {
  mode: TrainingMode;
  finished: boolean;
  /** clock: darts used; bobs27: points; checkout: successful attempts. */
  score: number;
  better: "lower" | "higher";
}

// --- Runt klockan ------------------------------------------------------------------------------

export interface ClockState extends TrainingBase {
  mode: "clock";
  better: "lower";
  /** Index of the current target: 0-19 is the number 1-20, 20 is the bull; 21 once finished. */
  target: number;
  /** Hits per target (0 or 1: a hit moves on). */
  hits: number[];
  /** Darts thrown at each target, hit included. */
  dartsPerTarget: number[];
  darts: number;
}

/**
 * Whether `dart` counts for target index `t` (0-19 = number t + 1, 20 = bull). Single: any hit on the number
 * (single, double or treble); the bull takes the outer or inner bull. Double / treble: only that ring; the
 * bull then takes the inner bull only.
 */
export function clockHit(ring: ClockRing, t: number, dart: Dart): boolean {
  if (t === 20) return dart.segment === 25 && (ring === "single" ? dart.multiplier >= 1 : dart.multiplier === 2);
  if (dart.segment !== t + 1) return false;
  return ring === "single" ? dart.multiplier >= 1 : dart.multiplier === (ring === "double" ? 2 : 3);
}

/** Targets 1-20 then the bull, in order, no skipping ahead. The session ends when the bull is hit; fewer darts is better. */
function playClock(config: ClockOptions, events: readonly MatchEvent[]): ClockState {
  let target = 0;
  let darts = 0;
  const hits = Array<number>(CLOCK_TARGETS).fill(0);
  const dartsPerTarget = Array<number>(CLOCK_TARGETS).fill(0);
  for (const ev of events) {
    if (target >= CLOCK_TARGETS) break;
    if (ev.type === "endTurn") continue; // no turns in this mode
    if (!isValidDart(ev.dart)) throw new Error(`Invalid dart: ${JSON.stringify(ev.dart)}`);
    darts++;
    dartsPerTarget[target]++;
    if (clockHit(config.ring, target, ev.dart)) hits[target++] = 1;
  }
  const finished = target >= CLOCK_TARGETS;
  return { mode: "clock", finished, score: darts, better: "lower", target, hits, dartsPerTarget, darts };
}

// --- Bob's 27 ----------------------------------------------------------------------------------

export interface Bobs27Round {
  /** 1-20 for D1-D20, 25 for the inner bull (round 21). */
  target: number;
  /** Darts actually thrown (an endTurn leaves the rest as misses). */
  thrown: number;
  hits: number;
  /** Points added or subtracted for the round. */
  delta: number;
}

export interface Bobs27State extends TrainingBase {
  mode: "bobs27";
  better: "higher";
  score: number;
  /** The round being played, 1-21; the last round once the session is over. */
  round: number;
  /** Completed rounds. */
  rounds: Bobs27Round[];
  hitsPerRound: number[];
  /** Score reached zero or below after a round. */
  out: boolean;
  /** Darts thrown in the current round. */
  dartsInRound: number;
  /** Doubles hit and darts counted (3 per completed round: skipped darts are misses). */
  doublesHit: number;
  doublesDarts: number;
  roundsWithHit: number;
  /** The highest double hit (1-20, 25 for the bull), or null. */
  bestDouble: number | null;
}

/**
 * Round n (1-20) aims at D n, round 21 at the inner bull; 3 darts per round, an endTurn ends a round early
 * (the rest are misses). Each hit adds 2 x n (bull: 50); a round without a hit subtracts 2 x n (bull: 50).
 * Zero or below after a round ends the session (out). The session is finished after round 21 or when out;
 * higher is better.
 */
function playBobs27(events: readonly MatchEvent[]): Bobs27State {
  let score = BOBS27_START;
  const rounds: Bobs27Round[] = [];
  let thrown = 0;
  let hits = 0;
  let out = false;
  const roundTarget = (i: number) => (i === 20 ? 25 : i + 1);
  const close = () => {
    const target = roundTarget(rounds.length);
    const value = target === 25 ? 50 : 2 * target;
    const delta = hits ? hits * value : -value;
    score += delta;
    rounds.push({ target, thrown, hits, delta });
    thrown = 0;
    hits = 0;
    if (score <= 0) out = true;
  };
  const over = () => out || rounds.length >= 21;
  for (const ev of events) {
    if (over()) break;
    if (ev.type === "endTurn") {
      close();
      continue;
    }
    if (!isValidDart(ev.dart)) throw new Error(`Invalid dart: ${JSON.stringify(ev.dart)}`);
    thrown++;
    const target = roundTarget(rounds.length);
    if (ev.dart.segment === target && ev.dart.multiplier === 2) hits++;
    if (thrown === 3) close();
  }
  const finished = over();
  const hitsPerRound = rounds.map((r) => r.hits);
  const done = rounds.filter((r) => r.hits > 0);
  return {
    mode: "bobs27",
    finished,
    score,
    better: "higher",
    round: Math.min(rounds.length + 1, 21),
    rounds,
    hitsPerRound,
    out,
    dartsInRound: thrown,
    doublesHit: hitsPerRound.reduce((a, b) => a + b, 0),
    doublesDarts: rounds.length * 3,
    roundsWithHit: done.length,
    bestDouble: done.length ? Math.max(...done.map((r) => r.target)) : null,
  };
}

// --- Utgångsträning ----------------------------------------------------------------------------

/** Scores that can't be finished in three darts with a double out; never used as a target. */
const BOGEYS: ReadonlySet<number> = new Set(BOGEY_3DART);

/** A fixed target must be a score a double out can finish in three darts: 2-170 without the bogey numbers. */
export const isValidFixedTarget = (n: unknown): n is number =>
  typeof n === "number" && Number.isInteger(n) && n >= 2 && n <= 170 && !BOGEYS.has(n) && isFinishable(n, 3, "double");

export function checkoutRangeBounds(range: CheckoutRange): [number, number] {
  if (typeof range === "object") return [range.fixed, range.fixed];
  const [lo, hi] = range.split("-").map(Number);
  return [lo, hi];
}

/**
 * The ten targets of a session: a pure function of the seed (the session id) via mulberry32(hashString(seed)).
 * Drawn from the range without the 3-dart bogey numbers (so for 3 darts always finishable in 3; with 9 darts
 * the same pool), never the same number twice in a row when the pool has more than one. `fixed` repeats one
 * number and throws if it is not a valid finish.
 */
export function checkoutTargets(config: Pick<CheckoutOptions, "range"> & { seed: string }): number[] {
  if (typeof config.range === "object") {
    if (!isValidFixedTarget(config.range.fixed)) throw new Error(`Invalid fixed target: ${config.range.fixed}`);
    return Array<number>(CHECKOUT_ATTEMPTS).fill(config.range.fixed);
  }
  if (!["41-100", "61-121", "2-170"].includes(config.range)) throw new Error(`Invalid range: ${String(config.range)}`);
  const [lo, hi] = checkoutRangeBounds(config.range);
  const pool: number[] = [];
  for (let n = lo; n <= hi; n++) if (!BOGEYS.has(n)) pool.push(n);
  const rng = mulberry32(hashString(config.seed));
  const targets: number[] = [];
  for (let i = 0; i < CHECKOUT_ATTEMPTS; i++) {
    let n = pool[Math.floor(rng() * pool.length)];
    if (n === targets[i - 1] && pool.length > 1) n = pool[(pool.indexOf(n) + 1) % pool.length];
    targets.push(n);
  }
  return targets;
}

export interface CheckoutAttempt {
  target: number;
  /** Darts actually thrown (darts lost to a bust are not counted). */
  darts: number;
  success: boolean;
}

export interface CheckoutState extends TrainingBase {
  mode: "checkout";
  better: "higher";
  /** Successful attempts. */
  score: number;
  successes: number;
  /** All ten targets, from the seed. */
  targets: number[];
  /** Completed attempts. */
  attempts: CheckoutAttempt[];
  /** The attempt being played (null when finished). */
  current: { index: number; target: number; remaining: number; dartsLeft: number; dartsLeftInRound: number } | null;
  /** Input for suggestCheckout in the UI; null when finished. */
  suggestion: { remaining: number; dartsLeft: 1 | 2 | 3 } | null;
}

/**
 * 10 attempts, double out always (inner bull is a double). A round is 3 darts. A bust (below 0, exactly 1, or
 * zero without a double) resets the score to its value at the start of that round and loses the rest of the
 * round; with 9 darts the attempt goes on with the next round of 3. An attempt ends on checkout (success),
 * when its darts are used, or on an endTurn ("Hoppa över": give up this attempt). Score = successes.
 */
function playCheckout(config: CheckoutOptions & { seed: string }, events: readonly MatchEvent[]): CheckoutState {
  const targets = checkoutTargets(config);
  const attempts: CheckoutAttempt[] = [];
  let remaining = targets[0];
  let roundStart = remaining;
  let inRound = 0;
  let dartsLeft = config.dartsPerAttempt;
  let thrown = 0;
  const end = (success: boolean) => {
    attempts.push({ target: targets[attempts.length], darts: thrown, success });
    const next = targets[attempts.length];
    remaining = roundStart = next ?? 0;
    inRound = thrown = 0;
    dartsLeft = config.dartsPerAttempt;
  };
  for (const ev of events) {
    if (attempts.length >= CHECKOUT_ATTEMPTS) break;
    if (ev.type === "endTurn") {
      end(false);
      continue;
    }
    if (!isValidDart(ev.dart)) throw new Error(`Invalid dart: ${JSON.stringify(ev.dart)}`);
    thrown++;
    inRound++;
    dartsLeft--;
    const left = remaining - dartScore(ev.dart);
    if (left < 0 || left === 1 || (left === 0 && !isDouble(ev.dart))) {
      remaining = roundStart;
      dartsLeft -= 3 - inRound;
      inRound = 0;
    } else if (left === 0) {
      end(true);
      continue;
    } else {
      remaining = left;
      if (inRound === 3) {
        roundStart = remaining;
        inRound = 0;
      }
    }
    if (dartsLeft <= 0) end(false);
  }
  const finished = attempts.length >= CHECKOUT_ATTEMPTS;
  const successes = attempts.filter((a) => a.success).length;
  const inRoundLeft = Math.min(3 - inRound, dartsLeft);
  return {
    mode: "checkout",
    finished,
    score: successes,
    better: "higher",
    successes,
    targets,
    attempts,
    current: finished
      ? null
      : { index: attempts.length, target: targets[attempts.length], remaining, dartsLeft, dartsLeftInRound: inRoundLeft },
    suggestion: finished ? null : { remaining, dartsLeft: inRoundLeft as 1 | 2 | 3 },
  };
}

// --- common entry point ------------------------------------------------------------------------

export type TrainingState = ClockState | Bobs27State | CheckoutState;

export function playTraining(config: TrainingConfig & { mode: "clock" }, events: readonly MatchEvent[]): ClockState;
export function playTraining(config: TrainingConfig & { mode: "bobs27" }, events: readonly MatchEvent[]): Bobs27State;
export function playTraining(config: TrainingConfig & { mode: "checkout" }, events: readonly MatchEvent[]): CheckoutState;
export function playTraining(config: TrainingConfig, events: readonly MatchEvent[]): TrainingState;
export function playTraining(config: TrainingConfig, events: readonly MatchEvent[]): TrainingState {
  switch (config.mode) {
    case "clock":
      return playClock(config, events);
    case "bobs27":
      return playBobs27(events);
    case "checkout":
      return playCheckout(config, events);
  }
}

/** The engine config for a stored session; `seed` is the session id. */
export function trainingConfig(mode: TrainingMode, options: TrainingOptions, seed: string): TrainingConfig {
  if (mode === "clock") return { mode, ring: (options as ClockOptions).ring };
  if (mode === "bobs27") return { mode };
  const o = options as CheckoutOptions;
  return { mode, range: o.range, dartsPerAttempt: o.dartsPerAttempt, seed };
}

// --- personal bests and summaries --------------------------------------------------------------

/** A stored session as far as bests and summaries care. */
export interface TrainingSession {
  playerId: string;
  mode: TrainingMode;
  options: TrainingOptions;
  startedAt: number;
  finishedAt: number | null;
  score: number | null;
}

/** Bests are kept per mode and option: clock per ring, checkout per range and darts per attempt, bobs27 alone. */
export function optionKey(mode: TrainingMode, options: TrainingOptions): string {
  if (mode === "clock") return `clock:${(options as ClockOptions).ring}`;
  if (mode === "bobs27") return "bobs27";
  const { range, dartsPerAttempt } = options as CheckoutOptions;
  return `checkout:${typeof range === "object" ? `fixed-${range.fixed}` : range}:${dartsPerAttempt}`;
}

export const betterOf = (mode: TrainingMode): "lower" | "higher" => (mode === "clock" ? "lower" : "higher");

const isScored = (s: TrainingSession): s is TrainingSession & { finishedAt: number; score: number } =>
  s.finishedAt !== null && s.score !== null;

/** The best finished score of the player in this mode with these options, or null. Unfinished sessions never count. */
export function trainingBest(
  sessions: readonly TrainingSession[],
  playerId: string,
  mode: TrainingMode,
  options: TrainingOptions,
): number | null {
  const key = optionKey(mode, options);
  const scores = sessions
    .filter((s) => s.playerId === playerId && s.mode === mode && isScored(s) && optionKey(s.mode, s.options) === key)
    .map((s) => s.score as number);
  if (!scores.length) return null;
  return betterOf(mode) === "lower" ? Math.min(...scores) : Math.max(...scores);
}

export interface TrainingSummaryRow {
  mode: TrainingMode;
  key: string;
  options: TrainingOptions;
  /** Finished sessions in the period. */
  sessions: number;
  /** Score of the most recently finished session in the period. */
  last: number;
  /** Best score in the period. */
  best: number;
}

/** Per mode and option: finished sessions of the player with finishedAt inside the period (from inclusive, to exclusive). */
export function trainingSummary(
  sessions: readonly TrainingSession[],
  playerId: string,
  period: { from?: number; to?: number } = {},
): TrainingSummaryRow[] {
  const rows = new Map<string, TrainingSummaryRow & { at: number }>();
  for (const s of sessions) {
    if (s.playerId !== playerId || !isScored(s)) continue;
    if ((period.from !== undefined && s.finishedAt < period.from) || (period.to !== undefined && s.finishedAt >= period.to)) continue;
    const key = optionKey(s.mode, s.options);
    const r = rows.get(key);
    if (!r) {
      rows.set(key, { mode: s.mode, key, options: s.options, sessions: 1, last: s.score, best: s.score, at: s.finishedAt });
      continue;
    }
    r.sessions++;
    if (s.finishedAt >= r.at) [r.last, r.at] = [s.score, s.finishedAt];
    r.best = betterOf(s.mode) === "lower" ? Math.min(r.best, s.score) : Math.max(r.best, s.score);
  }
  return [...rows.values()].map((r) => ({ mode: r.mode, key: r.key, options: r.options, sessions: r.sessions, last: r.last, best: r.best })).sort((a, b) => a.key.localeCompare(b.key));
}
