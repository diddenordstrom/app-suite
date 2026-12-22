import type { Activity, Workout } from "./types";

/**
 * When on the day a session goes, for days with two (docs/decisions/fartlek-two-sessions-a-day.md): morning, lunch or
 * afternoon. Always optional; null = not said, and everything works as without it.
 */
export const SLOTS = ["am", "noon", "pm"] as const;
export type Slot = (typeof SLOTS)[number];

export const isSlot = (v: unknown): v is Slot => (SLOTS as readonly unknown[]).includes(v);

const rank = (s: Slot | null | undefined) => (s ? SLOTS.indexOf(s) : SLOTS.length);

/** Order within a day: morning, lunch, afternoon, then sessions without a time (which keep their own order). */
export const bySlot = (a: { slot?: Slot | null }, b: { slot?: Slot | null }) => rank(a.slot) - rank(b.slot);

/** The slot a start time falls in: before 11 is morning, 11–14 lunch, later afternoon. Null when it can't be read. */
export function slotAt(startTimeLocal: string): Slot | null {
  const h = Number(startTimeLocal.slice(11, 13));
  if (startTimeLocal.length < 13 || !Number.isInteger(h)) return null;
  return h < 11 ? "am" : h < 14 ? "noon" : "pm";
}

/** How far a run's start is from the session's slot: 0 (the same) to 2; 0 when either is unknown. */
export function slotGap(w: Pick<Workout, "slot">, a: Pick<Activity, "startTimeLocal">): number {
  const at = slotAt(a.startTimeLocal);
  return w.slot && at ? Math.abs(SLOTS.indexOf(w.slot) - SLOTS.indexOf(at)) : 0;
}
