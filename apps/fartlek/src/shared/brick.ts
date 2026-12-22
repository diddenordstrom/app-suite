import { workoutDiscipline } from "./sports";
import { bySlot } from "./slot";
import type { Workout } from "./types";

/*
 * A brick (docs/decisions/fartlek-triathlon.md): two ordinary sessions on one day, the second with `brickOf` = the first's id.
 * A stored link can outlive what it points to: a suggested week takes the first session away, and its undo puts it back with
 * the same id. So a link counts only while it holds, and is hidden, not lost, while it doesn't.
 */

type Half = Pick<Workout, "id" | "date" | "type" | "sport">;

/** Whether `second` can go straight after `first`: the same day, two of the three sports. */
export function brickFits(first: Half, second: Half): boolean {
  const a = workoutDiscipline(first), b = workoutDiscipline(second);
  return first.id !== second.id && first.date === second.date && a != null && b != null && a !== b;
}

/**
 * The sessions with every link that doesn't hold left out: the first is gone, on another day, of the same sport, not going to
 * be done, itself a second, or already has one. `list` holds whole days, so a first session on the same date is in it.
 */
export function liveBricks(list: Workout[]): Workout[] {
  if (!list.some((w) => w.brickOf != null)) return list;
  const byId = new Map(list.map((w) => [w.id, w]));
  const taken = new Set<number>();
  return list.map((w) => {
    if (w.brickOf == null) return w;
    const first = byId.get(w.brickOf);
    if (first && first.brickOf == null && first.status === "planned" && brickFits(first, w) && !taken.has(first.id)) { taken.add(first.id); return w; }
    const plain = { ...w };
    delete plain.brickOf;
    return plain;
  });
}

/** Sessions in the order they are done: by day, then time of day, a brick's second straight after its first whatever else the day holds. */
export function inDayOrder<T extends Pick<Workout, "id" | "date" | "slot" | "brickOf">>(list: T[]): T[] {
  const out = list.slice().sort((a, b) => a.date.localeCompare(b.date) || bySlot(a, b) || a.id - b.id);
  for (const second of out.filter((w) => w.brickOf != null)) {
    if (!out.some((w) => w.id === second.brickOf)) continue;
    out.splice(out.indexOf(second), 1);
    out.splice(out.findIndex((w) => w.id === second.brickOf) + 1, 0, second);
  }
  return out;
}
