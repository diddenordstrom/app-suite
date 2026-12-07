import { describe, expect, it } from "vitest";
import { parseDart } from "./dart";
import { type MatchEvent, undo } from "./match";
import { playX01, type X01Config } from "./x01";

const ev = (s: string): MatchEvent[] =>
  s.split(/\s+/).filter(Boolean).map((t) => (t === "|" ? { type: "endTurn" } : { type: "dart", dart: parseDart(t) }));
const cfg = (o: Partial<X01Config> = {}): X01Config => ({
  start: 501,
  out: "double",
  legsToWin: 1,
  players: [{ id: "a" }, { id: "b" }],
  ...o,
});
const solo = (o: Partial<X01Config> = {}) => cfg({ players: [{ id: "a" }], ...o });
/** Player 0 throws the given turns; player 1 answers each with "1 1 1" (-3). */
const duo = (...turns: string[]) => turns.map((t) => `${t} 1 1 1`).join(" ");

const TO_141 = "T20 T20 T20 T20 T20 T20"; // two turns, 501 -> 141
const TO_21 = `${TO_141} T20 T20`; // third turn in progress, 141 -> 21

describe("basic flow", () => {
  it("plays a 9-darter for one player", () => {
    const s = playX01(solo(), ev("T20 T20 T20 T20 T20 T20 T20 T19 D12"));
    expect(s.finished).toBe(true);
    expect(s.matchWinner).toBe(0);
    expect(s.legsWon).toEqual([1]);
    expect(s.remaining).toEqual([0]);
    expect(s.legs[0].winner).toBe(0);
    expect(s.legs[0].turns.map((t) => t.scored)).toEqual([180, 180, 141]);
    expect(s.legs[0].turns[2]).toMatchObject({ checkout: true, bust: false, startRemaining: 141 });
    expect(s.average[0]).toBe(501 / 3);
  });

  it("starts with the first player and an empty turn", () => {
    const s = playX01(cfg(), []);
    expect(s.current).toEqual({ player: 0, dartsThrown: 0 });
    expect(s.remaining).toEqual([501, 501]);
    expect(s.average).toEqual([0, 0]);
    expect(s.lastTurn).toBeUndefined();
    expect(s.finished).toBe(false);
    expect(s.legIndex).toBe(0);
  });

  it("rotates players after three darts", () => {
    let s = playX01(cfg(), ev("20 20"));
    expect(s.current).toEqual({ player: 0, dartsThrown: 2 });
    expect(s.currentTurnDarts).toHaveLength(2);
    expect(s.remaining[0]).toBe(461);
    s = playX01(cfg(), ev("20 20 20 T20"));
    expect(s.current).toEqual({ player: 1, dartsThrown: 1 });
    expect(s.remaining).toEqual([441, 441]);
    expect(s.lastTurn).toMatchObject({ player: 0, scored: 60 });
    s = playX01(cfg(), ev("20 20 20 1 1 1 5"));
    expect(s.current).toEqual({ player: 0, dartsThrown: 1 });
    expect(s.remaining).toEqual([436, 498]);
  });

  it("plays from 301", () => {
    expect(playX01(solo({ start: 301 }), []).remaining).toEqual([301]);
    const s = playX01(solo({ start: 301 }), ev("T20 T20 T20 T20 T19 D2"));
    expect(s.legs[0].turns.map((t) => t.scored)).toEqual([180, 121]);
    expect(s.finished).toBe(true);
  });

  it("throws on invalid darts", () => {
    expect(() => playX01(cfg(), [{ type: "dart", dart: { segment: 25, multiplier: 3 } }])).toThrow();
  });

  it("does not mutate the event list and is deterministic", () => {
    const events = ev("T20 T20 20 5");
    const copy = structuredClone(events);
    expect(playX01(cfg(), events)).toEqual(playX01(cfg(), events));
    expect(events).toEqual(copy);
  });
});

