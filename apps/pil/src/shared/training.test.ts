import { describe, expect, it } from "vitest";
import { BOGEY_3DART, isFinishable } from "./checkout";
import { type Dart, parseDart } from "./dart";
import { type MatchEvent, undo } from "./match";
import {
  BOBS27_MAX,
  checkoutTargets,
  optionKey,
  playTraining,
  trainingBest,
  trainingConfig,
  trainingSummary,
  type TrainingConfig,
  type TrainingSession,
} from "./training";

const d = (...labels: string[]): MatchEvent[] => labels.map((l) => ({ type: "dart", dart: parseDart(l) }));
const end: MatchEvent = { type: "endTurn" };
const dart = (segment: number, multiplier: Dart["multiplier"]): MatchEvent => ({ type: "dart", dart: { segment, multiplier } });

describe("clock", () => {
  const run = (ring: "single" | "double" | "treble", events: MatchEvent[]) => playTraining({ mode: "clock", ring }, events);

  it("single accepts any ring and does not skip ahead", () => {
    const s = run("single", d("2", "1", "D1", "T2", "3"));
    expect(s.target).toBe(3);
    expect(s.hits.slice(0, 4)).toEqual([1, 1, 1, 0]);
    expect(s.darts).toBe(5);
    expect(s.dartsPerTarget.slice(0, 3)).toEqual([2, 2, 1]);
    expect(s.finished).toBe(false);
    expect(s.better).toBe("lower");
  });

  it("single ends on the outer or inner bull and ignores later darts", () => {
    const all = Array.from({ length: 20 }, (_, i) => String(i + 1));
    expect(run("single", [...d(...all), ...d("25")]).finished).toBe(true);
    const s = run("single", [...d(...all), ...d("Miss", "Bull", "5")]);
    expect(s.finished).toBe(true);
    expect(s.score).toBe(22);
  });

  it("double needs doubles, and only the inner bull ends it", () => {
    const s = run("double", d("1", "T1", "D1", "D3", "D2"));
    expect(s.target).toBe(2);
    const all = Array.from({ length: 20 }, (_, i) => `D${i + 1}`);
    const nearly = run("double", [...d(...all), ...d("25")]);
    expect(nearly.finished).toBe(false);
    expect(nearly.target).toBe(20);
    expect(run("double", [...d(...all), ...d("Bull")])).toMatchObject({ finished: true, score: 21 });
  });

  it("treble needs trebles; the bull is the inner bull", () => {
    const all = Array.from({ length: 20 }, (_, i) => `T${i + 1}`);
    expect(run("treble", [...d("D1", "1"), ...d(...all)]).target).toBe(20);
    expect(run("treble", [...d(...all), ...d("25")]).finished).toBe(false);
    expect(run("treble", [...d(...all), ...d("Bull")]).finished).toBe(true);
  });

  it("undo takes back one dart", () => {
    const ev = d("1", "2", "Miss");
    expect(run("single", undo(ev)).darts).toBe(2);
  });

  it("rejects an invalid dart", () => {
    expect(() => run("single", [dart(21, 1)])).toThrow(/Invalid dart/);
  });
});

