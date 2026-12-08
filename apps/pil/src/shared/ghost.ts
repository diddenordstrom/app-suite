import type { CricketGhostSpec, GhostSpec, MatchConfig, MatchPlayer, X01GhostSpec } from "./api";
import { suggestCheckout, type OutRule } from "./checkout";
import { CRICKET_TARGETS, type CricketConfig, type CricketState, marksOf, playCricket } from "./cricket";
import { type Dart, dartScore, MISS } from "./dart";
import type { MatchEvent, PlayerRef } from "./match";
import { playX01, type X01Config, type X01State } from "./x01";

/** The numbers an X01 ghost throws from. */
export type GhostProfile = Pick<X01GhostSpec, "average" | "checkout">;
/** The numbers a Cricket ghost throws from. */
export type CricketGhostProfile = Pick<CricketGhostSpec, "mpr">;

export const isGhost = (p: MatchPlayer): p is { ghost: GhostSpec } => "ghost" in p;

/** The ghost's seat and spec, or null for a match without one. */
export function ghostOf(players: readonly MatchPlayer[]): { index: number; spec: GhostSpec } | null {
  const index = players.findIndex(isGhost);
  return index < 0 ? null : { index, spec: (players[index] as { ghost: GhostSpec }).ghost };
}

/** Engine references for a match's players; the ghost is "ghost". */
export const playerRefs = (players: readonly MatchPlayer[]): PlayerRef[] =>
  players.map((p, i) => ("guest" in p ? { id: `guest:${i}`, guest: true } : "ghost" in p ? { id: "ghost" } : { id: p.playerId }));

// --- seeded randomness -------------------------------------------------------------------------

/** FNV-1a, 32 bit. */
export function hashString(s: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 0x01000193);
  return h >>> 0;
}

/** mulberry32: a small seeded generator returning [0, 1). */
export function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function normal(rng: () => number): number {
  const u = 1 - rng();
  return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * rng());
}

// --- composing a score from three darts --------------------------------------------------------

const BOARD = [20, 1, 18, 4, 13, 6, 10, 15, 2, 17, 3, 19, 7, 16, 8, 11, 14, 9, 12, 5];
const ring = (a: number, b: number): number => {
  const d = Math.abs(BOARD.indexOf(a) - BOARD.indexOf(b));
  return Math.min(d, 20 - d);
};

/** How unlikely a dart is for a player aiming at the 20 and 19 columns: lower is more natural. */
function dartCost(d: Dart): number {
  if (d.multiplier === 0) return 5;
  if (d.segment === 25) return d.multiplier === 2 ? 7 : 5;
  const near = Math.min(ring(d.segment, 20), ring(d.segment, 19));
  const aimed = d.segment === 20 || d.segment === 19;
  return near + (d.multiplier === 3 ? (aimed ? 0 : 2) : d.multiplier === 2 ? 3 : 0);
}

const POOL: Dart[] = [{ ...MISS }];
for (let s = 1; s <= 20; s++) for (const m of [1, 2, 3] as const) POOL.push({ segment: s, multiplier: m });
POOL.push({ segment: 25, multiplier: 1 }, { segment: 25, multiplier: 2 });

let combos: Map<number, Dart[][]> | null = null;

/** For every reachable total, the most natural three-dart combinations (cost within 1 of the best). */
function comboTable(): Map<number, Dart[][]> {
  if (combos) return combos;
  const best = new Map<number, { cost: number; list: { cost: number; darts: Dart[] }[] }>();
  const costs = POOL.map(dartCost);
  for (let i = 0; i < POOL.length; i++)
    for (let j = i; j < POOL.length; j++)
      for (let k = j; k < POOL.length; k++) {
        const sum = dartScore(POOL[i]) + dartScore(POOL[j]) + dartScore(POOL[k]);
        const cost = costs[i] + costs[j] + costs[k];
        const e = best.get(sum) ?? { cost: Infinity, list: [] };
        if (cost > e.cost + 1) continue;
        if (cost < e.cost) {
          e.cost = cost;
          e.list = e.list.filter((x) => x.cost <= cost + 1);
        }
        e.list.push({ cost, darts: [POOL[i], POOL[j], POOL[k]] });
        best.set(sum, e);
      }
  combos = new Map([...best].map(([sum, e]) => [sum, e.list.filter((x) => x.cost <= e.cost + 1).map((x) => x.darts)]));
  return combos;
}

