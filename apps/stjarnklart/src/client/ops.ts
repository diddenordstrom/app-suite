import type { Find, Prefs } from "@/shared/api";
import type { Spot } from "@/shared/spots";

/** Something done on the phone that the server may not know of yet. Each can be sent twice without harm. */
export type Op = { kind: "save"; find: Find } | { kind: "remove"; id: string } | { kind: "prefs"; patch: Partial<Prefs> } | { kind: "spot"; spot: Spot } | { kind: "unspot"; id: string };
export interface Kept { finds: Record<string, Find>; prefs: Prefs; spots: Spot[] }

export function apply(s: Kept, op: Op): Kept {
  if (op.kind === "save") return { ...s, finds: { ...s.finds, [op.find.id]: op.find } };
  if (op.kind === "remove") { const finds = { ...s.finds }; delete finds[op.id]; return { ...s, finds }; }
  if (op.kind === "spot") return { ...s, spots: s.spots.some((x) => x.id === op.spot.id) ? s.spots.map((x) => (x.id === op.spot.id ? op.spot : x)) : [...s.spots, op.spot] };
  if (op.kind === "unspot") return { ...s, spots: s.spots.filter((x) => x.id !== op.id) };
  return { ...s, prefs: { ...s.prefs, ...op.patch } };
}
/** Only the last word about a thing is worth sending. */
export function queue(ops: Op[], op: Op): Op[] {
  const about = (o: Op) => (o.kind === "save" ? o.find.id : o.kind === "spot" ? o.spot.id : o.kind === "prefs" ? null : o.id);
  if (op.kind === "prefs") {
    const old = ops.find((o) => o.kind === "prefs");
    return [...ops.filter((o) => o !== old), { kind: "prefs", patch: { ...(old?.kind === "prefs" ? old.patch : {}), ...op.patch } }];
  }
  return [...ops.filter((o) => about(o) !== about(op)), op];
}