describe("bobs27", () => {
  const run = (events: MatchEvent[]) => playTraining({ mode: "bobs27" }, events);

  it("adds 2n per hit and subtracts 2n for a round without a hit", () => {
    const s = run(d("D1", "D1", "5", "Miss", "Miss", "Miss"));
    expect(s.rounds[0]).toMatchObject({ target: 1, hits: 2, delta: 4 });
    expect(s.rounds[1]).toMatchObject({ target: 2, hits: 0, delta: -4 });
    expect(s.score).toBe(27 + 4 - 4);
    expect(s.round).toBe(3);
    expect(s.doublesHit).toBe(2);
    expect(s.doublesDarts).toBe(6);
    expect(s.roundsWithHit).toBe(1);
    expect(s.bestDouble).toBe(1);
  });

  it("only the round's own double counts", () => {
    const s = run(d("D2", "T1", "1"));
    expect(s.score).toBe(25);
  });

  it("endTurn ends a round early, remaining darts are misses", () => {
    const s = run([...d("D1"), end, ...d("D2")]);
    expect(s.rounds[0]).toMatchObject({ thrown: 1, hits: 1 });
    expect(s.score).toBe(29);
    expect(s.round).toBe(2);
    expect(s.dartsInRound).toBe(1);
    expect(s.doublesDarts).toBe(3);
    expect(run([end]).score).toBe(25);
  });

  it("goes out at zero or below after a round", () => {
    // 27 -2 -4 -6 -8 -10 = -3 after round 5
    const s = run(Array.from({ length: 30 }, () => end));
    expect(s).toMatchObject({ out: true, finished: true, score: -3 });
    expect(s.rounds).toHaveLength(5);
    expect(run(Array.from({ length: 4 }, () => end)).out).toBe(false);
  });

  it("is finished after round 21 and ignores later darts", () => {
    const evs: MatchEvent[] = [];
    for (let n = 1; n <= 20; n++) evs.push(...d(`D${n}`, `D${n}`, `D${n}`));
    evs.push(...d("Bull", "Bull", "Bull"), ...d("D1"));
    const s = run(evs);
    expect(s.finished).toBe(true);
    expect(s.out).toBe(false);
    expect(s.score).toBe(BOBS27_MAX);
    expect(s.bestDouble).toBe(25);
    expect(s.better).toBe("higher");
  });

  it("the bull round: inner bull +50 per hit, a miss -50", () => {
    const evs: MatchEvent[] = [];
    for (let n = 1; n <= 20; n++) evs.push(...d(`D${n}`, `D${n}`, `D${n}`));
    expect(run([...evs, ...d("25", "Miss", "Miss")]).score).toBe(BOBS27_MAX - 150 - 50);
    expect(run([...evs, ...d("Bull", "Bull", "Miss")]).rounds[20].delta).toBe(100);
    expect(run([...evs, ...d("Bull", "Miss", "Miss")]).rounds[20].delta).toBe(50);
  });
});

