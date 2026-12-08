import { describe, expect, it } from "vitest";
import type { MatchPlayer } from "./api";
import { parseDart } from "./dart";
import type { MatchEvent } from "./match";
import type { StatMatch } from "./stats";
import { MIN_DOUBLE_ATTEMPTS, MIN_SPREAD_DARTS, tips } from "./tips";

const ME: MatchPlayer = { playerId: "me" };
const DAY = 86_400_000;
const events = (darts: string): MatchEvent[] =>
  darts.split(/\s+/).filter(Boolean).map((t): MatchEvent => (t === "|" ? { type: "endTurn" } : { type: "dart", dart: parseDart(t) }));
const rep = (s: string, n: number) => Array.from({ length: n }, () => s).join(" ");

/** A finished single-player 501 match with these darts; finished is forced, the leg need not end. */
function mk(darts: string, o: { at?: number; players?: MatchPlayer[]; out?: "single" | "double"; game?: "501" | "cricket" } = {}): StatMatch {
  return {
    id: `m${o.at ?? 1000}${Math.random()}`,
    game: o.game ?? "501",
    out: o.game === "cricket" ? null : (o.out ?? "double"),
    legsToWin: 5,
    players: o.players ?? [ME],
    events: events(darts),
    startedAt: o.at ?? 1000,
    finishedAt: (o.at ?? 1000) + 500,
    winnerIndex: 0,
  };
}

const spreadTip = (ms: StatMatch[]) => tips(ms, "me", {}).find((t) => t.kind === "spread20");
const doublesTip = (ms: StatMatch[]) => tips(ms, "me", {}).find((t) => t.kind === "doubles");
const dbdTip = (ms: StatMatch[]) => tips(ms, "me", {}).find((t) => t.kind === "dartByDart");

// 12 turns of 26 points: all 36 darts are thrown with more than 170 left.
const T26 = rep("20 1 5", 12);

