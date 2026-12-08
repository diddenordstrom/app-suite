import type { CricketGhostSpec, GhostSpec, MatchPlayer as ApiMatchPlayer, X01GhostSpec } from "../shared/api";
import type { Dart } from "../shared/dart";
import type { LegsToWin, MatchEvent } from "../shared/match";
import {
  type CheckoutOptions,
  isValidFixedTarget,
  TRAINING_MODES,
  type TrainingMode,
  type TrainingOptions,
} from "../shared/training";
import { badRequest } from "./http";

export type Body = Record<string, unknown>;
export type MatchPlayer = ApiMatchPlayer;

export const MAX_EVENTS = 5000;
export const MAX_PLAYERS = 8;
export const MAX_NAME = 30;
export const MAX_GANG_NAME = 60;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export const isObject = (v: unknown): v is Body => !!v && typeof v === "object" && !Array.isArray(v);
export const isUuid = (v: string) => UUID.test(v);

export function name(v: unknown, field = "name", max = MAX_NAME): string {
  if (typeof v !== "string") throw badRequest(`${field} must be a string`);
  const s = v.trim();
  if (!s || s.length > max) throw badRequest(`${field} must be 1-${max} characters`);
  return s;
}

function int(v: unknown, field: string): number {
  if (typeof v !== "number" || !Number.isSafeInteger(v) || v < 0) throw badRequest(`${field} must be a non-negative integer`);
  return v;
}

function parseGhost(v: unknown): GhostSpec {
  if (!isObject(v)) throw badRequest("invalid ghost");
  const { game, label } = v;
  if (label !== "form" && label !== "best") throw badRequest("ghost label must be form or best");
  if (game === "cricket") {
    const { mpr } = v;
    if (typeof mpr !== "number" || !(mpr >= 0 && mpr <= 9)) throw badRequest("ghost mpr must be 0-9");
    return { game, mpr, label } satisfies CricketGhostSpec;
  }
  // A ghost with no game is an x01 ghost (stored before Cricket had one).
  if (game !== undefined && game !== "x01") throw badRequest("ghost game must be x01 or cricket");
  const { average, checkout } = v;
  if (typeof average !== "number" || !(average >= 1 && average <= 180)) throw badRequest("ghost average must be 1-180");
  if (typeof checkout !== "number" || !(checkout >= 0 && checkout <= 1)) throw badRequest("ghost checkout must be 0-1");
  return { game: "x01", average, checkout, label } satisfies X01GhostSpec;
}

export function parsePlayers(v: unknown): MatchPlayer[] {
  if (!Array.isArray(v) || v.length < 1 || v.length > MAX_PLAYERS) throw badRequest(`players must have 1-${MAX_PLAYERS} entries`);
  const seen = new Set<string>();
  return v.map((p) => {
    if (!isObject(p)) throw badRequest("invalid player");
    if (typeof p.playerId === "string" && p.guest === undefined) {
      if (seen.has(p.playerId)) throw badRequest("a player can only appear once");
      seen.add(p.playerId);
      return { playerId: p.playerId };
    }
    if (p.ghost !== undefined && p.playerId === undefined && p.guest === undefined) return { ghost: parseGhost(p.ghost) };
    if (p.guest !== undefined && p.playerId === undefined) return { guest: name(p.guest, "guest") };
    throw badRequest("a player is { playerId }, { guest } or { ghost }");
  });
}

function parseDart(v: unknown): Dart {
  if (!isObject(v)) throw badRequest("invalid dart");
  const { segment, multiplier } = v;
  if (typeof segment !== "number" || !Number.isInteger(segment) || ![0, 1, 2, 3].includes(multiplier as number)) throw badRequest("invalid dart");
  const dart: Dart = { segment, multiplier: multiplier as Dart["multiplier"] };
  for (const k of ["x", "y"] as const) {
    if (v[k] === undefined) continue;
    if (typeof v[k] !== "number" || !Number.isFinite(v[k])) throw badRequest("invalid dart");
    dart[k] = v[k] as number;
  }
  return dart;
}