describe("checkout", () => {
  const cfg = (over: Record<string, unknown> = {}) =>
    ({ mode: "checkout", range: "41-100", dartsPerAttempt: 3, seed: "session-1", ...over }) as const;
  const run = (events: MatchEvent[], over: Record<string, unknown> = {}) => playTraining({ ...cfg(), ...over } as TrainingConfig & { mode: "checkout" }, events);

  it("generates deterministic, finishable targets", () => {
    const a = checkoutTargets(cfg());
    expect(a).toEqual(checkoutTargets(cfg()));
    expect(a).toHaveLength(10);
    expect(a).not.toEqual(checkoutTargets(cfg({ seed: "session-2" })));
    for (const range of ["41-100", "61-121", "2-170"] as const) {
      for (const seed of ["a", "b", "c", "d", "e"]) {
        const t = checkoutTargets({ range, seed });
        const [lo, hi] = range.split("-").map(Number);
        for (const n of t) {
          expect(n).toBeGreaterThanOrEqual(lo);
          expect(n).toBeLessThanOrEqual(hi);
          expect(BOGEY_3DART).not.toContain(n);
          expect(isFinishable(n, 3, "double")).toBe(true);
        }
      }
    }
  });

  it("fixed repeats one finish and rejects bogeys and out-of-range numbers", () => {
    expect(checkoutTargets({ range: { fixed: 170 }, seed: "x" })).toEqual(Array(10).fill(170));
    for (const bad of [159, 162, 163, 165, 166, 168, 169, 1, 171, 40.5]) {
      expect(() => checkoutTargets({ range: { fixed: bad }, seed: "x" })).toThrow();
    }
  });

  it("a double finish scores the attempt and moves on", () => {
    const s = run(d("D20"), { range: { fixed: 40 } });
    expect(s.attempts).toEqual([{ target: 40, darts: 1, success: true }]);
    expect(s.successes).toBe(1);
    expect(s.score).toBe(1);
    expect(s.current).toMatchObject({ index: 1, target: 40, remaining: 40, dartsLeft: 3, dartsLeftInRound: 3 });
  });

  it("bust resets to the start of the round and loses the rest of it (3 darts: attempt fails)", () => {
    const f = { range: { fixed: 40 } };
    const s = run(d("20"), f);
    expect(s.current).toMatchObject({ remaining: 20, dartsLeft: 2, dartsLeftInRound: 2 });
    // single 20 + single 20 is zero without a double: bust, the third dart is lost
    const bust = run(d("20", "20"), f);
    expect(bust.attempts).toEqual([{ target: 40, darts: 2, success: false }]);
    expect(bust.current).toMatchObject({ index: 1, remaining: 40, dartsLeft: 3 });
    // below zero on the first dart
    expect(run(d("T20"), f).attempts[0]).toMatchObject({ success: false, darts: 1 });
    // leaving exactly 1 is a bust too
    expect(run(d("19"), f).current).toMatchObject({ remaining: 21 });
    expect(run(d("19", "D10"), f).attempts[0]).toMatchObject({ success: false, darts: 2 });
  });

  it("9 darts: a bust resets the round and the attempt continues with the next round of 3", () => {
    const o = { range: { fixed: 40 }, dartsPerAttempt: 9 };
    const mid = run(d("T20"), o); // bust on dart 1: two darts lost
    expect(mid.attempts).toHaveLength(0);
    expect(mid.current).toMatchObject({ remaining: 40, dartsLeft: 6, dartsLeftInRound: 3 });
    expect(run(d("T20", "D20"), o).attempts).toEqual([{ target: 40, darts: 2, success: true }]);
    // reset goes back to the score at the start of that round (20), not the attempt's start
    const second = run(d("20", "Miss", "Miss", "5", "T20"), o);
    expect(second.current).toMatchObject({ remaining: 20, dartsLeft: 3, dartsLeftInRound: 3 });
  });

  it("an attempt ends when its darts are used", () => {
    const s = run(d("Miss", "Miss", "Miss"), { range: { fixed: 40 } });
    expect(s.attempts[0]).toEqual({ target: 40, darts: 3, success: false });
    const nine = run(d(...Array(9).fill("Miss")), { range: { fixed: 40 }, dartsPerAttempt: 9 });
    expect(nine.attempts[0]).toEqual({ target: 40, darts: 9, success: false });
  });

  it("endTurn gives up the attempt", () => {
    const s = run([...d("20"), end, ...d("D20")], { range: { fixed: 40 } });
    expect(s.attempts).toEqual([
      { target: 40, darts: 1, success: false },
      { target: 40, darts: 1, success: true },
    ]);
  });

  it("finishes after ten attempts, exposes the suggestion input and ignores later darts", () => {
    const o = { range: { fixed: 40 } };
    const start = run([], o);
    expect(start.suggestion).toEqual({ remaining: 40, dartsLeft: 3 });
    const evs = Array.from({ length: 10 }, () => d("D20")[0]);
    const s = run([...evs, ...d("D20")], o);
    expect(s).toMatchObject({ finished: true, score: 10, current: null, suggestion: null });
    expect(run([...evs.slice(0, 9), end], o).score).toBe(9);
    expect(run(d("20"), o).suggestion).toEqual({ remaining: 20, dartsLeft: 2 });
    expect(run(d("Miss", "Miss", "Miss", "Miss"), { ...o, dartsPerAttempt: 9 }).suggestion).toEqual({ remaining: 40, dartsLeft: 2 });
  });

  it("counts the inner bull as a double", () => {
    expect(run(d("Bull"), { range: { fixed: 50 } }).successes).toBe(1);
    expect(run(d("25", "25"), { range: { fixed: 50 } }).successes).toBe(0);
  });

  it("undo works through a replay", () => {
    const ev = d("20", "D10");
    expect(run(ev, { range: { fixed: 40 } }).successes).toBe(1);
    expect(run(undo(ev), { range: { fixed: 40 } }).current?.remaining).toBe(20);
  });
});

