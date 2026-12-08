import type { MatchConfig, MatchPlayer, Player } from "./api";
import { type CricketStats, cricketRaw, cricketStatsOf } from "./stats-cricket";
import { type X01Stats, x01Raw, x01StatsOf } from "./stats-x01";

export type { CricketStats } from "./stats-cricket";
export type { X01Stats } from "./stats-x01";

/** A match as GET /api/gangs/:code/matches returns it. */
export interface StatMatch extends MatchConfig {
  finishedAt: number | null;
  winnerIndex: number | null;
}

/** Matches with startedAt >= from; no `from` means all time. */
export interface Period {
  from?: number;
}

/** A finished match the subject took part in, and the subject's index in match.players. */
export interface Played {
  match: StatMatch;
  index: number;
}

export type StatGame = "x01" | "cricket";

const isGame = (m: StatMatch, g: StatGame): boolean =>
  g === "cricket" ? m.game === "cricket" : m.game !== "cricket";

/** Finished matches in the period and game that the player played, in time order. Unfinished matches are ignored. */
export function playedBy(
  matches: readonly StatMatch[],
  playerId: string,
  game: StatGame,
  period: Period,
): Played[] {
  const out: Played[] = [];
  for (const match of matches) {
    if (
      match.finishedAt === null ||
      !isGame(match, game) ||
      match.startedAt < (period.from ?? -Infinity)
    )
      continue;
    const index = match.players.findIndex(
      (p) => "playerId" in p && p.playerId === playerId,
    );
    if (index >= 0) out.push({ match, index });
  }
  return out.sort((a, b) => a.match.startedAt - b.match.startedAt);
}

const savedIds = (matches: readonly StatMatch[]): string[] => [
  ...new Set(
    matches.flatMap((m) =>
      m.players.flatMap((p) => ("playerId" in p ? [p.playerId] : [])),
    ),
  ),
];

export const x01Stats = (
  matches: readonly StatMatch[],
  playerId: string,
  period: Period,
): X01Stats => x01StatsOf(playedBy(matches, playerId, "x01", period));

export const cricketStats = (
  matches: readonly StatMatch[],
  playerId: string,
  period: Period,
): CricketStats =>
  cricketStatsOf(playedBy(matches, playerId, "cricket", period));

/** The gang's pooled x01 3-dart average or MPR over all saved players (guests excluded); 0 without darts. */
export function groupAverage(
  matches: readonly StatMatch[],
  game: StatGame,
  period: Period,
): number {
  let value = 0;
  let darts = 0;
  for (const id of savedIds(matches)) {
    const p = playedBy(matches, id, game, period);
    const raw = game === "x01" ? x01Raw(p) : cricketRaw(p);
    value += "points" in raw ? raw.points : raw.marks;
    darts += raw.darts;
  }
  return darts ? (value / darts) * 3 : 0;
}

export interface HeadToHead {
  opponent: MatchPlayer;
  played: number;
  wins: number;
  losses: number;
}

/** Every other participant of a finished match is an opponent; a win is the player winning the match. */
export function headToHead(
  matches: readonly StatMatch[],
  playerId: string,
  game: StatGame,
  period: Period,
): HeadToHead[] {
  const rows = new Map<string, HeadToHead>();
  for (const { match, index } of playedBy(matches, playerId, game, period)) {
    const won = match.winnerIndex === index;
    match.players.forEach((opponent, i) => {
      if (i === index) return;
      const key =
        "playerId" in opponent
          ? `p:${opponent.playerId}`
          : `g:${opponent.guest}`;
      const row = rows.get(key) ?? { opponent, played: 0, wins: 0, losses: 0 };
      row.played++;
      if (won) row.wins++;
      else row.losses++;
      rows.set(key, row);
    });
  }
  return [...rows.values()].sort((a, b) => b.played - a.played);
}

export interface TopListRow {
  playerId: string;
  average: number;
  wins: number;
  losses: number;
}

/** Saved players with at least one finished x01 match in the period, best average first. */
export function topList(
  matches: readonly StatMatch[],
  players: readonly Pick<Player, "id">[],
  period: Period,
): TopListRow[] {
  const rows: TopListRow[] = [];
  for (const { id } of players) {
    const s = x01Stats(matches, id, period);
    if (s.matchesPlayed > 0)
      rows.push({
        playerId: id,
        average: s.average,
        wins: s.wins,
        losses: s.losses,
      });
  }
  return rows.sort((a, b) => b.average - a.average);
}

/** Average of the second half of [from, to] minus the first half's; null if either half has no match. */
export function trend(
  points: readonly { startedAt: number; value: number }[],
  from: number,
  to: number,
): { delta: number } | null {
  const mid = (from + to) / 2;
  const avg = (v: number[]) => v.reduce((a, b) => a + b, 0) / v.length;
  const inRange = points.filter(
    (p) => p.startedAt >= from && p.startedAt <= to,
  );
  const first = inRange.filter((p) => p.startedAt < mid).map((p) => p.value);
  const second = inRange.filter((p) => p.startedAt >= mid).map((p) => p.value);
  return first.length && second.length
    ? { delta: avg(second) - avg(first) }
    : null;
}
