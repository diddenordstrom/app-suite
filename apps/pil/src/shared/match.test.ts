import { describe, expect, it } from "vitest";
import { parseDart } from "./dart";
import { legStarter, type MatchEvent, orderByBull, orderPlayers, tapBull, undo } from "./match";

const dart = (l: string): MatchEvent => ({ type: "dart", dart: parseDart(l) });
const end: MatchEvent = { type: "endTurn" };

describe("undo", () => {
  it("removes the last dart", () => {
    expect(undo([dart("20"), dart("T20")])).toEqual([dart("20")]);
  });
  it("removes trailing endTurn events along with the dart", () => {
    expect(undo([dart("20"), dart("5"), end, end])).toEqual([dart("20")]);
  });
  it("returns empty for empty or dart-less lists", () => {
    expect(undo([])).toEqual([]);
    expect(undo([end])).toEqual([]);
  });
  it("does not mutate the input", () => {
    const ev = [dart("20"), end];
    undo(ev);
    expect(ev).toHaveLength(2);
  });
});

describe("legStarter", () => {
  it("rotates per leg", () => {
    expect([0, 1, 2, 3, 4].map((i) => legStarter(i, 3))).toEqual([0, 1, 2, 0, 1]);
    expect(legStarter(5, 1)).toBe(0);
  });
});

describe("orderPlayers", () => {
  const players = ["a", "b", "c", "d"];
  const seeded = (seq: number[]) => {
    let i = 0;
    return () => seq[i++ % seq.length];
  };
  it("keeps list order", () => {
    expect(orderPlayers(players, "list", () => 0)).toEqual(players);
  });
  it("shuffles deterministically with the injected rng and does not mutate", () => {
    const a = orderPlayers(players, "random", seeded([0.1, 0.6, 0.9]));
    const b = orderPlayers(players, "random", seeded([0.1, 0.6, 0.9]));
    expect(a).toEqual(b);
    expect([...a].sort()).toEqual(players);
    expect(players).toEqual(["a", "b", "c", "d"]);
    // rng always 0: each position swaps with index 0
    expect(orderPlayers(players, "random", () => 0)).toEqual(["b", "c", "d", "a"]);
  });
});

describe("orderByBull", () => {
  it("puts tapped first, then the rest in list order (last is filled in)", () => {
    expect(orderByBull(["a", "b", "c", "d"], ["c", "a", "d"])).toEqual(["c", "a", "d", "b"]);
    expect(orderByBull(["a", "b"], ["b"])).toEqual(["b", "a"]);
    expect(orderByBull(["a", "b"], [])).toEqual(["a", "b"]);
  });
});

describe("tapBull", () => {
  const run = (players: string[], taps: string[]) => taps.reduce<string[]>((t, p) => tapBull(players, t, p), []);

  it("completes the order after players-1 taps (2 players)", () => {
    expect(run(["a", "b"], ["b"])).toEqual(["b", "a"]);
  });
  it("completes the order after players-1 taps (3 players)", () => {
    expect(run(["a", "b", "c"], ["c"])).toEqual(["c"]);
    expect(run(["a", "b", "c"], ["c", "a"])).toEqual(["c", "a", "b"]);
  });
  it("completes the order after players-1 taps (4 players)", () => {
    expect(run(["a", "b", "c", "d"], ["c", "a"])).toEqual(["c", "a"]);
    expect(run(["a", "b", "c", "d"], ["c", "a", "d"])).toEqual(["c", "a", "d", "b"]);
  });
  it("ignores a tap on an already ranked player", () => {
    const part = run(["a", "b", "c", "d"], ["c", "a"]);
    expect(tapBull(["a", "b", "c", "d"], part, "c")).toBe(part);
  });
  it("ignores any tap once the order is complete, including the auto-filled last player", () => {
    const full = run(["a", "b", "c", "d"], ["c", "a", "d"]);
    expect(tapBull(["a", "b", "c", "d"], full, "b")).toBe(full);
    expect(tapBull(["a", "b", "c", "d"], full, "c")).toBe(full);
  });
});
