import type { Game, MatchConfig, OutRule } from "@/shared/api";

/** The match being played on this device and the last setup, per gang, kept in localStorage. */
type Store = Pick<Storage, "getItem" | "setItem" | "removeItem">;
const defaultStore = (): Store | undefined => (typeof localStorage === "undefined" ? undefined : localStorage);

const activeKey = (code: string) => `pil.active.${code}`;
const setupKey = (code: string) => `pil.setup.${code}`;

const isObj = (v: unknown): v is Record<string, unknown> => !!v && typeof v === "object" && !Array.isArray(v);

function readJson(key: string, store: Store | undefined): unknown {
  try {
    return JSON.parse(store?.getItem(key) ?? "null");
  } catch {
    return null;
  }
}

function writeJson(key: string, value: unknown, store: Store | undefined) {
  try { store?.setItem(key, JSON.stringify(value)); } catch { /* storage full or blocked: not fatal */ }
}

function isMatch(v: unknown): v is MatchConfig {
  if (!isObj(v)) return false;
  return typeof v.id === "string"
    && (v.game === "501" || v.game === "301" || v.game === "cricket")
    && (v.out === null || v.out === "single" || v.out === "double" || v.out === "master")
    && [1, 2, 3, 5].includes(v.legsToWin as number)
    && Array.isArray(v.players) && v.players.length > 0
    && Array.isArray(v.events)
    && typeof v.startedAt === "number";
}

export function readActive(code: string, store: Store | undefined = defaultStore()): MatchConfig | null {
  const v = readJson(activeKey(code), store);
  return isMatch(v) ? v : null;
}

export function saveActive(code: string, match: MatchConfig, store: Store | undefined = defaultStore()) {
  writeJson(activeKey(code), match, store);
}

export function clearActive(code: string, store: Store | undefined = defaultStore()) {
  try { store?.removeItem(activeKey(code)); } catch { /* not fatal */ }
}

export type StartMode = "list" | "random" | "bull";

/** What setup remembers: gang players in throwing order (guests are not kept), game, out rule, legs and start mode. */
export interface Setup {
  playerIds: string[];
  game: Game;
  out: OutRule;
  legs: 1 | 2 | 3 | 5;
  start: StartMode;
}

export const DEFAULT_SETUP: Setup = { playerIds: [], game: "501", out: "double", legs: 1, start: "list" };

export function readSetup(code: string, store: Store | undefined = defaultStore()): Setup {
  const v = readJson(setupKey(code), store);
  if (!isObj(v)) return DEFAULT_SETUP;
  const d = DEFAULT_SETUP;
  return {
    playerIds: Array.isArray(v.playerIds) ? v.playerIds.filter((x): x is string => typeof x === "string").slice(0, 8) : d.playerIds,
    game: v.game === "501" || v.game === "301" || v.game === "cricket" ? v.game : d.game,
    out: v.out === "single" || v.out === "double" || v.out === "master" ? v.out : d.out,
    legs: v.legs === 1 || v.legs === 2 || v.legs === 3 || v.legs === 5 ? v.legs : d.legs,
    start: v.start === "list" || v.start === "random" || v.start === "bull" ? v.start : d.start,
  };
}

export function saveSetup(code: string, setup: Setup, store: Store | undefined = defaultStore()) {
  writeJson(setupKey(code), setup, store);
}
