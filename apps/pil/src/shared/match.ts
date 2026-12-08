import type { Dart } from "./dart";

export type PlayerRef = { id: string; guest?: boolean };

/** "endTurn" is the "Byt spelare" button: it passes the turn, even with zero darts thrown. */
export type MatchEvent = { type: "dart"; dart: Dart } | { type: "endTurn" };

export type LegsToWin = 1 | 2 | 3 | 5;

/** Takes back exactly one dart: drops the last dart event and any endTurn after it. */
export function undo(events: readonly MatchEvent[]): MatchEvent[] {
  for (let i = events.length - 1; i >= 0; i--) {
    if (events[i].type === "dart") return events.slice(0, i);
  }
  return [];
}

/** The players array is in leg-1 throwing order; the starter rotates each leg. */
export const legStarter = (legIndex: number, playerCount: number): number => legIndex % playerCount;

export function orderPlayers<T>(players: T[], how: "list" | "random", rng: () => number): T[] {
  const out = [...players];
  if (how === "list") return out;
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

/** Bull throw: the tapped players go first in tap order, the rest follow in list order. */
export function orderByBull<T>(players: T[], closestFirst: T[]): T[] {
  return [...closestFirst, ...players.filter((p) => !closestFirst.includes(p))];
}
