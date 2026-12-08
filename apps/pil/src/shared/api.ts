/** Shapes the API returns for a gang and its players (the client's view of server/app.ts). */
export interface Player {
  id: string;
  name: string;
  archived: boolean;
}

export interface Gang {
  code: string;
  name: string;
  players: Player[];
}

export type Game = "501" | "301" | "cricket";
export type OutRule = "single" | "double" | "master";
/** Which stored profile a ghost throws from. */
export type GhostLabel = "form" | "best";
/** An X01 ghost. Matches stored before Cricket had a ghost have no `game`: a missing one means x01. */
export interface X01GhostSpec {
  game?: "x01";
  /** 3-dart average, 1-180. */
  average: number;
  /** Single-dart checkout hit rate, 0-1. */
  checkout: number;
  label: GhostLabel;
}
/** A Cricket ghost. */
export interface CricketGhostSpec {
  game: "cricket";
  /** Marks per round (3 darts), 0-9. */
  mpr: number;
  label: GhostLabel;
}
/** A ghost throws like a saved player's own form or best month; see shared/ghost.ts. Never stored as events. */
export type GhostSpec = X01GhostSpec | CricketGhostSpec;
export type MatchPlayer = { playerId: string } | { guest: string } | { ghost: GhostSpec };

/** A match as the client builds it and the server's PUT /gangs/:code/matches/:id takes it. */
export interface MatchConfig {
  id: string;
  game: Game;
  /** Null for Cricket. */
  out: OutRule | null;
  legsToWin: 1 | 2 | 3 | 5;
  /** In leg-1 throwing order. */
  players: MatchPlayer[];
  events: import("./match").MatchEvent[];
  startedAt: number;
}