describe("spread20", () => {
  it("counts shares of 20, 1, 5 and other for darts thrown with more than 170 left, and names the pull", () => {
    const a = mk(`T20 1 1 ${rep("20 1 1", 11)}`, { at: 1000 });
    const b = mk(T26, { at: 5000 });
    const t = spreadTip([a, b]);
    if (t?.kind !== "spread20") throw new Error("no tip");
    expect(t.basedOn).toEqual({ darts: 72, from: 1000, to: 5000 });
    expect(t.numbers.twenty).toBeCloseTo(24 / 72);
    expect(t.numbers.one).toBeCloseTo(36 / 72);
    expect(t.numbers.five).toBeCloseTo(12 / 72);
    expect(t.numbers.other).toBeCloseTo(0);
    expect(t.numbers.treble20).toBeCloseTo(1 / 72);
    expect(t.numbers.pull).toBe(1);
  });

  it("names 5 when 5 is the clear favourite, and nothing when 1 and 5 are within 5 points", () => {
    const five = spreadTip([mk(rep("20 5 5", 12), { at: 1 }), mk(rep("20 5 1", 12), { at: 2 })]);
    expect(five?.kind === "spread20" && five.numbers.pull).toBe(5);
    const even = spreadTip([mk(T26, { at: 1 }), mk(T26, { at: 2 })]);
    expect(even?.kind === "spread20" && even.numbers.pull).toBeNull();
  });

  it("ignores darts thrown with 170 or less left", () => {
    // 6 turns of 2 points, then trebles: 489 -> 309 -> 129. Only the first 8 turns' darts start above 170.
    const t = spreadTip([1, 2, 3].map((at) => mk(`${rep("Miss 1 1", 6)} ${rep("T20 T20 T20", 10)}`, { at })));
    if (t?.kind !== "spread20") throw new Error("no tip");
    expect(t.basedOn.darts).toBe(3 * 24); // 18 + 6 treble darts each
    expect(t.numbers.other).toBeCloseTo((3 * 6) / 72); // misses
  });

  it("needs MIN_SPREAD_DARTS darts", () => {
    expect(MIN_SPREAD_DARTS).toBe(60);
    expect(spreadTip([mk(T26)])).toBeUndefined(); // 36 darts
    expect(spreadTip([mk(T26, { at: 1 }), mk(T26, { at: 2 })])).toBeDefined(); // 72
    expect(spreadTip([mk(rep("20 1 5", 10), { at: 1 }), mk(rep("20 1 5", 10), { at: 2 })])).toBeDefined(); // 60 exactly
    expect(spreadTip([mk(rep("20 1 5", 10), { at: 1 }), mk(rep("20 1 5", 9), { at: 2 })])).toBeUndefined(); // 57
  });

  it("filters by period and skips cricket, unfinished matches and other players", () => {
    const now = 100 * DAY;
    const old = mk(T26, { at: now - 60 * DAY });
    const recent = mk(T26, { at: now - 5 * DAY });
    const recent2 = mk(T26, { at: now - 4 * DAY });
    expect(tips([old, recent], "me", { from: now - 30 * DAY }).find((t) => t.kind === "spread20")).toBeUndefined();
    expect(tips([old, recent, recent2], "me", { from: now - 30 * DAY }).find((t) => t.kind === "spread20")?.basedOn.darts).toBe(72);
    expect(tips([old, recent, recent2], "me", {}).find((t) => t.kind === "spread20")?.basedOn.darts).toBe(108);
    const unfinished = { ...mk(T26, { at: 3 }), finishedAt: null, winnerIndex: null };
    expect(spreadTip([unfinished, mk(T26, { at: 4 })])).toBeUndefined();
    expect(spreadTip([mk(T26, { at: 1, players: [{ playerId: "other" }] }), mk(T26, { at: 2, players: [{ playerId: "other" }] })])).toBeUndefined();
  });

  it("counts the player's darts in ghost matches, not the ghost's", () => {
    const ghost: MatchPlayer = { ghost: { average: 1, checkout: 0, label: "form" } };
    const one = mk(T26, { at: 1, players: [ME, ghost] });
    const two = mk(T26, { at: 2, players: [ME, ghost] });
    const t = spreadTip([one, two]);
    expect(t?.basedOn.darts).toBe(72);
    expect(t?.kind === "spread20" && t.numbers.one).toBeCloseTo(24 / 72);
  });
});

/** Darts that take a 501 leg to exactly `rem` (padded with leading misses to whole turns), no bust on the way. */
function setup(rem: number): string[] {
  let left = 501 - rem;
  const darts: string[] = [];
  for (let v = 60; v >= 1; v--) {
    const label = v % 3 === 0 && v / 3 <= 20 ? `T${v / 3}` : String(v);
    if (label !== String(v) || v <= 20) while (left >= v) { left -= v; darts.push(label); }
  }
  while (darts.length % 3) darts.unshift("Miss");
  return darts;
}

/** One leg for the player on `rem`: `misses` missed darts at the double, then the double itself if `hit`. */
function leg(rem: number, misses: number, hit: boolean): StatMatch {
  const dbl = rem === 50 ? "Bull" : `D${rem / 2}`;
  return mk([...setup(rem), ...Array(misses).fill("Miss"), ...(hit ? [dbl] : [])].join(" "), { at: 1000 + Math.round(rem * 7 + misses) });
}
const legs = (rem: number, n: number, misses: number, hit: boolean) => Array.from({ length: n }, () => leg(rem, misses, hit));

