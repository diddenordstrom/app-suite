import { TRAINING_MODES, isValidFixedTarget, type ClockRing, type CheckoutRange, type DartsPerAttempt, type TrainingMode } from "@/shared/training";
import type { TrainingConfig } from "./api";

/** The training session being played on this device and the last picker choices, per gang, in localStorage. */
type Store = Pick<Storage, "getItem" | "setItem" | "removeItem">;
const defaultStore = (): Store | undefined => (typeof localStorage === "undefined" ? undefined : localStorage);

const activeKey = (code: string) => `pil.training.active.${code}`;
const setupKey = (code: string) => `pil.training.setup.${code}`;

const isObj = (v: unknown): v is Record<string, unknown> => !!v && typeof v === "object" && !Array.isArray(v);

function readJson(key: string, store: Store | undefined): unknown {
  try { return JSON.parse(store?.getItem(key) ?? "null"); } catch { return null; }
}
function writeJson(key: string, value: unknown, store: Store | undefined) {
  try { store?.setItem(key, JSON.stringify(value)); } catch { /* storage full or blocked: not fatal */ }
}

function isTraining(v: unknown): v is TrainingConfig {
  return isObj(v) && typeof v.id === "string" && typeof v.playerId === "string"
    && TRAINING_MODES.includes(v.mode as TrainingMode) && isObj(v.options)
    && Array.isArray(v.events) && typeof v.startedAt === "number";
}

export function readActiveTraining(code: string, store: Store | undefined = defaultStore()): TrainingConfig | null {
  const v = readJson(activeKey(code), store);
  return isTraining(v) ? v : null;
}
export function saveActiveTraining(code: string, s: TrainingConfig, store: Store | undefined = defaultStore()) {
  writeJson(activeKey(code), s, store);
}
export function clearActiveTraining(code: string, store: Store | undefined = defaultStore()) {
  try { store?.removeItem(activeKey(code)); } catch { /* not fatal */ }
}

/** What the picker remembers: who trains, the mode, and each mode's options. `fixed` is the "Välj" checkout number. */
export interface TrainingSetup {
  playerId: string | null;
  mode: TrainingMode;
  ring: ClockRing;
  range: "41-100" | "61-121" | "2-170" | "fixed";
  fixed: number;
  darts: DartsPerAttempt;
}
export const DEFAULT_TRAINING_SETUP: TrainingSetup = { playerId: null, mode: "clock", ring: "single", range: "41-100", fixed: 81, darts: 3 };

export function readTrainingSetup(code: string, store: Store | undefined = defaultStore()): TrainingSetup {
  const v = readJson(setupKey(code), store);
  const d = DEFAULT_TRAINING_SETUP;
  if (!isObj(v)) return d;
  return {
    playerId: typeof v.playerId === "string" ? v.playerId : d.playerId,
    mode: TRAINING_MODES.includes(v.mode as TrainingMode) ? (v.mode as TrainingMode) : d.mode,
    ring: v.ring === "single" || v.ring === "double" || v.ring === "treble" ? v.ring : d.ring,
    range: v.range === "41-100" || v.range === "61-121" || v.range === "2-170" || v.range === "fixed" ? v.range : d.range,
    fixed: isValidFixedTarget(v.fixed) ? v.fixed : d.fixed,
    darts: v.darts === 9 ? 9 : 3,
  };
}
export function saveTrainingSetup(code: string, s: TrainingSetup, store: Store | undefined = defaultStore()) {
  writeJson(setupKey(code), s, store);
}

export const checkoutRangeOf = (s: Pick<TrainingSetup, "range" | "fixed">): CheckoutRange => (s.range === "fixed" ? { fixed: s.fixed } : s.range);

/** The stepper for a fixed checkout number: one step up or down that skips scores no double out finishes. */
export function stepFixed(n: number, dir: 1 | -1): number {
  let x = n;
  do { x += dir; } while (x >= 2 && x <= 170 && !isValidFixedTarget(x));
  return x < 2 || x > 170 ? n : x;
}
