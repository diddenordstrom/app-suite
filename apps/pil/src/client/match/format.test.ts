import { describe, expect, it } from "vitest";
import { MISS } from "@/shared/dart";
import type { X01Turn } from "@/shared/x01";
import type { CricketTurn } from "@/shared/cricket";
import { closedTargets, dartsText, formatDecimal, lastLine, legStats, markSymbol, routeText, turnTotal } from "./format";

const T20 = { segment: 20, multiplier: 3 } as const;
const S20 = { segment: 20, multiplier: 1 } as const;
const xt = (player: number, darts: X01Turn["darts"], scored: number, bust = false): X01Turn => ({ player, darts, scored, bust, startRemaining: 501, checkout: false });

describe("format", () => {
  it("joins darts and routes", () => {
    expect(dartsText([T20, S20, S20])).toBe("T20, 20, 20");
    expect(routeText([T20, T20, { segment: 25, multiplier: 2 }])).toBe("T20 T20 Bull");
  });

  it("formats decimals per locale", () => {
    expect(formatDecimal(45.333, true, "en-GB")).toBe("45.3");
    expect(formatDecimal(45.333, true, "sv-SE")).toBe("45,3");
    expect(formatDecimal(0, false)).toBe("–");
  });

  it("caps cricket symbols at three marks", () => {
    expect([0, 1, 2, 3, 5].map(markSymbol)).toEqual(["", "/", "X", "⊗", "⊗"]);
  });

  it("lists the targets a player has closed", () => {
    expect(closedTargets({ 20: 3, 19: 2, 18: 4, 17: 0, 16: 0, 15: 1, 25: 3 })).toEqual([20, 18, 25]);
    expect(closedTargets({})).toEqual([]);
  });

  it("totals a turn", () => {
    expect(turnTotal([T20, S20, MISS], "x01")).toBe(80);
    expect(turnTotal([T20, S20, { segment: 14, multiplier: 3 }, MISS], "cricket")).toBe(4);
  });

  it("describes the last turn", () => {
    expect(lastLine("Sam", xt(1, [T20, S20, S20], 100))).toEqual({ key: "match.last.score", params: { name: "Sam", score: 100, darts: "T20, 20, 20" } });
    expect(lastLine("Sam", xt(1, [T20], 0, true)).key).toBe("match.last.bust");
    expect(lastLine("Sam", xt(1, [], 0)).key).toBe("match.last.none");
    const ct = (points: number): CricketTurn => ({ player: 0, darts: [T20], marks: 3, points, win: false });
    expect(lastLine("Kim", ct(0)).key).toBe("match.last.marks");
    expect(lastLine("Kim", ct(40)).key).toBe("match.last.marksPts");
    // A Cricket ghost's turn reads like any other: "Last: The ghost 4 marks (20, T20)".
    expect(lastLine("The ghost", ct(0), true)).toEqual({ key: "match.last.marks", params: { name: "The ghost", marks: 3, darts: "T20" } });
  });

  it("computes the best turn and average per leg", () => {
    const stats = legStats([xt(0, [T20, T20, T20], 180), xt(1, [S20, S20, S20], 60), xt(0, [S20], 0, true), xt(1, [], 0)], 2);
    expect(stats[0]).toEqual({ value: 135, hasData: true, best: 180 });
    expect(stats[1].best).toBe(60);
    expect(stats[1].value).toBe(60);
    expect(legStats([], 1)[0]).toEqual({ value: 0, hasData: false, best: 0 });
  });
});
