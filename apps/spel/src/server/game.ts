import { CODE, FILM_COST, GOAL, HINT_COST, LIVES, MAX_PLAYERS, type Answer, type ErrorCode, type Mode, type Phase, type Result, type Room } from "../shared/api";
import { FILMS, type Film } from "./films";
import { isFilm, isOneOf } from "./judge";

/** Everything about a game, as it is stored. The rules live here and know nothing of the net or the database. */
export interface Game {
  code: string;
  mode: Mode;
  solo: boolean;
  phase: Phase;
  round: number;
  /** Token of the main phone. */
  host: string;
  players: Seat[];
  /** Film ids left to play, the next one first, and the one being played. */
  deck: string[];
  current: string | null;
  /** The film everybody starts with. */
  first: string;
  winners: string[];
}
export interface Seat {
  id: string;
  token: string;
  name: string;
  color: number;
  timeline: string[];
  tickets: number;
  misses: number;
  slot: number | null;
  hint: boolean;
  said: { film: string; director: string; music: string } | null;
  result: Result | null;
}
/** A number from 0 up to 1. */
export type Random = () => number;

export class Refused extends Error {
  constructor(readonly code: ErrorCode, readonly status: 400 | 403 | 404 | 409 | 429) { super(code); }
}
const late = () => new Refused("late", 409);

const byId = new Map(FILMS.map((f) => [f.id, f]));
/** A film that has left the list since the game began can't be shown; none is ever removed while games are going on. */
const film = (id: string): Film => byId.get(id)!;

