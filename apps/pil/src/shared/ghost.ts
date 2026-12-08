import type { GhostSpec, MatchConfig, MatchPlayer } from "./api";
import { suggestCheckout, type OutRule } from "./checkout";
import { type Dart, dartScore, MISS } from "./dart";
import type { MatchEvent, PlayerRef } from "./match";
import { playX01, type X01Config, type X01State } from "./x01";

/** The numbers a ghost throws from. */
export type GhostProfile = Pick<GhostSpec, "average" | "checkout">;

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

// --- replaying a match with a ghost ------------------------------------------------------------

export interface GhostX01Config extends X01Config {
  /** Seat and profile of the ghost, if any. */
  ghost?: { index: number } & GhostProfile;
}

/**
 * The event list with the ghost's turns inserted. Ghost darts are never stored: the stored list holds only
 * the human's darts and end-turns, and every replay calls this first. A turn is generated whenever it is the
 * ghost's turn and the match isn't over, seeded by hash(matchId + ":" + ghostTurnIndex), so undoing the human's
 * darts replays identical ghost turns. After a won leg the ghost waits for a stored `endTurn` (the "Next leg"
 * tap) before it starts the next one, so the leg sheet isn't skipped over. Throws if a stored dart lands on
 * the ghost's turn.
 */
export function expandGhost(config: GhostX01Config, events: readonly MatchEvent[], matchId: string): MatchEvent[] {
  const ghost = config.ghost;
  if (!ghost) return [...events];
  const acc: MatchEvent[] = [];
  let turns = 0;
  const fill = (afterWin: boolean) => {
    for (let guard = 0; guard < 1000; guard++) {
      const state = playX01(config, acc);
      if (state.finished || state.current.player !== ghost.index || state.current.dartsThrown !== 0) return;
      const last = state.legs[state.legIndex];
      if (last.winner !== undefined && !afterWin) return;
      const out = config.out;
      const rng = mulberry32(hashString(`${matchId}:${turns++}`));
      const startOfLeg = last.winner !== undefined ? config.start : state.remaining[ghost.index];
      for (const dart of ghostTurn(startOfLeg, out, ghost, rng)) acc.push({ type: "dart", dart });
    }
    throw new Error("ghost did not hand the turn back");
  };
  fill(false);
  for (const ev of events) {
    const state = playX01(config, acc);
    if (ev.type === "dart" && !state.finished && state.current.player === ghost.index)
      throw new Error("not your turn: the ghost throws");
    acc.push(ev);
    fill(ev.type === "endTurn");
  }
  return acc;
}

/** Engine config for a stored match, with the ghost's seat when there is one. */
export function x01ConfigOf(match: Pick<MatchConfig, "game" | "out" | "legsToWin" | "players">): GhostX01Config {
  const g = ghostOf(match.players);
  return {
    start: match.game === "301" ? 301 : 501,
    out: match.out ?? "double",
    legsToWin: match.legsToWin,
    players: playerRefs(match.players),
    ...(g ? { ghost: { index: g.index, average: g.spec.average, checkout: g.spec.checkout } } : {}),
  };
}

/** Replays a stored X01 match, ghost turns included. Use this instead of playX01 on stored events. */
export function replayX01(match: Pick<MatchConfig, "id" | "game" | "out" | "legsToWin" | "players" | "events">): X01State {
  const config = x01ConfigOf(match);
  return playX01(config, expandGhost(config, match.events, match.id));
}

