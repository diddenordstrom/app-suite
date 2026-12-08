import { type Dart, dartLabel, dartScore } from "./dart";
import { isFinishable } from "./checkout";
import type { Played } from "./stats";
import { playX01, type X01State } from "./x01";

export interface X01Stats {
  /** 3-dart average over all darts, busts included. */
  average: number;
  /** Average over each leg's first three turns (fewer if the leg ended sooner). */
  first9Average: number;
  matchesPlayed: number;
  wins: number;
  losses: number;
  legsWon: number;
  dartsPerWonLeg: { avg: number; best: number } | null;
  checkout: { attempts: number; hits: number; pct: number; highest: number };
  /** Non-bust turns: 180; 140-179; 100-139. */
  counts: { s180: number; s140: number; s100: number };
  favouriteDouble: {
    dart: string;
    hits: number;
    attempts: number;
    pct: number;
  } | null;
  perMatch: { matchId: string; startedAt: number; average: number }[];
}

export function replayX01({ match }: Played): X01State {
  return playX01(
    {
      start: match.game === "301" ? 301 : 501,
      out: match.out ?? "double",
      legsToWin: match.legsToWin,
      players: match.players.map((p, i) => ({
        id: "playerId" in p ? p.playerId : `guest${i}`,
      })),
    },
    match.events,
  );
}

const countDarts = (turns: { darts: Dart[] }[]) =>
  turns.reduce((n, t) => n + t.darts.length, 0);

/** Raw pooled sums for the 3-dart average; groupAverage adds these up over players. */
export function x01Raw(played: Played[]): { points: number; darts: number } {
  let points = 0;
  let darts = 0;
  for (const p of played) {
    const turns = replayX01(p).legs.flatMap((l) =>
      l.turns.filter((t) => t.player === p.index),
    );
    points += turns.reduce((n, t) => n + t.scored, 0);
    darts += countDarts(turns);
  }
  return { points, darts };
}

/**
 * Checkout attempt: a dart thrown when the player's remaining before that dart could be finished with that ONE
 * dart under the match's out rule (isFinishable(remaining, 1, out)). A hit is the dart that won the leg.
 * Favourite double: among attempts whose target is the finishing double (remaining / 2, or Bull at 50), the
 * double with most attempts (ties: most hits); a hit is that exact double finishing the leg.
 */
export function x01StatsOf(played: Played[]): X01Stats {
  let points = 0,
    darts = 0,
    f9Points = 0,
    f9Darts = 0,
    wins = 0,
    legsWon = 0;
  const counts = { s180: 0, s140: 0, s100: 0 };
  const co = { attempts: 0, hits: 0, pct: 0, highest: 0 };
  const wonLegDarts: number[] = [];
  const doubles = new Map<string, { hits: number; attempts: number }>();
  const perMatch: X01Stats["perMatch"] = [];

  for (const p of played) {
    const { match, index } = p;
    const state = replayX01(p);
    const out = match.out ?? "double";
    if (match.winnerIndex === index) wins++;
    legsWon += state.legsWon[index];
    perMatch.push({
      matchId: match.id,
      startedAt: match.startedAt,
      average: state.average[index],
    });
    for (const leg of state.legs) {
      const turns = leg.turns.filter((t) => t.player === index);
      for (const t of turns.slice(0, 3)) {
        f9Points += t.scored;
        f9Darts += t.darts.length;
      }
      if (leg.winner === index) wonLegDarts.push(countDarts(turns));
      for (const t of turns) {
        points += t.scored;
        darts += t.darts.length;
        if (!t.bust) {
          if (t.scored === 180) counts.s180++;
          else if (t.scored >= 140) counts.s140++;
          else if (t.scored >= 100) counts.s100++;
        }
        let rem = t.startRemaining;
        t.darts.forEach((d, i) => {
          const won = t.checkout && i === t.darts.length - 1;
          if (isFinishable(rem, 1, out)) {
            co.attempts++;
            const target =
              rem === 50
                ? "Bull"
                : rem <= 40 && rem % 2 === 0
                  ? `D${rem / 2}`
                  : null;
            const row = target
              ? (doubles.get(target) ?? { hits: 0, attempts: 0 })
              : null;
            if (row && target) {
              row.attempts++;
              if (won && dartLabel(d) === target) row.hits++;
              doubles.set(target, row);
            }
            if (won) {
              co.hits++;
              co.highest = Math.max(co.highest, t.startRemaining);
            }
          }
          rem -= dartScore(d);
        });
      }
    }
  }

  co.pct = co.attempts ? (co.hits / co.attempts) * 100 : 0;
  const fav = [...doubles.entries()].sort(
    (a, b) => b[1].attempts - a[1].attempts || b[1].hits - a[1].hits,
  )[0];
  return {
    average: darts ? (points / darts) * 3 : 0,
    first9Average: f9Darts ? (f9Points / f9Darts) * 3 : 0,
    matchesPlayed: played.length,
    wins,
    losses: played.length - wins,
    legsWon,
    dartsPerWonLeg: wonLegDarts.length
      ? {
          avg: wonLegDarts.reduce((a, b) => a + b, 0) / wonLegDarts.length,
          best: Math.min(...wonLegDarts),
        }
      : null,
    checkout: co,
    counts,
    favouriteDouble: fav
      ? { dart: fav[0], ...fav[1], pct: (fav[1].hits / fav[1].attempts) * 100 }
      : null,
    perMatch,
  };
}
