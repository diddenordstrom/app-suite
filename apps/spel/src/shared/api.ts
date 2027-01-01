/** What the server and the phones say to each other. */
export const MAX_NAME = 18;
export const MAX_ANSWER = 80;
export const MAX_PLAYERS = 12;
/** Films on the timeline to win with, the one everybody starts with included. */
export const GOAL = 10;
/** Misses alone before it is over. */
export const LIVES = 3;
/** What tickets buy. */
export const HINT_COST = 1;
export const FILM_COST = 3;
/** Room codes: three letters and a digit, without those that are taken for each other. */
export const CODE = /^[A-HJ-NP-Z]{3}[2-9]$/;

/** `music`: hear it and guess. `title`: the film's name is shown, and no music is needed. */
export type Mode = "music" | "title";
/** `lobby` waits for players, `guess` is a round, `reveal` its answer, `over` the last answer and who won. */
export type Phase = "lobby" | "guess" | "reveal" | "over";
export type ErrorCode = "invalid" | "gone" | "limited" | "full" | "duplicate" | "late" | "poor" | "server";

export interface Card { sv: string; en: string; year: number }
export interface Answer extends Card { directors: string[]; music: string[] }
export interface Player {
  id: string;
  name: string;
  color: number;
  films: number;
  tickets: number;
  /** Has locked the place in, and has nothing more to add. */
  placed: boolean;
  done: boolean;
  /** How the round went; null while it is going on, and for one who never answered. */
  right: boolean | null;
}
export interface Result { right: boolean; film: boolean; director: boolean; music: boolean; tickets: number; bought: boolean }
export interface Me {
  id: string;
  timeline: Card[];
  /** The place that was locked in. */
  slot: number | null;
  /** The decade, once paid for: 1980. */
  decade: number | null;
  result: Result | null;
  /** Alone: misses that are left. */
  lives: number | null;
}
export interface Room {
  code: string;
  mode: Mode;
  solo: boolean;
  phase: Phase;
  round: number;
  players: Player[];
  /** The film's name during a round, in `title` mode. */
  title: { sv: string; en: string } | null;
  answer: Answer | null;
  winners: string[];
  me: Me | null;
  /** Only for the main phone: the piece to play now, and the one that comes next. */
  host: { track: string | null; next: string | null } | null;
}
