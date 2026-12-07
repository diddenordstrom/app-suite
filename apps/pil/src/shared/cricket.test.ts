import { describe, expect, it } from "vitest";
import { parseDart } from "./dart";
import { type MatchEvent, undo } from "./match";
import { CRICKET_TARGETS, type CricketConfig, marksOf, playCricket } from "./cricket";

const ev = (s: string): MatchEvent[] =>
  s.split(/\s+/).filter(Boolean).map((t) => (t === "|" ? { type: "endTurn" } : { type: "dart", dart: parseDart(t) }));
const cfg = (o: Partial<CricketConfig> = {}): CricketConfig => ({
  legsToWin: 1,
  players: [{ id: "a" }, { id: "b" }],
  ...o,
});
const solo = (o: Partial<CricketConfig> = {}) => cfg({ players: [{ id: "a" }], ...o });
/** Player 0 closes everything in 8 darts while player 1 throws blanks (no points for either). */
const A_WIN = "T20 T19 T18 1 1 1 T17 T16 T15 1 1 1 Bull 25";

describe("marksOf", () => {
  it("maps singles, doubles and trebles on targets", () => {
    expect(marksOf(parseDart("20"))).toEqual({ target: 20, marks: 1 });
    expect(marksOf(parseDart("D16"))).toEqual({ target: 16, marks: 2 });
    expect(marksOf(parseDart("T15"))).toEqual({ target: 15, marks: 3 });
  });
  it("maps outer and inner bull", () => {
    expect(marksOf(parseDart("25"))).toEqual({ target: 25, marks: 1 });
    expect(marksOf(parseDart("Bull"))).toEqual({ target: 25, marks: 2 });
  });
  it("returns null off-target and for a miss", () => {
    expect(marksOf(parseDart("T14"))).toBeNull();
    expect(marksOf(parseDart("1"))).toBeNull();
    expect(marksOf(parseDart("Miss"))).toBeNull();
  });
});

describe("marks and scoring", () => {
  it("closes a number with a treble", () => {
    const s = playCricket(cfg(), ev("T20"));
    expect(s.marks[0][20]).toBe(3);
    expect(s.points).toEqual([0, 0]);
    expect(s.currentTurnDarts).toHaveLength(1);
  });

  it("scores extra marks while an opponent is open", () => {
    const s = playCricket(cfg(), ev("T20 20 D20"));
    expect(s.marks[0][20]).toBe(6);
    expect(s.points).toEqual([60, 0]);
    expect(s.lastTurn).toMatchObject({ player: 0, marks: 6, points: 60, win: false });
  });

  it("does not score once all opponents have closed the number", () => {
    const s = playCricket(cfg(), ev("T20 1 1 T20 T20 20"));
    expect(s.points).toEqual([0, 0]);
    expect(s.closedByAll).toEqual([20]);
    expect(s.marks[1][20]).toBe(7);
  });

  it("scores only while some opponent is open in a three-player game", () => {
    const players = [{ id: "a" }, { id: "b" }, { id: "c" }];
    expect(playCricket(cfg({ players }), ev("T20 1 1 T20 1 1 T20 20 20")).points).toEqual([0, 0, 0]);
    expect(playCricket(cfg({ players }), ev("T20 1 1 1 1 1 T20 20 20")).points).toEqual([0, 0, 40]);
  });

  it("closes and scores with one dart", () => {
    const s = playCricket(cfg(), ev("D19 T19"));
    expect(s.marks[0][19]).toBe(5);
    expect(s.points[0]).toBe(38);
    expect(s.lastTurn).toBeUndefined();
  });

  it("scores 25 per extra bull mark", () => {
    const s = playCricket(cfg(), ev("Bull Bull 25"));
    expect(s.marks[0][25]).toBe(5);
    expect(s.points[0]).toBe(50);
  });

  it("lists closedByAll in display order", () => {
    const s = playCricket(cfg(), ev("T15 T20 1 T20 T15 1"));
    expect(s.closedByAll).toEqual([20, 15]);
    expect(CRICKET_TARGETS[6]).toBe(25);
  });
});

describe("turns", () => {
  it("passes the turn after three darts", () => {
    const s = playCricket(cfg(), ev("20 19 18 17"));
    expect(s.current).toEqual({ player: 1, dartsThrown: 1 });
    expect(s.legs[0].turns).toHaveLength(1);
    expect(s.legs[0].turns[0].marks).toBe(3);
  });

  it("passes the turn on endTurn, also with no darts", () => {
    const s = playCricket(cfg(), ev("20 | |"));
    expect(s.current).toEqual({ player: 0, dartsThrown: 0 });
    expect(s.legs[0].turns.map((t) => t.darts.length)).toEqual([1, 0]);
  });

  it("starts empty", () => {
    const s = playCricket(cfg(), []);
    expect(s.current).toEqual({ player: 0, dartsThrown: 0 });
    expect(s.mpr).toEqual([0, 0]);
    expect(s.finished).toBe(false);
    expect(s.legIndex).toBe(0);
  });
});