describe("bust and out rules", () => {
  it("busts below zero and reverts the score", () => {
    const s = playX01(solo(), ev(`${TO_21} T20`));
    expect(s.remaining).toEqual([141]);
    expect(s.legs[0].turns[2]).toMatchObject({ bust: true, scored: 0, startRemaining: 141, checkout: false });
    expect(s.legs[0].turns[2].darts).toHaveLength(3);
    expect(s.finished).toBe(false);
  });

  it("the bust reverts the whole turn, not just the last dart", () => {
    expect(playX01(solo(), ev(`${TO_21} T20`)).remaining[0]).toBe(141);
  });

  it("busts on 1 left with double and master out but not with single out", () => {
    for (const out of ["double", "master"] as const) {
      const s = playX01(solo({ out }), ev(`${TO_21} 20`));
      expect(s.legs[0].turns[2]).toMatchObject({ bust: true, scored: 0 });
      expect(s.remaining).toEqual([141]);
    }
    const single = playX01(solo({ out: "single" }), ev(`${TO_21} 20`));
    expect(single.legs[0].turns[2].bust).toBe(false);
    expect(single.remaining).toEqual([1]);
    expect(playX01(solo({ out: "single" }), ev(`${TO_21} 20 1`)).finished).toBe(true);
  });

  it("busts when finishing on a single or treble under double out", () => {
    const treble = playX01(solo(), ev(`${TO_21} T7`));
    expect(treble.legs[0].turns[2]).toMatchObject({ bust: true, scored: 0 });
    expect(treble.remaining).toEqual([141]);
    expect(treble.finished).toBe(false);
    // 20 left, single 20 under double out
    const single = playX01(solo(), ev(`${TO_141} T20 T20 1 20`));
    expect(single.legs[0].turns[3].bust).toBe(true);
    expect(playX01(solo(), ev(`${TO_141} T20 T20 1 D10`)).finished).toBe(true);
  });

  it("single out finishes on any dart", () => {
    expect(playX01(solo({ out: "single" }), ev(`${TO_21} T7`)).finished).toBe(true);
  });

  it("master out allows a treble finish", () => {
    const s = playX01(solo({ out: "master" }), ev(`${TO_21} T7`));
    expect(s.finished).toBe(true);
    expect(s.legs[0].turns[2].checkout).toBe(true);
    expect(playX01(solo({ out: "master" }), ev(`${TO_141} T20 T20 1 D10`)).finished).toBe(true);
    // a plain single does not finish under master out
    expect(playX01(solo({ out: "master" }), ev(`${TO_141} T20 T20 1 20`)).legs[0].turns[3].bust).toBe(true);
  });

  // 141 - T19 (57) - D17 (34) = 50 left, third dart of turn 3 pending
  const TO_50 = `${TO_141} T19 D17`;

  it("inner bull is a double finish, outer bull is not", () => {
    expect(playX01(solo(), ev(TO_50)).remaining).toEqual([50]);
    expect(playX01(solo(), ev(`${TO_50} Bull`)).finished).toBe(true);
    // outer bull leaves 25 under double out; a second 25 then reaches zero on a non-double: bust
    const outer = playX01(solo(), ev(`${TO_50} 25 25`));
    expect(outer.finished).toBe(false);
    expect(outer.legs[0].turns[3]).toMatchObject({ bust: true, darts: [parseDart("25")] });
    expect(outer.remaining).toEqual([25]);
    expect(playX01(solo({ out: "single" }), ev(`${TO_50} 25 25`)).finished).toBe(true);
    expect(playX01(solo({ out: "master" }), ev(`${TO_50} Bull`)).finished).toBe(true);
  });

  it("bust ends the turn after 1 or 2 darts and the next dart goes to the next player", () => {
    // p0 at 20 with a fresh turn: T20 busts on the first dart
    const pre = duo("T20 T20 T20", "T20 T20 T20", "T20 T20 1");
    let s = playX01(cfg(), ev(`${pre} T20`));
    expect(s.legs[0].turns.at(-1)).toMatchObject({ player: 0, bust: true, darts: [parseDart("T20")] });
    expect(s.current).toEqual({ player: 1, dartsThrown: 0 });
    s = playX01(cfg(), ev(`${pre} T20 5`));
    expect(s.current).toEqual({ player: 1, dartsThrown: 1 });
    expect(s.remaining).toEqual([20, 501 - 9 - 5]);
    // bust on the second dart: 20 -> 15 -> bust
    s = playX01(cfg(), ev(`${pre} 5 T20 5`));
    expect(s.legs[0].turns.at(-1)).toMatchObject({ player: 0, bust: true });
    expect(s.legs[0].turns.at(-1)?.darts).toHaveLength(2);
    expect(s.current).toEqual({ player: 1, dartsThrown: 1 });
    expect(s.remaining[0]).toBe(20);
  });
});

