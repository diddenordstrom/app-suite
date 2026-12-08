import { describe, expect, it } from "vitest";
import { type Dart, dartScore, isValidDart } from "./dart";
import { suggestCheckout, type OutRule } from "./checkout";
import { expandGhost, type GhostX01Config, ghostTurn, hashString, mulberry32, replayX01, x01ConfigOf } from "./ghost";
import { type MatchEvent, undo } from "./match";
import { playX01 } from "./x01";

const OUTS: OutRule[] = ["single", "double", "master"];
const PROFILES = [{ average: 25, checkout: 0.1 }, { average: 55, checkout: 0.3 }, { average: 100, checkout: 0.9 }, { average: 180, checkout: 1 }];
const sum = (ds: Dart[]) => ds.reduce((n, d) => n + dartScore(d), 0);

describe("ghostTurn", () => {
  it("always throws valid darts that never bust, for every remaining score and out rule", () => {
    let seed = 1;
    for (const out of OUTS) {
      for (let remaining = 2; remaining <= 501; remaining++) {
        const profile = PROFILES[remaining % PROFILES.length];
        const darts = ghostTurn(remaining, out, profile, mulberry32(seed++));
        expect(darts.length).toBeGreaterThanOrEqual(1);
        expect(darts.length).toBeLessThanOrEqual(3);
        expect(darts.every(isValidDart)).toBe(true);
        let left = remaining;
        darts.forEach((d, i) => {
          left -= dartScore(d);
          const finishing = left === 0;
          expect(left).toBeGreaterThanOrEqual(out === "single" ? 0 : finishing ? 0 : 2);
          if (finishing) {
            expect(i).toBe(darts.length - 1);
            expect(out === "single" || d.multiplier === 2 || (out === "master" && d.multiplier === 3)).toBe(true);
          }
        });
        if (left > 0) expect(darts).toHaveLength(3);
      }
    }
  });

  it("composes scores around the average", () => {
    const rng = mulberry32(7);
    const scores = Array.from({ length: 600 }, () => sum(ghostTurn(501, "double", { average: 60, checkout: 0.3 }, rng)));
    const mean = scores.reduce((a, b) => a + b, 0) / scores.length;
    expect(mean).toBeGreaterThan(55);
    expect(mean).toBeLessThan(65);
    expect(Math.max(...scores)).toBeLessThanOrEqual(180);
  });

  it("is deterministic for a seed", () => {
    for (const r of [501, 170, 40, 7]) {
      const a = ghostTurn(r, "double", PROFILES[1], mulberry32(hashString(`m:${r}`)));
      const b = ghostTurn(r, "double", PROFILES[1], mulberry32(hashString(`m:${r}`)));
      expect(a).toEqual(b);
    }
  });

  it("throws the route on a sure checkout and misses the double on a sure failure", () => {
    expect(ghostTurn(40, "double", { average: 50, checkout: 1 }, () => 0.5)).toEqual(suggestCheckout(40, 3, "double"));
    const fail = ghostTurn(40, "double", { average: 50, checkout: 0 }, () => 0.99);
    expect(fail).toHaveLength(3);
    expect(sum(fail)).toBeLessThanOrEqual(38);
  });

  it("lowers the chance for longer routes", () => {
    // 170 needs three darts: p x 0.3. A draw of 0.4 passes a 1-dart finish at p = 0.5 but not 3 darts.
    const profile = { average: 50, checkout: 0.5 };
    expect(ghostTurn(40, "double", profile, () => 0.4)).toHaveLength(1);
    expect(sum(ghostTurn(170, "double", profile, () => 0.4))).not.toBe(170);
  });
});

const cfg = (over: Partial<GhostX01Config> = {}): GhostX01Config => ({
  start: 301,
  out: "double",
  legsToWin: 1,
  players: [{ id: "me" }, { id: "ghost" }],
  ghost: { index: 1, average: 60, checkout: 0.5 },
  ...over,
});
const dart = (segment: number, multiplier: 0 | 1 | 2 | 3): MatchEvent => ({ type: "dart", dart: { segment, multiplier } });
const ghostDarts = (events: MatchEvent[], c = cfg()) => {
  const state = playX01(c, events);
  return state.legs.flatMap((l) => l.turns).filter((t) => t.player === 1).map((t) => t.darts);
};

