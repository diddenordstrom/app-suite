import type { Dart } from "../shared/dart";
import type { LegsToWin, MatchEvent } from "../shared/match";
import { badRequest } from "./http";

export type Body = Record<string, unknown>;
export type MatchPlayer = { playerId: string } | { guest: string };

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
    if (p.guest !== undefined && p.playerId === undefined) return { guest: name(p.guest, "guest") };
    throw badRequest("a player is { playerId } or { guest }");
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
  return {
    game,
    out,
    legsToWin: b.legsToWin as LegsToWin,
    players: parsePlayers(b.players),
    events: parseEvents(b.events),
    startedAt: int(b.startedAt, "startedAt"),
  };
}