/** Three valid darts summing to exactly `target`; the nearest lower total that three darts can make if it can't. */
function compose(target: number, rng: () => number): Dart[] {
  const table = comboTable();
  let t = target;
  while (!table.has(t)) t--;
  const list = table.get(t)!;
  const darts = list[Math.floor(rng() * list.length)].map((d) => ({ ...d }));
  for (let i = darts.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [darts[i], darts[j]] = [darts[j], darts[i]];
  }
  return darts;
}

// --- the ghost's turn --------------------------------------------------------------------------

/**
 * One whole three-dart turn for the ghost; a checkout turn ends with the finishing dart. Never busts.
 *
 * When the remaining score can be finished in three darts, the whole turn succeeds with chance p x depth:
 * p = profile.checkout for a one-dart finish, p x 0.6 for a two-dart route and p x 0.3 for a three-dart one
 * (a per-turn chance, not per dart). On success it throws the route. On failure it throws the route's setup
 * darts and then aims at the double: each remaining dart is a miss or a single that leaves at least 2
 * (1 under single out), so the turn can't finish or bust.
 *
 * Otherwise the score is drawn from a normal distribution (mean = average, sd = 0.3 x average), clamped
 * to 0-180 and to at most remaining - 2 (remaining - 1 under single out), and three natural darts are
 * composed to that exact total.
 */
export function ghostTurn(remaining: number, out: OutRule, profile: GhostProfile, rng: () => number): Dart[] {
  const floor = out === "single" ? 1 : 2;
  const route = suggestCheckout(remaining, 3, out);
  if (route) {
    const p = profile.checkout * ([1, 0.6, 0.3][route.length - 1] ?? 0.3);
    if (rng() < p) return route;
    const turn = route.slice(0, -1);
    let left = remaining - turn.reduce((n, d) => n + dartScore(d), 0);
    while (turn.length < 3) {
      const aim = suggestCheckout(left, 1, out)?.[0];
      let dart: Dart = { ...MISS };
      if (aim && rng() < 0.4 && left - aim.segment >= floor) dart = { segment: aim.segment, multiplier: 1 };
      turn.push(dart);
      left -= dartScore(dart);
    }
    return turn;
  }
  const mean = profile.average;
  const drawn = Math.round(mean + normal(rng) * 0.3 * mean);
  const target = Math.max(0, Math.min(180, drawn, remaining - floor));
  return compose(target, rng);
}

// --- the Cricket ghost's turn ------------------------------------------------------------------

/** What a Cricket ghost looks at: marks and points per player, as in CricketState. */
export type CricketView = Pick<CricketState, "marks" | "points">;

/** Chance that one dart lands where it was aimed: 1.45 is the mean marks of a hit (0.7 + 2 x 0.15 + 3 x 0.15). */
export const cricketHitChance = (mpr: number): number => Math.max(0.05, Math.min(0.95, mpr / 3 / 1.45));

/** The target the ghost aims at (20 to 15, 25 = bull) given the marks and points as they stand. */
function cricketAim(view: CricketView, me: number): number {
  const mine = view.marks[me];
  const others = view.marks.filter((_, i) => i !== me);
  const open = (t: number) => others.some((m) => m[t] < 3);
  const behind = view.points[me] <= Math.max(...view.points.filter((_, i) => i !== me), 0);
  // Closed here, still open for an opponent, and not ahead: every extra mark is points.
  if (behind) {
    const scoring = CRICKET_TARGETS.find((t) => mine[t] >= 3 && open(t));
    if (scoring !== undefined) return scoring;
  }
  const unclosed = CRICKET_TARGETS.find((t) => mine[t] < 3);
  if (unclosed !== undefined) return unclosed;
  return CRICKET_TARGETS.find(open) ?? CRICKET_TARGETS[0];
}