export function shuffle<T>(list: readonly T[], random: Random): T[] {
  const a = [...list];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

const LETTERS = "ABCDEFGHJKLMNPQRSTUVWXYZ";
export function newCode(random: Random): string {
  const letter = () => LETTERS[Math.floor(random() * LETTERS.length)];
  const code = letter() + letter() + letter() + String(2 + Math.floor(random() * 8));
  return CODE.test(code) ? code : newCode(random);
}

function deal(random: Random) {
  const [first, ...deck] = shuffle(FILMS.map((f) => f.id), random);
  return { first, deck };
}
const fresh = (first: string) => ({ timeline: [first], tickets: 0, misses: 0, slot: null, hint: false, said: null, result: null });

export function newGame(o: { code: string; host: string; mode: Mode; solo: boolean }, random: Random): Game {
  return { ...o, phase: "lobby", round: 0, players: [], current: null, winners: [], ...deal(random) };
}

/** Anybody may come in, also in the middle of a round. */
export function join(g: Game, seat: { id: string; token: string; name: string }): void {
  if (g.phase === "over") throw late();
  if (g.players.length >= (g.solo ? 1 : MAX_PLAYERS)) throw new Refused("full", 409);
  const same = (a: string, b: string) => a.toLocaleLowerCase("sv") === b.toLocaleLowerCase("sv");
  if (g.players.some((p) => same(p.name, seat.name))) throw new Refused("duplicate", 409);
  const taken = new Set(g.players.map((p) => p.color));
  let color = 0;
  while (taken.has(color)) color++;
  g.players.push({ ...seat, color, ...fresh(g.first) });
}

export function leave(g: Game, id: string): void {
  g.players = g.players.filter((p) => p.id !== id);
  if (g.phase === "guess" && g.players.length && g.players.every((p) => p.said)) reveal(g);
}

/** Every action on a round says which one it means, so a late press does nothing to the next. */
const inRound = (g: Game, round: number) => { if (g.phase !== "guess" || g.round !== round) throw late(); };

/** The next film. `round` is the one that was on the screen when it was pressed. */
export function begin(g: Game, round: number): void {
  if (g.phase === "guess" || g.phase === "over" || g.round !== round || !g.players.length) throw late();
  draw(g);
}
/** Another film instead of this one, for a piece that can't be played. Hints that were paid for are given back. */
export function skip(g: Game, round: number): void {
  inRound(g, round);
  for (const p of g.players) if (p.hint) p.tickets += HINT_COST;
  draw(g);
}
function draw(g: Game) {
  const next = g.deck.shift();
  if (!next) return end(g);
  g.current = next;
  g.round++;
  g.phase = "guess";
  for (const p of g.players) Object.assign(p, { slot: null, hint: false, said: null, result: null });
}

export function place(g: Game, p: Seat, round: number, slot: number): void {
  inRound(g, round);
  if (p.slot !== null) throw late();
  if (!Number.isInteger(slot) || slot < 0 || slot > p.timeline.length) throw new Refused("invalid", 400);
  p.slot = slot;
}
export function hint(g: Game, p: Seat, round: number): void {
  inRound(g, round);
  if (p.slot !== null || p.hint) throw late();
  if (p.tickets < HINT_COST) throw new Refused("poor", 409);
  p.tickets -= HINT_COST;
  p.hint = true;
}
export function answer(g: Game, p: Seat, round: number, said: NonNullable<Seat["said"]>): void {
  inRound(g, round);
  if (p.slot === null || p.said) throw late();
  p.said = said;
  if (g.players.every((q) => q.said)) reveal(g);
}
/** Not waiting any longer. Only for one who is done, so nobody sees the answer before they have given theirs. */
export function hurry(g: Game, p: Seat, round: number): void {
  inRound(g, round);
  if (!p.said) throw late();
  reveal(g);
}

/** Between two of the same year either side is right. */
export function fits(timeline: readonly string[], slot: number, year: number): boolean {
  const before = timeline[slot - 1], after = timeline[slot];
  return (before === undefined || film(before).year <= year) && (after === undefined || film(after).year >= year);
}

function reveal(g: Game) {
  const f = film(g.current!);
  g.phase = "reveal";
  for (const p of g.players) {
    if (p.slot === null) { p.result = null; continue; }
    const right = fits(p.timeline, p.slot, f.year), s = p.said;
    const said = { film: g.mode === "music" && !!s && isFilm(s.film, f), director: !!s && isOneOf(s.director, f.directors), music: !!s && isOneOf(s.music, f.music) };
    const tickets = (said.director && (said.film || g.mode === "title") ? 1 : 0) + (said.music ? 1 : 0);
    if (right) p.timeline.splice(p.slot, 0, f.id); else p.misses++;
    p.tickets += tickets;
    p.result = { right, ...said, tickets, bought: false };
  }
  settle(g);
}
/** Three tickets for a film that was put in the wrong place. Alone, the miss is taken back too. */
export function buy(g: Game, p: Seat, round: number): void {
  if ((g.phase !== "reveal" && !(g.solo && g.phase === "over")) || g.round !== round || !p.result || p.result.right || p.result.bought) throw late();
  if (p.tickets < FILM_COST) throw new Refused("poor", 409);
  const year = film(g.current!).year, at = p.timeline.findIndex((id) => film(id).year > year);
  p.timeline.splice(at < 0 ? p.timeline.length : at, 0, g.current!);
  p.tickets -= FILM_COST;
  p.misses--;
  p.result.bought = true;
  g.phase = "reveal";
  settle(g);
}
function settle(g: Game) {
  if (g.solo ? g.players[0].misses >= LIVES : g.players.some((p) => p.timeline.length >= GOAL)) end(g);
}
function end(g: Game) {
  g.phase = "over";
  const most = Math.max(...g.players.map((p) => p.timeline.length));
  g.winners = g.players.filter((p) => p.timeline.length === most).map((p) => p.id);
}

/** Once more with the same people. */
export function again(g: Game, mode: Mode, random: Random): void {
  if (g.phase !== "over") throw late();
  Object.assign(g, { mode, phase: "lobby", round: 0, current: null, winners: [], ...deal(random) });
  for (const p of g.players) Object.assign(p, fresh(g.first));
}

/** The game as one phone may see it. Nothing here gives the film away before the round is over, except to the main phone. */
export function view(g: Game, token: string | null): Room {
  const shown = g.phase === "reveal" || g.phase === "over", f = g.current ? film(g.current) : null;
  const me = token ? g.players.find((p) => p.token === token) : undefined;
  const answered = (x: Film): Answer => ({ sv: x.sv, en: x.en, year: x.year, directors: x.directors, music: x.music });
  return {
    code: g.code, mode: g.mode, solo: g.solo, phase: g.phase, round: g.round, winners: g.winners,
    players: g.players.map((p) => ({ id: p.id, name: p.name, color: p.color, films: p.timeline.length, tickets: p.tickets, placed: p.slot !== null, done: p.said !== null, right: shown && p.result ? p.result.right || p.result.bought : null })),
    title: f && g.mode === "title" ? { sv: f.sv, en: f.en } : null,
    answer: f && shown ? answered(f) : null,
    me: me ? {
      id: me.id, timeline: me.timeline.map((id) => { const { sv, en, year } = film(id); return { sv, en, year }; }),
      slot: me.slot, decade: me.hint && f ? Math.floor(f.year / 10) * 10 : null, result: shown ? me.result : null,
      lives: g.solo ? LIVES - me.misses : null,
    } : null,
    host: token !== null && token === g.host ? { track: g.mode === "music" && f ? f.track : null, next: g.mode === "music" && g.deck.length ? film(g.deck[0]).track : null } : null,
  };
}