describe("trainingConfig", () => {
  it("builds the engine config with the session id as seed", () => {
    expect(trainingConfig("clock", { ring: "double" }, "id")).toEqual({ mode: "clock", ring: "double" });
    expect(trainingConfig("bobs27", {}, "id")).toEqual({ mode: "bobs27" });
    expect(trainingConfig("checkout", { range: "2-170", dartsPerAttempt: 9 }, "id")).toEqual({
      mode: "checkout", range: "2-170", dartsPerAttempt: 9, seed: "id",
    });
  });
});

describe("personal best and summary", () => {
  const s = (over: Partial<TrainingSession>): TrainingSession => ({
    playerId: "p1", mode: "clock", options: { ring: "single" }, startedAt: 0, finishedAt: 1, score: 50, ...over,
  });
  const sessions: TrainingSession[] = [
    s({ score: 60, finishedAt: 10 }),
    s({ score: 45, finishedAt: 20 }),
    s({ score: 55, finishedAt: 30 }),
    s({ options: { ring: "double" }, score: 90, finishedAt: 40 }),
    s({ score: 20, finishedAt: null }),
    s({ playerId: "p2", score: 10, finishedAt: 50 }),
    s({ mode: "bobs27", options: {}, score: 300, finishedAt: 60 }),
    s({ mode: "bobs27", options: {}, score: 500, finishedAt: 70 }),
    s({ mode: "checkout", options: { range: "41-100", dartsPerAttempt: 3 }, score: 4, finishedAt: 80 }),
    s({ mode: "checkout", options: { range: "41-100", dartsPerAttempt: 9 }, score: 7, finishedAt: 90 }),
    s({ mode: "checkout", options: { range: "41-100", dartsPerAttempt: 3 }, score: 6, finishedAt: 100 }),
  ];

  it("keys the best by mode and option", () => {
    expect(trainingBest(sessions, "p1", "clock", { ring: "single" })).toBe(45);
    expect(trainingBest(sessions, "p1", "clock", { ring: "double" })).toBe(90);
    expect(trainingBest(sessions, "p1", "clock", { ring: "treble" })).toBeNull();
    expect(trainingBest(sessions, "p2", "clock", { ring: "single" })).toBe(10);
    expect(trainingBest(sessions, "p1", "bobs27", {})).toBe(500);
    expect(trainingBest(sessions, "p1", "checkout", { range: "41-100", dartsPerAttempt: 3 })).toBe(6);
    expect(trainingBest(sessions, "p1", "checkout", { range: "41-100", dartsPerAttempt: 9 })).toBe(7);
    expect(trainingBest(sessions, "p1", "checkout", { range: "61-121", dartsPerAttempt: 3 })).toBeNull();
    expect(optionKey("checkout", { range: { fixed: 40 }, dartsPerAttempt: 3 })).toBe("checkout:fixed-40:3");
  });

  it("summarises per mode and option within a period", () => {
    const all = trainingSummary(sessions, "p1");
    const clock = all.find((r) => r.key === "clock:single");
    expect(clock).toMatchObject({ sessions: 3, last: 55, best: 45 });
    expect(all.find((r) => r.key === "bobs27")).toMatchObject({ sessions: 2, last: 500, best: 500 });
    expect(all).toHaveLength(5);
    const part = trainingSummary(sessions, "p1", { from: 15, to: 35 });
    expect(part).toEqual([expect.objectContaining({ key: "clock:single", sessions: 2, last: 55, best: 45 })]);
  });
});