/** A dart thrown at `aim` for a ghost with hit chance `p`; see cricketGhostTurn for the model. */
function cricketDart(aim: number, p: number, rng: () => number): Dart {
  if (rng() < p) {
    const r = rng();
    if (aim === 25) return { segment: 25, multiplier: r < 0.8 ? 1 : 2 };
    return { segment: aim, multiplier: r < 0.7 ? 1 : r < 0.85 ? 2 : 3 };
  }
  // A miss lands on a neighbouring number, a bull miss on any number.
  if (aim === 25) return { segment: 1 + Math.floor(rng() * 20), multiplier: 1 };
  const at = BOARD.indexOf(aim);
  return { segment: BOARD[(at + (rng() < 0.5 ? 1 : 19)) % 20], multiplier: 1 };
}

/** Applies a dart for player `me` to a copy of the marks and points; true if that wins the leg. */
function cricketApply(view: { marks: Record<number, number>[]; points: number[] }, me: number, d: Dart): boolean {
  const hit = marksOf(d);
  if (hit) {
    const before = view.marks[me][hit.target];
    const after = (view.marks[me][hit.target] = before + hit.marks);
    const extra = Math.max(0, after - 3) - Math.max(0, before - 3);
    if (extra > 0 && view.marks.some((m, i) => i !== me && m[hit.target] < 3)) view.points[me] += extra * hit.target;
  }
  return CRICKET_TARGETS.every((t) => view.marks[me][t] >= 3) && view.points.every((pts) => view.points[me] >= pts);
}

/**
 * One whole Cricket turn for the ghost at seat `ghostIndex`; it stops early when a dart wins the leg.
 *
 * Aim, per dart, from the marks and points as they stand after the darts already thrown this turn:
 * 1. a number the ghost has closed and an opponent still has open, while the ghost is behind or level on
 *    points: the highest such one (every further mark scores);
 * 2. otherwise the highest number it has not closed (20, 19 ... 15, then the bull);
 * 3. with everything closed: the highest number an opponent still has open (20 if none).
 *
 * Hit model: a dart lands on the aim with chance clamp((mpr / 3) / 1.45, 0.05, 0.95), where 1.45 is the mean
 * marks of a hit, so a ghost's marks per round come out near its mpr. A hit is a single 70 %, double 15 %,
 * treble 15 % (the bull: outer 80 %, inner 20 %). A miss lands as a single on one of the two neighbouring
 * numbers on the board (20, 1, 18, 4, 13, 6, 10, 15, 2, 17, 3, 19, 7, 16, 8, 11, 14, 9, 12, 5 around), which
 * is sometimes a mark on another target; a missed bull lands on a random number. The bull gives fewer marks
 * per hit (1.2) than numbers do.
 */
export function cricketGhostTurn(state: CricketView, ghostIndex: number, profile: CricketGhostProfile, rng: () => number): Dart[] {
  const view = { marks: state.marks.map((m) => ({ ...m })), points: [...state.points] };
  const p = cricketHitChance(profile.mpr);
  const darts: Dart[] = [];
  while (darts.length < 3) {
    const dart = cricketDart(cricketAim(view, ghostIndex), p, rng);
    darts.push(dart);
    if (cricketApply(view, ghostIndex, dart)) break;
  }
  return darts;
}

// --- replaying a match with a ghost ------------------------------------------------------------

interface Seated {
  finished: boolean;
  current: { player: number; dartsThrown: number };
  legs: { winner?: number }[];
  legIndex: number;
}

/**
 * Inserts the ghost's turns into `events`. Ghost darts are never stored: the stored list holds only the
 * humans' darts and end-turns, and every replay calls this first. A turn is generated whenever it is the
 * ghost's turn and the match isn't over, seeded by hash(matchId + ":" + ghostTurnIndex), so undoing the
 * human's darts replays identical ghost turns. After a won leg the ghost waits for a stored `endTurn` (the
 * "Next leg" tap) before it starts the next one, so the leg sheet isn't skipped over. Throws if a stored dart
 * lands on the ghost's turn. `turn` gets the state and whether the ghost is starting a fresh leg.
 */
