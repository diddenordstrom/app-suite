import { describe, expect, it } from "vitest";
import type { Game, MatchPlayer } from "./api";
import { playCricket } from "./cricket";
import { parseDart } from "./dart";
import type { MatchEvent } from "./match";
import {
  cricketStats,
  groupAverage,
  headToHead,
  type StatMatch,
  ghostProfile,
  topList,
  trend,
  x01Stats,
} from "./stats";
import { playX01 } from "./x01";

const A = (id: string): MatchPlayer => ({ playerId: id });
const events = (darts: string): MatchEvent[] =>
  darts
    .split(/\s+/)
    .filter(Boolean)
    .map(
      (t): MatchEvent =>
        t === "|" ? { type: "endTurn" } : { type: "dart", dart: parseDart(t) },
    );

interface Opts {
  id?: string;
  game?: Game;
  out?: "single" | "double";
  legsToWin?: 1 | 2 | 3 | 5;
  startedAt?: number;
  /** Mark a match as finished by hand (winner index) regardless of the replay. */
  force?: number;
}

/** A stored match built from dart labels; finishedAt and winnerIndex come from the replay like on the server. */
function mk(players: MatchPlayer[], darts: string, o: Opts = {}): StatMatch {
  const game = o.game ?? "501";
  const legsToWin = o.legsToWin ?? 1;
  const evs = events(darts);
  const refs = players.map((_, i) => ({ id: `p${i}` }));
  const winner =
    game === "cricket"
      ? playCricket({ legsToWin, players: refs }, evs).matchWinner
      : playX01(
          {
            start: game === "301" ? 301 : 501,
            out: o.out ?? "double",
            legsToWin,
            players: refs,
          },
          evs,
        ).matchWinner;
  const w = o.force ?? winner;
  const startedAt = o.startedAt ?? 1000;
  return {
    id: o.id ?? `m${startedAt}`,
    game,
    out: game === "cricket" ? null : (o.out ?? "double"),
    legsToWin,
    players,
    events: evs,
    startedAt,
    finishedAt: w === undefined ? null : startedAt + 500,
    winnerIndex: w ?? null,
  };
}

const NINE = "T20 T20 T20 T20 T20 T20 T20 T19 D12";
// 301 double-out: A throws 9 darts (one bust, a missed double), checkout 1/4; B only throws 20s.
const DUEL = "T20 T20 T20 20 20 20 T20 T19 2 20 20 20 1 20 20 20 Miss D1";