describe("expandGhost", () => {
  it("inserts a ghost turn after each human turn", () => {
    const human = [dart(20, 1), dart(20, 1), dart(20, 1), dart(5, 1), dart(5, 1), dart(5, 1)];
    const all = expandGhost(cfg(), human, "m1");
    const s = playX01(cfg(), all);
    expect(s.legs[0].turns.map((t) => t.player)).toEqual([0, 1, 0, 1]);
    expect(s.current.player).toBe(0);
  });

  it("replays identical ghost turns after undo and redo", () => {
    const human: MatchEvent[] = [];
    for (let i = 0; i < 9; i++) human.push(dart(20, 1));
    const before = ghostDarts(expandGhost(cfg(), human, "m2"));
    const undone = undo(human);
    expect(ghostDarts(expandGhost(cfg(), undone, "m2"))).toEqual(before.slice(0, 2));
    expect(ghostDarts(expandGhost(cfg(), [...undone, dart(20, 1)], "m2"))).toEqual(before);
    expect(expandGhost(cfg(), human, "m2")).toEqual(expandGhost(cfg(), human, "m2"));
    expect(expandGhost(cfg(), human, "other")).not.toEqual(expandGhost(cfg(), human, "m2"));
  });

  it("finishes a full simulated leg", () => {
    // The human throws 26 a turn (never finishes); the ghost has to get there.
    const human: MatchEvent[] = [];
    for (let guard = 0; guard < 200 && !playX01(cfg(), expandGhost(cfg(), human, "leg")).finished; guard++)
      human.push(dart(20, 1), dart(5, 1), dart(1, 1));
    const s = playX01(cfg(), expandGhost(cfg(), human, "leg"));
    expect(s.finished).toBe(true);
    expect(s.matchWinner).toBe(1);
    expect(s.legs[0].turns.every((t) => !t.bust || t.player === 0)).toBe(true);
  });

  it("waits for the next-leg end-turn when the ghost starts a leg, and rejects a dart on its turn", () => {
    const c = cfg({ start: 301, out: "single", ghost: { index: 1, average: 1, checkout: 0 } });
    // 301 single out: T20 x3 = 180, then 121 = T20 T20 + 1.
    const win: MatchEvent[] = [dart(20, 3), dart(20, 3), dart(20, 3), dart(20, 3), dart(20, 3), dart(1, 1)];
    const cfg2 = { ...c, legsToWin: 2 as const };
    const afterWin = expandGhost(cfg2, win, "w");
    const s = playX01(cfg2, afterWin);
    expect(s.legs).toHaveLength(1);
    expect(s.legs[0].winner).toBe(0);
    expect(s.current.player).toBe(1);
    expect(() => expandGhost(cfg2, [...win, dart(20, 1)], "w")).toThrow();
    const next = playX01(cfg2, expandGhost(cfg2, [...win, { type: "endTurn" }], "w"));
    expect(next.legs).toHaveLength(2);
    expect(next.legs[1].turns[0].player).toBe(1);
    expect(next.current.player).toBe(0);
  });
});

describe("replayX01", () => {
  it("expands for a ghost match and is plain playX01 otherwise", () => {
    const base = { id: "x", game: "301" as const, out: "double" as const, legsToWin: 1 as const, events: [dart(20, 1), dart(20, 1), dart(20, 1)] };
    const solo = replayX01({ ...base, players: [{ playerId: "a" }] });
    expect(solo.legs[0].turns).toHaveLength(1);
    const withGhost = replayX01({ ...base, players: [{ playerId: "a" }, { ghost: { average: 50, checkout: 0.2, label: "form" } }] });
    expect(withGhost.legs[0].turns.map((t) => t.player)).toEqual([0, 1]);
    expect(x01ConfigOf({ ...base, players: [{ playerId: "a" }] }).ghost).toBeUndefined();
  });
});
