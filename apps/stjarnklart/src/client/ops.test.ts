import { expect, it } from "vitest";
import { DEFAULT_PREFS } from "@/shared/api";
import { apply, type Op, queue } from "./ops";

const save = (id: string, place = ""): Op => ({ kind: "save", find: { id, date: "2027-01-05", place, note: "" } });

it("keeps only the last word about each thing", () => {
  const ops = [save("Mars"), save("Jupiter"), save("Mars", "Bryggan"), { kind: "remove", id: "Jupiter" } as Op, { kind: "prefs", patch: { place: "kiruna" } } as Op, { kind: "prefs", patch: { latest: "21:00" } } as Op].reduce<Op[]>(queue, []);
  expect(ops).toEqual([save("Mars", "Bryggan"), { kind: "remove", id: "Jupiter" }, { kind: "prefs", patch: { place: "kiruna", latest: "21:00" } }]);
  expect(ops.reduce(apply, { finds: { Jupiter: { id: "Jupiter", date: "2026-01-01", place: "", note: "" } }, prefs: DEFAULT_PREFS, spots: [] })).toEqual({ finds: { Mars: { id: "Mars", date: "2027-01-05", place: "Bryggan", note: "" } }, prefs: { ...DEFAULT_PREFS, place: "kiruna", latest: "21:00" }, spots: [] });
});

it("changes a place to go to, and takes it away", () => {
  const spot = { id: "a", name: "Mossen", lat: 58, lon: 13.5 }, none = { finds: {}, prefs: DEFAULT_PREFS, spots: [] };
  const ops: Op[] = [{ kind: "spot", spot }, { kind: "spot", spot: { ...spot, name: "Stora mossen" } }];
  expect(ops.reduce(queue, [] as Op[])).toHaveLength(1);
  expect(ops.reduce(apply, none).spots).toEqual([{ ...spot, name: "Stora mossen" }]);
  expect([...ops, { kind: "unspot", id: "a" } as Op].reduce(apply, none).spots).toEqual([]);
});
