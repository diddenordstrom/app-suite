import { describe, expect, it } from "vitest";
import { type Dart, dartScore, isValidDart } from "./dart";
import { suggestCheckout, type OutRule } from "./checkout";
import { CRICKET_TARGETS, marksOf, playCricket } from "./cricket";
import {
  cricketConfigOf,
  cricketGhostTurn,
  expandCricketGhost,
  expandGhost,
  type GhostCricketConfig,
  type GhostX01Config,
  ghostTurn,
  hashString,
  mulberry32,
  replayCricket,
  replayX01,
  x01ConfigOf,
} from "./ghost";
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

const fresh = (n = 2) => ({
  marks: Array.from({ length: n }, () => Object.fromEntries(CRICKET_TARGETS.map((t) => [t, 0])) as Record<number, number>),
  points: Array.from({ length: n }, () => 0),
});
const marksIn = (ds: Dart[]) => ds.reduce((n, d) => n + (marksOf(d)?.marks ?? 0), 0);

describe("cricketGhostTurn", () => {
  it("throws valid darts, at most three", () => {
    for (let seed = 1; seed <= 500; seed++) {
      const darts = cricketGhostTurn(fresh(), 1, { mpr: (seed % 10) * 0.9 }, mulberry32(seed));
      expect(darts.length).toBeGreaterThanOrEqual(1);
      expect(darts.length).toBeLessThanOrEqual(3);
      expect(darts.every(isValidDart)).toBe(true);
    }
  });

  it("is deterministic for a seed", () => {
    const a = cricketGhostTurn(fresh(), 1, { mpr: 3 }, mulberry32(hashString("m:0")));
    expect(cricketGhostTurn(fresh(), 1, { mpr: 3 }, mulberry32(hashString("m:0")))).toEqual(a);
  });

  it("aims at the highest open number, and hits it every time with a certain ghost", () => {
    // Hit chance is capped at 0.95, so a draw of 0 hits and a draw of 0.999 misses.
    const hit = (() => { const seq = [0, 0, 0, 0, 0, 0]; let i = 0; return () => seq[i++]; })();
    const darts = cricketGhostTurn(fresh(), 1, { mpr: 9 }, hit);
    expect(darts).toEqual([{ segment: 20, multiplier: 1 }, { segment: 20, multiplier: 1 }, { segment: 20, multiplier: 1 }]);
    // Having closed the 20, the next dart goes at the 19.
    const state = fresh();
    state.marks[1][20] = 3;
    state.marks[0][20] = 3;
    expect(cricketGhostTurn(state, 1, { mpr: 9 }, () => 0)[0].segment).toBe(19);
  });

  it("aims at a closed number the opponent has open while behind, and not while ahead", () => {
    const state = fresh();
    state.marks[1][20] = 3;
    const behind = cricketGhostTurn(state, 1, { mpr: 9 }, () => 0);
    expect(behind[0].segment).toBe(20);
    state.points[1] = 40;
    expect(cricketGhostTurn(state, 1, { mpr: 9 }, () => 0)[0].segment).toBe(19);
  });

  it("with everything closed aims at what scores, and stops when the leg is won", () => {
    const state = fresh();
    for (const t of CRICKET_TARGETS) state.marks[1][t] = 3;
    state.marks[0][20] = 3;
    state.marks[0][19] = 3;
    state.points[0] = 20;
    // Behind with all closed: the 18 is the highest number the opponent has open.
    expect(cricketGhostTurn(state, 1, { mpr: 9 }, () => 0)[0].segment).toBe(18);
    // A single 18 scores 18, still behind by 2, the second dart levels it and wins.
    state.points[0] = 30;
    expect(cricketGhostTurn(state, 1, { mpr: 9 }, () => 0)).toHaveLength(2);
  });

  it("misses land on the neighbouring board numbers", () => {
    const state = fresh();
    const neighbours = new Set<number>();
    for (let i = 0; i < 200; i++) for (const d of cricketGhostTurn(state, 1, { mpr: 0 }, mulberry32(i))) neighbours.add(d.segment);
    // mpr 0 still hits 5 % of the time, so 20 shows up; every miss is a neighbour of 20, then of 19 after it closes (never here).
    expect([...neighbours].sort((a, b) => a - b)).toEqual([1, 5, 20]);
    // A missed bull is a random single number.
    const done = fresh();
    for (const t of CRICKET_TARGETS.slice(0, 6)) done.marks[1][t] = 3;
    done.points[1] = 10; // ahead, so it goes for the bull
    const bull = new Set<number>();
    for (let i = 0; i < 300; i++) for (const d of cricketGhostTurn(done, 1, { mpr: 0 }, mulberry32(i))) { bull.add(d.segment); expect(d.multiplier === 1 || d.segment === 25).toBe(true); }
    expect(bull.size).toBeGreaterThan(15);
  });

  it.each([2, 3])("averages its mpr over many turns on a fresh state (%s)", (mpr) => {
    const rng = mulberry32(99);
    let marks = 0;
    const turns = 6000;
    for (let i = 0; i < turns; i++) marks += marksIn(cricketGhostTurn(fresh(), 1, { mpr }, rng));
    expect(marks / turns).toBeGreaterThan(mpr * 0.85);
    expect(marks / turns).toBeLessThan(mpr * 1.15);
  });
});

