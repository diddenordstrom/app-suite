import {
  CRICKET_TARGETS,
  type CricketState,
  marksOf,
  playCricket,
} from "./cricket";
import type { Played } from "./stats";

export interface CricketStats {
  /** Marks per 3 darts over all darts. */
  mpr: number;
  /** MPR over each leg's first three rounds. */
  first3Mpr: number;
  matchesPlayed: number;
  wins: number;
  losses: number;
  legsWon: number;
  roundsPerWonLeg: { avg: number; best: number } | null;
  /** Average points per leg played. */
  pointsPerLeg: number;
  /** Rounds (turns) with at least 5, 7 and 9 marks; a 9-mark round counts in all three. */
  rounds: { m5: number; m7: number; m9: number };
  favouriteNumber: { target: number; marks: number; share: number } | null;
  perMatch: { matchId: string; startedAt: number; mpr: number }[];
}

export function replayCricket({ match }: Played): CricketState {
  return playCricket(
    {
      legsToWin: match.legsToWin,
      players: match.players.map((p, i) => ({
        id: "playerId" in p ? p.playerId : `guest${i}`,
      })),
    },
    match.events,
  );
}

/** Raw pooled sums for MPR; groupAverage adds these up over players. */
export function cricketRaw(played: Played[]): { marks: number; darts: number } {
  let marks = 0;
  let darts = 0;
  for (const p of played) {
    for (const t of replayCricket(p).legs.flatMap((l) => l.turns)) {
      if (t.player !== p.index) continue;
      marks += t.marks;
      darts += t.darts.length;
    }
  }
  return { marks, darts };
}

export function cricketStatsOf(played: Played[]): CricketStats {
  let marks = 0,
    darts = 0,
    f3Marks = 0,
    f3Darts = 0,
    wins = 0,
    legsWon = 0,
    legs = 0,
    points = 0;
  const rounds = { m5: 0, m7: 0, m9: 0 };
  const wonLegRounds: number[] = [];
  const byTarget = new Map<number, number>(CRICKET_TARGETS.map((t) => [t, 0]));
  const perMatch: CricketStats["perMatch"] = [];

  for (const p of played) {
    const { match, index } = p;
    const state = replayCricket(p);
    if (match.winnerIndex === index) wins++;
    legsWon += state.legsWon[index];
    perMatch.push({
      matchId: match.id,
      startedAt: match.startedAt,
      mpr: state.mpr[index],
    });
    for (const leg of state.legs) {
      legs++;
      const turns = leg.turns.filter((t) => t.player === index);
      for (const t of turns.slice(0, 3)) {
        f3Marks += t.marks;
        f3Darts += t.darts.length;
      }
      if (leg.winner === index) wonLegRounds.push(turns.length);
      for (const t of turns) {
        marks += t.marks;
        darts += t.darts.length;
        points += t.points;
        if (t.marks >= 5) rounds.m5++;
        if (t.marks >= 7) rounds.m7++;
        if (t.marks >= 9) rounds.m9++;
        for (const d of t.darts) {
          const hit = marksOf(d);
          if (hit)
            byTarget.set(
              hit.target,
              (byTarget.get(hit.target) ?? 0) + hit.marks,
            );
        }
      }
    }
  }

  const [target, top] = [...byTarget.entries()].sort((a, b) => b[1] - a[1])[0];
  return {
    mpr: darts ? (marks / darts) * 3 : 0,
    first3Mpr: f3Darts ? (f3Marks / f3Darts) * 3 : 0,
    matchesPlayed: played.length,
    wins,
    losses: played.length - wins,
    legsWon,
    roundsPerWonLeg: wonLegRounds.length
      ? {
          avg: wonLegRounds.reduce((a, b) => a + b, 0) / wonLegRounds.length,
          best: Math.min(...wonLegRounds),
        }
      : null,
    pointsPerLeg: legs ? points / legs : 0,
    rounds,
    favouriteNumber:
      top > 0 ? { target, marks: top, share: top / marks } : null,
    perMatch,
  };
}
