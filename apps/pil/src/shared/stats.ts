import type { MatchConfig, MatchPlayer, Player } from "./api";
import { ghostOf } from "./ghost";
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

/**
 * Finished matches in the period and game that the player played, in time order. Unfinished matches are ignored,
 * and so are ghost matches: they are training and left out of every statistic (topList, groupAverage and
 * headToHead go through here too).
 */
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
      ghostOf(match.players) ||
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
          : "guest" in opponent
            ? `g:${opponent.guest}`
            : "ghost";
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

const DAY = 86_400_000;
/** Checkout rate a ghost gets from a player with no checkout attempts yet. */
export const DEFAULT_GHOST_CHECKOUT = 0.2;

const month = (ts: number): string => {
  const d = new Date(ts);
  return `${d.getFullYear()}-${d.getMonth()}`;
};

const round = (n: number, places: number): number => Math.round(n * 10 ** places) / 10 ** places;

function profileOf(played: Played[]): { average: number; checkout: number } | null {
  const s = x01StatsOf(played);
  if (!played.length || s.average <= 0) return null;
  return {
    average: Math.min(180, Math.max(1, round(s.average, 1))),
    checkout: s.checkout.attempts ? round(Math.min(1, s.checkout.hits / s.checkout.attempts), 2) : DEFAULT_GHOST_CHECKOUT,
  };
}

type X01Profile = { average: number; checkout: number };
type CricketProfile = { mpr: number };

function cricketProfileOf(played: Played[]): CricketProfile | null {
  const { mpr } = cricketStatsOf(played);
  return played.length && mpr > 0 ? { mpr: Math.min(9, round(mpr, 2)) } : null;
}

/**
 * What a ghost throws from: "form" is the player's stats over the last 30 days, "best" the calendar month
 * (local time) with the highest average (x01) or MPR (cricket) among months with at least 3 finished matches
 * of that game. Null without data. Practice matches count; ghost matches don't (see playedBy).
 */
export function ghostProfile(matches: readonly StatMatch[], playerId: string, now: number, kind: "form" | "best"): X01Profile | null;
export function ghostProfile(matches: readonly StatMatch[], playerId: string, now: number, kind: "form" | "best", game: "x01"): X01Profile | null;
export function ghostProfile(matches: readonly StatMatch[], playerId: string, now: number, kind: "form" | "best", game: "cricket"): CricketProfile | null;
export function ghostProfile(
  matches: readonly StatMatch[],
  playerId: string,
  now: number,
  kind: "form" | "best",
  game: StatGame = "x01",
): X01Profile | CricketProfile | null {
  const profile = (played: Played[]) => (game === "cricket" ? cricketProfileOf(played) : profileOf(played));
  const score = (p: X01Profile | CricketProfile) => ("mpr" in p ? p.mpr : p.average);
  if (kind === "form") return profile(playedBy(matches, playerId, game, { from: now - 30 * DAY }));
  const byMonth = new Map<string, Played[]>();
  for (const p of playedBy(matches, playerId, game, {})) {
    const key = month(p.match.startedAt);
    byMonth.set(key, [...(byMonth.get(key) ?? []), p]);
  }
  let best: X01Profile | CricketProfile | null = null;
  for (const played of byMonth.values()) {
    if (played.length < 3) continue;
    const prof = profile(played);
    if (prof && (!best || score(prof) > score(best))) best = prof;
  }
  return best;
}