describe("x01Stats", () => {
  it("covers a one-player nine-darter", () => {
    const s = x01Stats([mk([A("a")], NINE)], "a", {});
    expect(s.average).toBeCloseTo(167.0, 1);
    expect(s.first9Average).toBeCloseTo(167.0, 1);
    expect(s).toMatchObject({
      matchesPlayed: 1,
      // Alone is practice: in the averages, but neither a win nor a loss.
      wins: 0,
      losses: 0,
      legsWon: 1,
      counts: { s180: 2, s140: 1, s100: 0 },
    });
    expect(s.dartsPerWonLeg).toEqual({ avg: 9, best: 9 });
    expect(s.checkout).toEqual({
      attempts: 1,
      hits: 1,
      pct: 100,
      highest: 141,
    });
    expect(s.favouriteDouble).toEqual({
      dart: "D12",
      hits: 1,
      attempts: 1,
      pct: 100,
    });
    expect(s.perMatch).toEqual([
      { matchId: "m1000", startedAt: 1000, average: s.average },
    ]);
  });

  it("counts a bust and missed doubles as checkout 1/4", () => {
    const m = mk([A("a"), A("b")], DUEL, { game: "301" });
    expect(m.winnerIndex).toBe(0);
    const a = x01Stats([m], "a", {});
    expect(a.checkout).toEqual({ attempts: 4, hits: 1, pct: 25, highest: 2 });
    expect(a.average).toBeCloseTo((301 / 9) * 3, 5);
    expect(a.first9Average).toBeCloseTo((299 / 7) * 3, 5); // first 3 turns: 180, 119, bust
    expect(a.counts).toEqual({ s180: 1, s140: 0, s100: 1 });
    expect(a.favouriteDouble).toMatchObject({
      dart: "D1",
      hits: 1,
      attempts: 3,
    });
    expect(a.dartsPerWonLeg).toEqual({ avg: 9, best: 9 });
    const b = x01Stats([m], "b", {});
    expect(b).toMatchObject({
      wins: 0,
      losses: 1,
      legsWon: 0,
      dartsPerWonLeg: null,
      checkout: { attempts: 0, hits: 0, pct: 0 },
      favouriteDouble: null,
    });
  });

  it("filters by period, ignores unfinished matches and matches the player did not play", () => {
    const old = mk([A("a")], NINE, { startedAt: 1000, id: "old" });
    const recent = mk([A("a")], "T20 T20 T20 T20 T20 T20 T20 T19 D12", {
      startedAt: 5000,
      id: "new",
    });
    const unfinished = mk([A("a")], "T20 T20 T20", {
      startedAt: 6000,
      id: "open",
    });
    const other = mk([A("z")], NINE, { startedAt: 7000, id: "other" });
    expect(unfinished.finishedAt).toBeNull();
    const all = [old, recent, unfinished, other];
    expect(x01Stats(all, "a", {}).matchesPlayed).toBe(2);
    expect(
      x01Stats(all, "a", { from: 5000 }).perMatch.map((p) => p.matchId),
    ).toEqual(["new"]);
    expect(x01Stats(all, "nobody", {}).matchesPlayed).toBe(0);
    expect(x01Stats(all, "nobody", {}).average).toBe(0);
  });

  it("counts a loss in a multi-player match the player did not win", () => {
    // 301 single-out, three players: P0 wins, P1 and P2 only throw 1s.
    const m = mk(
      [A("a"), A("b"), { guest: "Gäst" }],
      "T20 T20 T20 1 1 1 1 1 1 T20 T19 4",
      { game: "301", out: "single" },
    );
    expect(m.winnerIndex).toBe(0);
    expect(x01Stats([m], "b", {})).toMatchObject({ wins: 0, losses: 1 });
    expect(x01Stats([m], "a", {})).toMatchObject({ wins: 1, losses: 0 });
    expect(x01Stats([m], "a", {}).checkout).toMatchObject({
      attempts: 1,
      hits: 1,
      highest: 121,
    });
  });
});

describe("headToHead", () => {
  it("includes guests and every opponent of a multi-player match", () => {
    const duel = mk([A("a"), A("b")], DUEL, { game: "301", startedAt: 1 });
    const vsGuest = mk([A("a"), { guest: "Kalle" }], DUEL, {
      game: "301",
      startedAt: 2,
    });
    const three = mk(
      [A("b"), A("a"), { guest: "Kalle" }],
      "T20 T20 T20 1 1 1 1 1 1 T20 T19 4",
      { game: "301", out: "single", startedAt: 3 },
    );
    const h = headToHead([duel, vsGuest, three], "a", "x01", {});
    expect(h.find((r) => "guest" in r.opponent)).toMatchObject({
      opponent: { guest: "Kalle" },
      played: 2,
      wins: 1,
      losses: 1,
    });
    expect(
      h.find((r) => "playerId" in r.opponent && r.opponent.playerId === "b"),
    ).toMatchObject({ played: 2, wins: 1, losses: 1 });
    expect(headToHead([duel], "a", "cricket", {})).toEqual([]);
  });
});

describe("cricketStats", () => {
  const solo = mk([A("a")], "T20 T19 T18 T17 T16 T15 Bull 25", {
    game: "cricket",
  });

  it("computes MPR, rounds, favourite number and win data", () => {
    expect(solo.winnerIndex).toBe(0);
    const s = cricketStats([solo], "a", {});
    expect(s.mpr).toBeCloseTo((21 / 8) * 3, 5);
    expect(s.first3Mpr).toBeCloseTo((21 / 8) * 3, 5);
    expect(s).toMatchObject({
      matchesPlayed: 1,
      wins: 1,
      losses: 0,
      legsWon: 1,
      rounds: { m5: 2, m7: 2, m9: 2 },
      pointsPerLeg: 0,
    });
    expect(s.roundsPerWonLeg).toEqual({ avg: 3, best: 3 });
    expect(s.favouriteNumber).toEqual({ target: 20, marks: 3, share: 3 / 21 });
    expect(s.perMatch).toEqual([
      { matchId: "m1000", startedAt: 1000, mpr: s.mpr },
    ]);
  });

  it("counts points per leg and picks the most-marked number", () => {
    // Forced finished: A closes 20 and scores 80 on B's open 20, then B misses.
    const m = mk([A("a"), A("b")], "T20 T20 20 Miss Miss Miss", {
      game: "cricket",
      force: 0,
      startedAt: 2000,
    });
    const s = cricketStats([m], "a", {});
    expect(s.pointsPerLeg).toBe(80);
    expect(s.rounds).toEqual({ m5: 1, m7: 1, m9: 0 });
    expect(s.favouriteNumber).toEqual({ target: 20, marks: 7, share: 1 });
    expect(cricketStats([m], "b", {})).toMatchObject({
      mpr: 0,
      losses: 1,
      favouriteNumber: null,
      roundsPerWonLeg: null,
    });
  });
});

