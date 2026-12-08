import { type Dart, isValidDart } from "./dart";
import { legStarter, type LegsToWin, type MatchEvent, type PlayerRef } from "./match";

export interface CricketConfig {
  legsToWin: LegsToWin;
  players: PlayerRef[];
}

/** Display order; 25 is the bull. */
export const CRICKET_TARGETS = [20, 19, 18, 17, 16, 15, 25] as const;

export interface CricketTurn {
  player: number;
  darts: Dart[];
  /** Every mark that landed on a target, scoring ones included. */
  marks: number;
  points: number;
  win: boolean;
}

export interface CricketLeg {
  starter: number;
  turns: CricketTurn[];
  /** Player index. */
  winner?: number;
}

export interface CricketState {
  legs: CricketLeg[];
  /** Index of the current (or just-won) leg. */
  legIndex: number;
  /** Per player, per target: raw marks in the current leg (may exceed 3; the UI caps). */
  marks: Record<number, number>[];
  points: number[];
  /** Targets every player has closed, in display order. */
  closedByAll: number[];
  legsWon: number[];
  current: { player: number; dartsThrown: number };
  currentTurnDarts: Dart[];
  matchWinner?: number;
  finished: boolean;
  /** Marks per round (3 darts) over the match; 0 without darts. */
  mpr: number[];
  lastTurn?: CricketTurn;
}

/** The target a dart hits and how many marks it gives, or null for 1–14 and misses. */
export function marksOf(d: Dart): { target: number; marks: number } | null {
  if (d.multiplier === 0 || !(CRICKET_TARGETS as readonly number[]).includes(d.segment)) return null;
  return { target: d.segment, marks: d.multiplier };
}

/** Replays the whole event list; undo is `playCricket(config, undo(events))`. */
export function playCricket(config: CricketConfig, events: readonly MatchEvent[]): CricketState {
  const n = config.players.length;
  const legs: CricketLeg[] = [{ starter: legStarter(0, n), turns: [] }];
  const legsWon = config.players.map(() => 0);
  const fresh = () => config.players.map(() => Object.fromEntries(CRICKET_TARGETS.map((t) => [t, 0])) as Record<number, number>);
  let marks = fresh();
  let points = config.players.map(() => 0);
  const thrown = points.map(() => 0);
  const totalMarks = points.map(() => 0);
  let player = legs[0].starter;
  let darts: Dart[] = [];
  let turnMarks = 0;
  let turnPoints = 0;
  let matchWinner: number | undefined;

  const leg = () => legs[legs.length - 1];
  const endTurn = (win: boolean) => {
    leg().turns.push({ player, darts, marks: turnMarks, points: turnPoints, win });
    darts = [];
    turnMarks = turnPoints = 0;
    player = (player + 1) % n;
  };

  for (const ev of events) {
    if (matchWinner !== undefined) break;
    if (ev.type === "endTurn") {
      // Between legs there is no turn to pass.
      if (leg().winner === undefined) endTurn(false);
      continue;
    }
    if (!isValidDart(ev.dart)) throw new Error(`Invalid dart: ${JSON.stringify(ev.dart)}`);
    if (leg().winner !== undefined) {
      legs.push({ starter: legStarter(legs.length, n), turns: [] });
      marks = fresh();
      points = points.map(() => 0);
      player = leg().starter;
    }
    darts.push(ev.dart);
    thrown[player]++;
    const hit = marksOf(ev.dart);
    if (hit) {
      const before = marks[player][hit.target];
      const after = (marks[player][hit.target] = before + hit.marks);
      const extra = Math.max(0, after - 3) - Math.max(0, before - 3);
      // Extra marks only score while some opponent still has the number open.
      if (extra > 0 && marks.some((m, i) => i !== player && m[hit.target] < 3)) {
        points[player] += extra * hit.target;
        turnPoints += extra * hit.target;
      }
      turnMarks += hit.marks;
      totalMarks[player] += hit.marks;
    }
    if (CRICKET_TARGETS.every((t) => marks[player][t] >= 3) && points.every((p) => points[player] >= p)) {
      leg().winner = player;
      if (++legsWon[player] >= config.legsToWin) matchWinner = player;
      endTurn(true);
      if (matchWinner === undefined) player = legStarter(legs.length, n); // next leg's starter
    } else if (darts.length === 3) endTurn(false);
  }

  const allTurns = legs.flatMap((l) => l.turns);
  return {
    legs,
    legIndex: legs.length - 1,
    marks,
    points,
    closedByAll: CRICKET_TARGETS.filter((t) => marks.every((m) => m[t] >= 3)),
    legsWon,
    current: { player, dartsThrown: darts.length },
    currentTurnDarts: darts,
    matchWinner,
    finished: matchWinner !== undefined,
    mpr: thrown.map((d, i) => (d ? (totalMarks[i] / d) * 3 : 0)),
    lastTurn: allTurns[allTurns.length - 1],
  };
}