function expandWith<S extends Seated>(
  events: readonly MatchEvent[],
  ghostIndex: number,
  matchId: string,
  play: (events: readonly MatchEvent[]) => S,
  turn: (state: S, freshLeg: boolean, rng: () => number) => Dart[],
): MatchEvent[] {
  const acc: MatchEvent[] = [];
  let turns = 0;
  const fill = (afterWin: boolean) => {
    for (let guard = 0; guard < 1000; guard++) {
      const state = play(acc);
      if (state.finished || state.current.player !== ghostIndex || state.current.dartsThrown !== 0) return;
      const won = state.legs[state.legIndex].winner !== undefined;
      if (won && !afterWin) return;
      const rng = mulberry32(hashString(`${matchId}:${turns++}`));
      for (const dart of turn(state, won, rng)) acc.push({ type: "dart", dart });
    }
    throw new Error("ghost did not hand the turn back");
  };
  fill(false);
  for (const ev of events) {
    const state = play(acc);
    if (ev.type === "dart" && !state.finished && state.current.player === ghostIndex) throw new Error("not your turn: the ghost throws");
    acc.push(ev);
    fill(ev.type === "endTurn");
  }
  return acc;
}

export interface GhostX01Config extends X01Config {
  /** Seat and profile of the ghost, if any. */
  ghost?: { index: number } & GhostProfile;
}

/** The X01 event list with the ghost's turns inserted; see expandWith. */
export function expandGhost(config: GhostX01Config, events: readonly MatchEvent[], matchId: string): MatchEvent[] {
  const ghost = config.ghost;
  if (!ghost) return [...events];
  return expandWith(events, ghost.index, matchId, (evs) => playX01(config, evs), (state, freshLeg, rng) =>
    ghostTurn(freshLeg ? config.start : state.remaining[ghost.index], config.out, ghost, rng),
  );
}

export interface GhostCricketConfig extends CricketConfig {
  ghost?: { index: number } & CricketGhostProfile;
}

/** The Cricket event list with the ghost's turns inserted; see expandWith. */
export function expandCricketGhost(config: GhostCricketConfig, events: readonly MatchEvent[], matchId: string): MatchEvent[] {
  const ghost = config.ghost;
  if (!ghost) return [...events];
  const blank = config.players.map(() => ({ marks: Object.fromEntries(CRICKET_TARGETS.map((t) => [t, 0])) as Record<number, number>, points: 0 }));
  return expandWith(events, ghost.index, matchId, (evs) => playCricket(config, evs), (state, freshLeg, rng) =>
    cricketGhostTurn(freshLeg ? { marks: blank.map((b) => b.marks), points: blank.map((b) => b.points) } : state, ghost.index, ghost, rng),
  );
}

type Stored = Pick<MatchConfig, "id" | "legsToWin" | "players" | "events">;

/** Engine config for a stored X01 match, with the ghost's seat when there is one. */
export function x01ConfigOf(match: Pick<MatchConfig, "game" | "out" | "legsToWin" | "players">): GhostX01Config {
  const g = ghostOf(match.players);
  return {
    start: match.game === "301" ? 301 : 501,
    out: match.out ?? "double",
    legsToWin: match.legsToWin,
    players: playerRefs(match.players),
    // A ghost with no `game` was stored before Cricket had one: it is an X01 ghost.
    ...(g && g.spec.game !== "cricket" ? { ghost: { index: g.index, average: g.spec.average, checkout: g.spec.checkout } } : {}),
  };
}

/** Engine config for a stored Cricket match, with the ghost's seat when there is one. */
export function cricketConfigOf(match: Pick<MatchConfig, "legsToWin" | "players">): GhostCricketConfig {
  const g = ghostOf(match.players);
  return {
    legsToWin: match.legsToWin,
    players: playerRefs(match.players),
    ...(g && g.spec.game === "cricket" ? { ghost: { index: g.index, mpr: g.spec.mpr } } : {}),
  };
}

/** Replays a stored X01 match, ghost turns included. Use this instead of playX01 on stored events. */
export function replayX01(match: Stored & Pick<MatchConfig, "game" | "out">): X01State {
  const config = x01ConfigOf(match);
  return playX01(config, expandGhost(config, match.events, match.id));
}

/** Replays a stored Cricket match, ghost turns included. Use this instead of playCricket on stored events. */
export function replayCricket(match: Stored): CricketState {
  const config = cricketConfigOf(match);
  return playCricket(config, expandCricketGhost(config, match.events, match.id));
}