describe("group figures", () => {
  const duel = mk([A("a"), { guest: "G" }], DUEL, { game: "301" });

  it("groupAverage pools saved players only", () => {
    const solo = mk([A("b")], NINE, { startedAt: 2000 });
    const a = x01Stats([duel], "a", {});
    expect(groupAverage([duel], "x01", {})).toBeCloseTo(a.average, 5);
    expect(groupAverage([duel, solo], "x01", {})).toBeCloseTo(
      ((301 + 501) / (9 + 9)) * 3,
      5,
    );
    expect(groupAverage([duel], "cricket", {})).toBe(0);
    const cr = mk([A("a")], "T20 T19 T18 T17 T16 T15 Bull 25", {
      game: "cricket",
    });
    expect(groupAverage([cr, duel], "cricket", {})).toBeCloseTo(
      (21 / 8) * 3,
      5,
    );
  });

  it("topList orders by average and skips players without matches", () => {
    const slow = mk([A("slow"), A("fast")], DUEL, {
      game: "301",
      startedAt: 1,
    });
    const list = topList(
      [slow, mk([A("fast")], NINE, { startedAt: 2 })],
      [{ id: "slow" }, { id: "idle" }, { id: "fast" }],
      {},
    );
    expect(list.map((r) => r.playerId)).toEqual(["fast", "slow"]);
    expect(list[0]).toMatchObject({ wins: 0, losses: 1 });
    expect(list[1]).toMatchObject({ wins: 1, losses: 0 });
    expect(topList([slow], [{ id: "fast" }], { from: 100 })).toEqual([]);
  });
});

describe("trend", () => {
  const pts = [
    { startedAt: 10, value: 40 },
    { startedAt: 20, value: 50 },
    { startedAt: 70, value: 60 },
    { startedAt: 90, value: 70 },
  ];
  it("compares the second half with the first", () => {
    expect(trend(pts, 0, 100)).toEqual({ delta: 20 });
  });
  it("is null when a half is empty", () => {
    expect(trend(pts, 0, 1000)).toBeNull();
    expect(trend([], 0, 100)).toBeNull();
  });
});

const GHOST: MatchPlayer = { ghost: { game: "x01", average: 50, checkout: 0.3, label: "form" } };
const CGHOST: MatchPlayer = { ghost: { game: "cricket", mpr: 2, label: "form" } };
const DAY = 86_400_000;

describe("ghost matches", () => {
  const ghostMatch = (startedAt: number) => ({ ...mk([A("a"), GHOST], NINE, { startedAt, force: 0 }) });

  it("are left out of every statistic", () => {
    const g = ghostMatch(10);
    expect(x01Stats([g], "a", {}).matchesPlayed).toBe(0);
    expect(topList([g], [{ id: "a" }], {})).toEqual([]);
    expect(groupAverage([g], "x01", {})).toBe(0);
    expect(headToHead([g], "a", "x01", {})).toEqual([]);
    const real = mk([A("a")], NINE, { startedAt: 20 });
    expect(x01Stats([g, real], "a", {}).matchesPlayed).toBe(1);
  });
});