export function parseEvents(v: unknown): MatchEvent[] {
  if (!Array.isArray(v)) throw badRequest("events must be an array");
  if (v.length > MAX_EVENTS) throw badRequest(`at most ${MAX_EVENTS} events`);
  return v.map((e): MatchEvent => {
    if (isObject(e) && e.type === "endTurn") return { type: "endTurn" };
    if (isObject(e) && e.type === "dart") return { type: "dart", dart: parseDart(e.dart) };
    throw badRequest("invalid event");
  });
}

export interface MatchInput {
  game: "501" | "301" | "cricket";
  out: "single" | "double" | "master" | null;
  legsToWin: LegsToWin;
  players: MatchPlayer[];
  events: MatchEvent[];
  startedAt: number;
}

export function parseMatch(b: Body): MatchInput {
  const game = b.game;
  if (game !== "501" && game !== "301" && game !== "cricket") throw badRequest("game must be 501, 301 or cricket");
  let out: MatchInput["out"] = null;
  if (game !== "cricket") {
    if (b.out !== "single" && b.out !== "double" && b.out !== "master") throw badRequest("out must be single, double or master");
    out = b.out;
  } else if (b.out !== undefined && b.out !== null) throw badRequest("cricket has no out rule");
  if (![1, 2, 3, 5].includes(b.legsToWin as number)) throw badRequest("legsToWin must be 1, 2, 3 or 5");
  const players = parsePlayers(b.players);
  // A ghost plays against exactly one saved player, who throws first, and has the profile of the game.
  const ghost = players.find((p) => "ghost" in p);
  if (ghost) {
    if (("ghost" in ghost && ghost.ghost.game === "cricket") !== (game === "cricket")) throw badRequest("the ghost's profile must be for the game played");
    if (players.length !== 2 || !("playerId" in players[0]) || !("ghost" in players[1])) throw badRequest("a ghost plays against exactly one saved player, who goes first");
  }
  return {
    game,
    out,
    legsToWin: b.legsToWin as LegsToWin,
    players,
    events: parseEvents(b.events),
    startedAt: int(b.startedAt, "startedAt"),
  };
}

export function parseTrainingOptions(mode: TrainingMode, v: unknown): TrainingOptions {
  if (!isObject(v)) throw badRequest("options must be an object");
  if (mode === "clock") {
    if (v.ring !== "single" && v.ring !== "double" && v.ring !== "treble") throw badRequest("ring must be single, double or treble");
    return { ring: v.ring };
  }
  if (mode === "bobs27") return {};
  const { range, dartsPerAttempt } = v;
  if (dartsPerAttempt !== 3 && dartsPerAttempt !== 9) throw badRequest("dartsPerAttempt must be 3 or 9");
  let r: CheckoutOptions["range"];
  if (range === "41-100" || range === "61-121" || range === "2-170") r = range;
  else if (isObject(range) && isValidFixedTarget(range.fixed)) r = { fixed: range.fixed };
  else throw badRequest("range must be 41-100, 61-121, 2-170 or { fixed } with a finishable score");
  return { range: r, dartsPerAttempt };
}

export interface TrainingInput {
  playerId: string;
  mode: TrainingMode;
  options: TrainingOptions;
  events: MatchEvent[];
  startedAt: number;
}

export function parseTraining(b: Body): TrainingInput {
  const mode = TRAINING_MODES.find((m) => m === b.mode);
  if (!mode) throw badRequest("mode must be clock, bobs27 or checkout");
  if (typeof b.playerId !== "string" || !b.playerId) throw badRequest("playerId must be a string");
  return {
    playerId: b.playerId,
    mode,
    options: parseTrainingOptions(mode, b.options),
    events: parseEvents(b.events),
    startedAt: int(b.startedAt, "startedAt"),
  };
}