const ccfg = (over: Partial<GhostCricketConfig> = {}): GhostCricketConfig => ({
  legsToWin: 1,
  players: [{ id: "me" }, { id: "ghost" }],
  ghost: { index: 1, mpr: 3 },
  ...over,
});
const ghostTurnsOf = (events: MatchEvent[], c = ccfg()) =>
  playCricket(c, events).legs.flatMap((l) => l.turns).filter((t) => t.player === 1).map((t) => t.darts);

describe("expandCricketGhost", () => {
  it("inserts a ghost turn after each human turn", () => {
    const human = [dart(20, 1), dart(20, 1), dart(20, 1), dart(19, 1), dart(19, 1), dart(19, 1)];
    const s = playCricket(ccfg(), expandCricketGhost(ccfg(), human, "c1"));
    expect(s.legs[0].turns.map((t) => t.player)).toEqual([0, 1, 0, 1]);
    expect(s.current.player).toBe(0);
  });

  it("replays identical ghost turns after undo and redo", () => {
    const human: MatchEvent[] = [];
    for (let i = 0; i < 9; i++) human.push(dart(1, 1));
    const before = ghostTurnsOf(expandCricketGhost(ccfg(), human, "c2"));
    expect(before).toHaveLength(3);
    const undone = undo(human);
    expect(ghostTurnsOf(expandCricketGhost(ccfg(), undone, "c2"))).toEqual(before.slice(0, 2));
    expect(ghostTurnsOf(expandCricketGhost(ccfg(), [...undone, dart(1, 1)], "c2"))).toEqual(before);
    expect(expandCricketGhost(ccfg(), human, "c2")).toEqual(expandCricketGhost(ccfg(), human, "c2"));
    expect(expandCricketGhost(ccfg(), human, "other")).not.toEqual(expandCricketGhost(ccfg(), human, "c2"));
  });

  it.each([1, 4])("finishes a simulated leg in a sane number of rounds at mpr %s", (mpr) => {
    const c = ccfg({ ghost: { index: 1, mpr } });
    const human: MatchEvent[] = [];
    let s = playCricket(c, expandCricketGhost(c, human, `leg${mpr}`));
    for (let guard = 0; guard < 200 && !s.finished; guard++) {
      human.push(dart(1, 1), dart(1, 1), dart(1, 1)); // the human never scores
      s = playCricket(c, expandCricketGhost(c, human, `leg${mpr}`));
    }
    expect(s.finished).toBe(true);
    expect(s.matchWinner).toBe(1);
    const rounds = s.legs[0].turns.filter((t) => t.player === 1).length;
    expect(rounds).toBeLessThanOrEqual(mpr === 1 ? 60 : 16);
    expect(rounds).toBeGreaterThanOrEqual(3);
  });

  it("waits for the next-leg end-turn when the ghost starts a leg, and rejects a dart on its turn", () => {
    const c = ccfg({ legsToWin: 2 });
    const win: MatchEvent[] = [];
    for (const t of CRICKET_TARGETS) win.push(...(t === 25 ? [dart(25, 2), dart(25, 1)] : [dart(t, 3)]));
    // Three darts a turn: T20 T19 T18 | T17 T16 T15 | Bull 25 | and the ghost's turns come between.
    const s = playCricket(c, expandCricketGhost(c, win, "w"));
    expect(s.legs[0].winner).toBe(0);
    expect(s.legs).toHaveLength(1);
    expect(s.current.player).toBe(1);
    expect(() => expandCricketGhost(c, [...win, dart(20, 1)], "w")).toThrow();
    const next = playCricket(c, expandCricketGhost(c, [...win, { type: "endTurn" }], "w"));
    expect(next.legs).toHaveLength(2);
    expect(next.legs[1].turns[0].player).toBe(1);
    expect(next.current.player).toBe(0);
  });
});

describe("replayCricket", () => {
  const base = { id: "x", legsToWin: 1 as const, events: [dart(20, 3), dart(19, 3), dart(18, 3)] };
  it("expands for a Cricket ghost and is plain playCricket otherwise", () => {
    expect(replayCricket({ ...base, players: [{ playerId: "a" }] }).legs[0].turns).toHaveLength(1);
    const withGhost = replayCricket({ ...base, players: [{ playerId: "a" }, { ghost: { game: "cricket", mpr: 2, label: "form" } }] });
    expect(withGhost.legs[0].turns.map((t) => t.player)).toEqual([0, 1]);
    expect(cricketConfigOf({ ...base, players: [{ playerId: "a" }] }).ghost).toBeUndefined();
  });
});

describe("ghosts stored before Cricket had one", () => {
  it("replay as x01 ghosts when they have no game", () => {
    const base = { id: "x", game: "301" as const, out: "double" as const, legsToWin: 1 as const, events: [dart(20, 1), dart(20, 1), dart(20, 1)] };
    const old = replayX01({ ...base, players: [{ playerId: "a" }, { ghost: { average: 50, checkout: 0.2, label: "form" } }] });
    const named = replayX01({ ...base, players: [{ playerId: "a" }, { ghost: { game: "x01", average: 50, checkout: 0.2, label: "form" } }] });
    expect(old.legs[0].turns.map((t) => t.player)).toEqual([0, 1]);
    expect(old).toEqual(named);
    expect(x01ConfigOf({ ...base, players: [{ playerId: "a" }, { ghost: { game: "cricket", mpr: 2, label: "form" } }] }).ghost).toBeUndefined();
  });
});