describe("doubles", () => {
  // D20: 10 attempts, 1 hit. D16: 3 legs of 1 miss + hit = 6 attempts, 3 hits. D8: 6 attempts, no hit.
  const base = [leg(40, 9, true), ...legs(32, 3, 1, true), leg(16, 6, false)];

  it("finds the best and worst double and which leave to prefer", () => {
    const t = doublesTip(base);
    if (t?.kind !== "doubles") throw new Error("no tip");
    expect(t.numbers.best).toMatchObject({ dart: "D16", hits: 3, attempts: 6, rate: 0.5 });
    expect(t.numbers.worst).toMatchObject({ dart: "D8", hits: 0, attempts: 6, rate: 0 });
    expect(t.numbers.leave).toEqual({ usual: 40, better: 32 });
    expect(t.basedOn.darts).toBe(22);
  });

  it("gives no leave advice when the best double is the usual one", () => {
    const t = doublesTip([...legs(40, 3, 1, true), leg(40, 9, false), leg(16, 6, false)]);
    if (t?.kind !== "doubles") throw new Error("no tip");
    expect(t.numbers.best.dart).toBe("D20");
    expect(t.numbers.worst.dart).toBe("D8");
    expect(t.numbers.leave).toBeNull();
  });

  it("needs MIN_DOUBLE_ATTEMPTS attempts and two doubles with 5 attempts each", () => {
    expect(MIN_DOUBLE_ATTEMPTS).toBe(20);
    expect(doublesTip([leg(40, 6, true), ...legs(32, 3, 1, true), leg(16, 6, false)])).toBeUndefined(); // 19 attempts
    expect(doublesTip([leg(40, 7, true), ...legs(32, 3, 1, true), leg(16, 6, false)])).toBeDefined(); // 20
    expect(doublesTip([leg(40, 24, false)])).toBeUndefined(); // one double only
    expect(doublesTip([leg(40, 21, false), leg(32, 3, false)])).toBeUndefined(); // the other has 3 attempts
  });

  it("counts Bull and ignores single-out matches", () => {
    const t = doublesTip([...base, leg(50, 6, false), ...legs(50, 1, 0, true)]);
    if (t?.kind !== "doubles") throw new Error("no tip");
    expect(t.basedOn.darts).toBe(29);
    const single = base.map((m) => ({ ...m, out: "single" as const }));
    expect(doublesTip(single)).toBeUndefined();
  });
});

describe("dartByDart", () => {
  const turns = (pattern: string, n: number) => rep(pattern, n);

  it("flags a dart that is 10 % weaker than the best", () => {
    const ms = [1, 2, 3].map((at) => mk(turns("20 20 5", 7), { at }));
    const t = dbdTip(ms);
    if (t?.kind !== "dartByDart") throw new Error("no tip");
    expect(t.numbers.avg).toEqual([20, 20, 5]);
    expect(t.numbers.weakest?.dart).toBe(3);
    expect(t.numbers.weakest?.pct).toBeCloseTo(0.75);
    expect(t.basedOn).toEqual({ darts: 63, from: 1, to: 3 });
  });

  it("flags a slow start: the first three rounds of a leg against the rest", () => {
    const ms = Array.from({ length: 7 }, (_, i) => mk(`${rep("5 5 5", 3)} ${rep("20 20 20", 4)}`, { at: i + 1 }));
    const t = dbdTip(ms);
    if (t?.kind !== "dartByDart") throw new Error("no tip");
    expect(t.numbers.weakest).toBeNull();
    expect(t.numbers.slowStart?.first).toBeCloseTo(15);
    expect(t.numbers.slowStart?.rest).toBeCloseTo(60);
    expect(t.numbers.slowStart?.pct).toBeCloseTo(0.75);
  });

  it("gives nothing for even darts, or for too few turns", () => {
    expect(dbdTip([1, 2, 3].map((at) => mk(turns("20 20 20", 7), { at })))).toBeUndefined();
    expect(dbdTip([1, 2].map((at) => mk(turns("20 20 5", 7), { at })))).toBeUndefined(); // 14 turns
    // 6 matches: only 18 first-round turns, so no slow start (and even darts: no tip)
    const six = Array.from({ length: 6 }, (_, i) => mk(`${rep("5 5 5", 3)} ${rep("20 20 20", 4)}`, { at: i + 1 }));
    expect(dbdTip(six)).toBeUndefined();
  });

  it("leaves out turns that start where a finish is possible", () => {
    // From 501: three turns of 45 to 366... then 2x180 to 6 is not reachable; use a leg that sits at 120: all those turns are checkout turns.
    const near = Array.from({ length: 4 }, (_, i) => mk(`${setup(120).join(" ")} ${rep("Miss 5 Miss", 7)}`, { at: i + 1 }));
    expect(dbdTip(near)).toBeUndefined();
  });
});