describe("ghostProfile", () => {
  const NOW = new Date(2026, 5, 20, 12).getTime();
  const solo = (startedAt: number, darts = NINE) => mk([A("a")], darts, { startedAt, id: `m${startedAt}` });

  it("form is the last 30 days, null without data", () => {
    expect(ghostProfile([], "a", NOW, "form")).toBeNull();
    expect(ghostProfile([solo(NOW - 40 * DAY)], "a", NOW, "form")).toBeNull();
    const p = ghostProfile([solo(NOW - 40 * DAY), solo(NOW - 2 * DAY)], "a", NOW, "form");
    expect(p?.average).toBeCloseTo(167, 0);
    expect(p?.checkout).toBe(1);
    expect(ghostProfile([solo(NOW - DAY)], "someone-else", NOW, "form")).toBeNull();
  });

  it("best is the highest-average month with at least 3 matches", () => {
    const slow = `${"20 ".repeat(15)}1`;
    const month = (m: number, n: number, darts: string) =>
      Array.from({ length: n }, (_, i) => {
        const startedAt = new Date(2026, m, 3 + i, 12).getTime();
        return darts === slow ? mk([A("a")], darts, { game: "301", out: "single", startedAt, id: `s${startedAt}` }) : solo(startedAt, darts);
      });
    const matches = [...month(0, 3, slow), ...month(1, 2, NINE), ...month(2, 3, NINE)];
    // February has the best average but only two matches; March qualifies.
    const best = ghostProfile(matches, "a", NOW, "best");
    expect(best?.average).toBeCloseTo(167, 0);
    expect(ghostProfile(month(1, 2, NINE), "a", NOW, "best")).toBeNull();
    const jan = ghostProfile(month(0, 3, slow), "a", NOW, "best");
    expect(jan?.average).toBeLessThan(100);
  });

  it("ignores ghost matches", () => {
    const g = mk([A("a"), GHOST], NINE, { startedAt: NOW - DAY, force: 0 });
    expect(ghostProfile([g], "a", NOW, "form")).toBeNull();
  });
});

describe("ghostProfile for cricket", () => {
  const NOW = new Date(2026, 5, 20, 12).getTime();
  // 9 marks in 9 darts = 3 MPR; the slow one has 3 marks in 9 darts = 1 MPR.
  const FAST = "T20 T19 T18 T17 T16 T15 Bull 25 25 | Miss Miss Miss";
  const SLOW = "20 20 20 | 1 1 1 | 1 1 1";
  const cm = (startedAt: number, darts = FAST) => mk([A("a")], darts, { game: "cricket", startedAt, id: `c${startedAt}`, force: 0 });

  it("form is the MPR of the last 30 days, null without data", () => {
    expect(ghostProfile([], "a", NOW, "form", "cricket")).toBeNull();
    expect(ghostProfile([cm(NOW - 40 * DAY)], "a", NOW, "form", "cricket")).toBeNull();
    expect(ghostProfile([mk([A("a")], NINE, { startedAt: NOW - DAY })], "a", NOW, "form", "cricket")).toBeNull();
    const p = ghostProfile([cm(NOW - 40 * DAY, SLOW), cm(NOW - DAY)], "a", NOW, "form", "cricket");
    expect(p).toEqual({ mpr: expect.any(Number) });
    expect(p!.mpr).toBeGreaterThan(2);
    expect(ghostProfile([cm(NOW - DAY)], "someone-else", NOW, "form", "cricket")).toBeNull();
  });

  it("best is the highest-MPR month with at least 3 matches", () => {
    const month = (m: number, n: number, darts: string) => Array.from({ length: n }, (_, i) => cm(new Date(2026, m, 3 + i, 12).getTime(), darts));
    const matches = [...month(0, 3, SLOW), ...month(1, 2, FAST), ...month(2, 3, FAST)];
    const best = ghostProfile(matches, "a", NOW, "best", "cricket");
    const slow = ghostProfile(month(0, 3, SLOW), "a", NOW, "best", "cricket");
    expect(best!.mpr).toBeGreaterThan(slow!.mpr);
    expect(ghostProfile(month(1, 2, FAST), "a", NOW, "best", "cricket")).toBeNull();
  });

  it("ignores ghost matches, and x01 matches", () => {
    const g = mk([A("a"), CGHOST], FAST, { game: "cricket", startedAt: NOW - DAY, force: 0 });
    expect(ghostProfile([g], "a", NOW, "form", "cricket")).toBeNull();
    expect(cricketStats([g], "a", {}).matchesPlayed).toBe(0);
  });
});
