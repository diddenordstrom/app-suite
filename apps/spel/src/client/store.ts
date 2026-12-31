import type { Mode } from "@/shared/api";

/** What this phone remembers: its key to each game, and the best run alone. Works for the visit when storage is blocked. */
const memory = new Map<string, string>();
function read(k: string): string | null {
  try { return localStorage.getItem(k) ?? memory.get(k) ?? null; } catch { return memory.get(k) ?? null; }
}
function write(k: string, v: string | null) {
  if (v === null) memory.delete(k); else memory.set(k, v);
  try { if (v === null) localStorage.removeItem(k); else localStorage.setItem(k, v); } catch { /* the visit's memory has it */ }
}

export interface Seat { code: string; key: string; host: boolean }
const SEAT = "spel:seat";
/** One game at a time: a game is an evening, and its key is worth nothing after it. */
export function seat(): Seat | null {
  try {
    const s = JSON.parse(read(SEAT) ?? "null") as Partial<Seat> | null;
    return s && typeof s.code === "string" && typeof s.key === "string" && typeof s.host === "boolean" ? (s as Seat) : null;
  } catch { return null; }
}
export const seatIn = (code: string) => { const s = seat(); return s?.code === code ? s : null; };
export const saveSeat = (s: Seat | null) => write(SEAT, s && JSON.stringify(s));

export const best = (mode: Mode) => Number(read(`spel:best:${mode}`)) || 0;
/** Whether it was a record. */
export function saveBest(mode: Mode, films: number): boolean {
  if (films <= best(mode)) return false;
  write(`spel:best:${mode}`, String(films));
  return true;
}