describe("endTurn", () => {
  it("passes with zero darts", () => {
    const s = playX01(cfg(), ev("|"));
    expect(s.current).toEqual({ player: 1, dartsThrown: 0 });
    expect(s.lastTurn).toMatchObject({ player: 0, darts: [], scored: 0, bust: false });
    expect(s.average).toEqual([0, 0]);
  });

  it("passes after 1 and 2 darts", () => {
    let s = playX01(cfg(), ev("20 | 5"));
    expect(s.remaining).toEqual([481, 496]);
    expect(s.current).toEqual({ player: 1, dartsThrown: 1 });
    expect(s.lastTurn).toMatchObject({ player: 0, scored: 20, darts: [parseDart("20")] });
    s = playX01(cfg(), ev("20 20 | 5 | 1"));
    expect(s.remaining).toEqual([460, 496]);
    expect(s.current).toEqual({ player: 0, dartsThrown: 1 });
    expect(s.legs[0].turns).toHaveLength(2);
  });

  it("counts only darts actually thrown in the average", () => {
    const s = playX01(cfg(), ev("T20 | 5 5 5"));
    expect(s.average).toEqual([180, 15]);
  });
});

describe("averages", () => {
  it("counts bust turns' darts with zero points", () => {
    const s = playX01(cfg({ start: 301 }), ev(duo("T20 T20 T20", "T20 T20")));
    // p0: 180 in 3 darts, then bust on 2nd dart of turn 2 (121 -> 61 -> 1)
    expect(s.legs[0].turns[2]).toMatchObject({ player: 0, bust: true });
    expect(s.average[0]).toBeCloseTo((180 / 5) * 3);
    expect(s.average[1]).toBe(3);
  });

  it("spans legs", () => {
    const s = playX01(cfg({ start: 301, out: "single", legsToWin: 2 }), ev("T20 T20 T20 1 1 1 T20 T20 1 5"));
    expect(s.average[0]).toBeCloseTo((301 / 6) * 3);
  });
});

describe("legs and match", () => {
  const leg = "T20 T20 T20 1 1 1 T20 T20 1"; // the throwing player checks out 301 in 6 darts (single out)
  const c = cfg({ start: 301, out: "single", legsToWin: 2 });

  it("a leg win starts the next leg on the next dart with a rotated starter", () => {
    let s = playX01(c, ev(leg));
    expect(s.legs[0].winner).toBe(0);
    expect(s.legsWon).toEqual([1, 0]);
    expect(s.finished).toBe(false);
    expect(s.current).toEqual({ player: 1, dartsThrown: 0 });
    expect(s.legIndex).toBe(0);
    s = playX01(c, ev(`${leg} 20`));
    expect(s.legs).toHaveLength(2);
    expect(s.legIndex).toBe(1);
    expect(s.legs[1].starter).toBe(1);
    expect(s.remaining).toEqual([301, 281]);
    expect(s.current).toEqual({ player: 1, dartsThrown: 1 });
  });

  it("first to 2: starter rotates and match ends with a winner", () => {
    const p1leg = leg; // player 1 starts leg 2 and wins it
    const events = `${leg} ${p1leg} ${leg}`;
    const s = playX01(c, ev(events));
    expect(s.legs.map((l) => l.starter)).toEqual([0, 1, 0]);
    expect(s.legs.map((l) => l.winner)).toEqual([0, 1, 0]);
    expect(s.legsWon).toEqual([2, 1]);
    expect(s.matchWinner).toBe(0);
    expect(s.finished).toBe(true);
  });

  it("ignores events after the match is finished", () => {
    const base = ev(`${leg} ${leg} ${leg}`);
    const finished = playX01(c, base);
    expect(finished.finished).toBe(true);
    const extra = playX01(c, [...base, ...ev("T20 | 5 5")]);
    expect(extra).toEqual(finished);
  });

  it("first to 1 ends immediately", () => {
    const s = playX01(cfg({ start: 301, out: "single", legsToWin: 1 }), ev(leg));
    expect(s.matchWinner).toBe(0);
    expect(s.finished).toBe(true);
  });

  it("endTurn between legs does nothing", () => {
    const s = playX01(c, ev(`${leg} |`));
    expect(s.current).toEqual({ player: 1, dartsThrown: 0 });
    expect(s.legs[0].turns).toHaveLength(3);
  });
});

