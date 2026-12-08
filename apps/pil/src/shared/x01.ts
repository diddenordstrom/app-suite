import { type Dart, dartScore, isDouble, isTreble, isValidDart } from "./dart";
import { legStarter, type LegsToWin, type MatchEvent, type PlayerRef } from "./match";

export interface X01Config {
  start: 501 | 301;
  out: "single" | "double" | "master";
  legsToWin: LegsToWin;
  players: PlayerRef[];
}

export interface X01Turn {
  player: number;
  darts: Dart[];
  /** Points taken off; 0 on a bust. */
  scored: number;
  bust: boolean;
  startRemaining: number;
  checkout: boolean;
}

export interface X01Leg {
  starter: number;
  turns: X01Turn[];
  /** Player index. */
  winner?: number;
}

export interface X01State {
  legs: X01Leg[];
  /** Index of the current (or just-won) leg. */
  legIndex: number;
  remaining: number[];
  legsWon: number[];
  current: { player: number; dartsThrown: number };
  currentTurnDarts: Dart[];
  matchWinner?: number;
  finished: boolean;
  /** 3-dart average per player over the match; 0 without darts. */
  average: number[];
  lastTurn?: X01Turn;
}

/** Whether a dart that takes the score to exactly zero is an allowed finish. */
function validFinish(out: X01Config["out"], d: Dart): boolean {
  if (out === "single") return true;
  return isDouble(d) || (out === "master" && isTreble(d));
}

/** Replays the whole event list; undo is `playX01(config, undo(events))`. */
export function playX01(config: X01Config, events: readonly MatchEvent[]): X01State {
  const n = config.players.length;
  const legs: X01Leg[] = [{ starter: legStarter(0, n), turns: [] }];
  const legsWon = config.players.map(() => 0);
  let remaining: number[] = config.players.map(() => config.start);
  let player = legs[0].starter;
  let darts: Dart[] = [];
  let startRemaining: number = config.start;
  let matchWinner: number | undefined;

  const leg = () => legs[legs.length - 1];
  const endTurn = (bust: boolean, checkout: boolean) => {
    const scored = bust ? 0 : startRemaining - remaining[player];
    leg().turns.push({ player, darts, scored, bust, startRemaining, checkout });
    darts = [];
    player = (player + 1) % n;
    startRemaining = remaining[player];
  };

  for (const ev of events) {
    if (matchWinner !== undefined) break;
    if (ev.type === "endTurn") {
      // Between legs there is no turn to pass.
      if (leg().winner === undefined) endTurn(false, false);
      continue;
    }
    if (!isValidDart(ev.dart)) throw new Error(`Invalid dart: ${JSON.stringify(ev.dart)}`);
    if (leg().winner !== undefined) {
      legs.push({ starter: legStarter(legs.length, n), turns: [] });
      remaining = remaining.map(() => config.start);
      player = leg().starter;
      startRemaining = config.start;
    }
    darts.push(ev.dart);
    const left = remaining[player] - dartScore(ev.dart);
    if (left < 0 || (left === 1 && config.out !== "single") || (left === 0 && !validFinish(config.out, ev.dart))) {
      remaining[player] = startRemaining;
      endTurn(true, false);
    } else {
      remaining[player] = left;
      if (left === 0) {
        leg().winner = player;
        if (++legsWon[player] >= config.legsToWin) matchWinner = player;
        endTurn(false, true);
        if (matchWinner === undefined) player = legStarter(legs.length, n); // next leg's starter
      } else if (darts.length === 3) endTurn(false, false);
    }
  }

  const thrown = config.players.map(() => 0);
  const points = config.players.map(() => 0);
  for (const t of legs.flatMap((l) => l.turns)) {
    thrown[t.player] += t.darts.length;
    points[t.player] += t.scored;
  }
  const allTurns = legs.flatMap((l) => l.turns);
  return {
    legs,
    legIndex: legs.length - 1,
    remaining,
    legsWon,
    current: { player, dartsThrown: darts.length },
    currentTurnDarts: darts,
    matchWinner,
    finished: matchWinner !== undefined,
    average: thrown.map((d, i) => (d ? (points[i] / d) * 3 : 0)),
    lastTurn: allTurns[allTurns.length - 1],
  };
}