describe("winning", () => {
  // Player 1 scores 60 on 20 (player 0 has it open), then player 0 closes everything.
  const BEHIND = "1 1 1 T20 T20 1 T20 T19 T18 1 1 1 T17 T16 T15 1 1 1 Bull 25";

  it("does not win with everything closed but fewer points", () => {
    const s = playCricket(cfg(), ev(BEHIND));
    expect(s.points).toEqual([0, 60]);
    expect(CRICKET_TARGETS.every((t) => s.marks[0][t] >= 3)).toBe(true);
    expect(s.finished).toBe(false);
    expect(s.legs[0].winner).toBeUndefined();
  });

  it("keeps playing until points catch up, then wins mid-turn", () => {
    const s = playCricket(cfg(), ev(`${BEHIND} 1 1 1 1 T19`));
    expect(s.finished).toBe(false);
    expect(s.points).toEqual([57, 60]);
    const won = playCricket(cfg(), ev(`${BEHIND} 1 1 1 1 T19 T19 T19`));
    expect(won.matchWinner).toBe(0);
    expect(won.points[0]).toBe(114);
    expect(won.lastTurn).toMatchObject({ player: 0, win: true });
    expect(won.lastTurn?.darts).toHaveLength(2);
  });

  it("wins on a tie in points once all closed", () => {
    const s = playCricket(cfg(), ev(A_WIN));
    expect(s.points).toEqual([0, 0]);
    expect(s.matchWinner).toBe(0);
    expect(s.finished).toBe(true);
    expect(s.legs[0].winner).toBe(0);
  });

  it("wins a solo game by closing everything", () => {
    const s = playCricket(solo(), ev("T20 T19 T18 T17 T16 T15 Bull 25"));
    expect(s.matchWinner).toBe(0);
    expect(s.legsWon).toEqual([1]);
  });

  it("ends the turn immediately on the winning dart", () => {
    const s = playCricket(cfg(), ev(A_WIN));
    expect(s.legs[0].turns).toHaveLength(5);
    expect(s.lastTurn).toMatchObject({ player: 0, win: true });
    expect(s.lastTurn?.darts).toHaveLength(2);
  });

  it("ignores events after the match is finished", () => {
    expect(playCricket(cfg(), ev(`${A_WIN} 20 | T19`))).toEqual(playCricket(cfg(), ev(A_WIN)));
  });
});

describe("legs", () => {
  const c = cfg({ legsToWin: 2 });

  it("plays first to 2 with a rotating starter", () => {
    let s = playCricket(c, ev(A_WIN));
    expect(s.finished).toBe(false);
    expect(s.legsWon).toEqual([1, 0]);
    expect(s.current.player).toBe(1);
    expect(s.legIndex).toBe(0);
    // Leg 2 starts lazily with player 1; endTurn between legs is ignored.
    s = playCricket(c, ev(`${A_WIN} | T20`));
    expect(s.legIndex).toBe(1);
    expect(s.legs[1].starter).toBe(1);
    expect(s.marks[1][20]).toBe(3);
    expect(s.marks[0][20]).toBe(0);
    s = playCricket(c, ev(`${A_WIN} T20 T19 T18 1 1 1 T17 T16 T15 1 1 1 Bull 25`));
    expect(s.legsWon).toEqual([1, 1]);
    expect(s.finished).toBe(false);
    expect(s.current.player).toBe(0);
    s = playCricket(c, ev(`${A_WIN} T20 T19 T18 1 1 1 T17 T16 T15 1 1 1 Bull 25 ${A_WIN}`));
    expect(s.matchWinner).toBe(0);
    expect(s.legsWon).toEqual([2, 1]);
    expect(s.legs).toHaveLength(3);
  });

  it("restores the pre-win state on undo", () => {
    const s = playCricket(c, undo(ev(A_WIN)));
    expect(s.legs[0].winner).toBeUndefined();
    expect(s.legsWon).toEqual([0, 0]);
    expect(s.marks[0][25]).toBe(2);
    expect(s.current).toEqual({ player: 0, dartsThrown: 1 });
  });
});

describe("mpr and validation", () => {
  it("counts off-target darts as thrown", () => {
    expect(playCricket(cfg(), ev("T20 1 Miss D19")).mpr).toEqual([3, 6]);
    expect(playCricket(cfg(), ev("T20 1 Miss 1 1 1 5")).mpr).toEqual([2.25, 0]);
  });

  it("throws on an invalid dart", () => {
    expect(() => playCricket(cfg(), [{ type: "dart", dart: { segment: 25, multiplier: 3 } }])).toThrow(/Invalid dart/);
  });
});