describe("undo by replay", () => {
  const replayUndo = (config: X01Config, s: string) => playX01(config, undo(ev(s)));

  it("takes back a single dart", () => {
    expect(replayUndo(cfg(), "20 5 T20")).toEqual(playX01(cfg(), ev("20 5")));
    const s = replayUndo(cfg(), "20 5");
    expect(s.current).toEqual({ player: 0, dartsThrown: 1 });
    expect(s.remaining[0]).toBe(481);
  });

  it("works across a turn boundary", () => {
    let events = ev("20 20 20 5");
    events = undo(events);
    let s = playX01(cfg(), events);
    expect(s.current).toEqual({ player: 1, dartsThrown: 0 });
    events = undo(events);
    s = playX01(cfg(), events);
    expect(s.current).toEqual({ player: 0, dartsThrown: 2 });
    expect(s.remaining).toEqual([461, 501]);
    expect(s.legs[0].turns).toHaveLength(0);
  });

  it("works across a bust", () => {
    const pre = duo("T20 T20 T20", "T20 T20 T20", "T20 T20 1");
    const bust = playX01(cfg(), ev(`${pre} T20`));
    expect(bust.legs[0].turns.at(-1)?.bust).toBe(true);
    const s = replayUndo(cfg(), `${pre} T20`);
    expect(s.legs[0].turns.at(-1)?.bust).toBe(false);
    expect(s.current).toEqual({ player: 0, dartsThrown: 0 });
    expect(s.remaining[0]).toBe(20);
  });

  it("un-wins a leg right after it is won", () => {
    const c = cfg({ start: 301, out: "single", legsToWin: 2 });
    const leg = "T20 T20 T20 1 1 1 T20 T20 1";
    const won = playX01(c, ev(leg));
    expect(won.legsWon).toEqual([1, 0]);
    const s = replayUndo(c, leg);
    expect(s.legsWon).toEqual([0, 0]);
    expect(s.legs).toHaveLength(1);
    expect(s.legs[0].winner).toBeUndefined();
    expect(s.legIndex).toBe(0);
    expect(s.current).toEqual({ player: 0, dartsThrown: 2 });
    expect(s.remaining).toEqual([1, 298]);
    // un-winning the deciding leg reopens the match
    const m = `${leg} ${leg} ${leg}`;
    expect(playX01(c, ev(m)).finished).toBe(true);
    const reopened = replayUndo(c, m);
    expect(reopened.finished).toBe(false);
    expect(reopened.matchWinner).toBeUndefined();
    expect(reopened.legsWon).toEqual([1, 1]);
  });

  it("removes trailing endTurn events", () => {
    expect(replayUndo(cfg(), "20 5 |")).toEqual(playX01(cfg(), ev("20")));
    expect(undo(ev("20 5 | |"))).toEqual(ev("20"));
  });

  it("undo of nothing leaves the empty match", () => {
    expect(playX01(cfg(), undo([]))).toEqual(playX01(cfg(), []));
  });
});
