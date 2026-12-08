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
export type MatchPlayer = { playerId: string } | { guest: string };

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
