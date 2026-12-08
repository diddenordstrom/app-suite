import { isFinishable } from "./checkout";
import { type Dart, dartLabel, dartScore } from "./dart";
import { ghostOf, replayX01 } from "./ghost";
import type { Period, StatMatch } from "./stats";

/** What a tip rests on: how many darts, and the start times of the first and last match used. */
export interface TipBasis {
  darts: number;
  from: number;
  to: number;
}

/** Shares are 0..1. `pull` is the neighbour of the 20 that takes clearly more darts (1 is right, 5 is left of the 20). */
export interface SpreadTip {
  id: "spread20";
  kind: "spread20";
  numbers: { twenty: number; one: number; five: number; other: number; treble20: number; pull: 1 | 5 | null };
  basedOn: TipBasis;
}

export interface DoubleRate {
  /** "D16" or "Bull". */
  dart: string;
  hits: number;
  attempts: number;
  /** 0..1. */
  rate: number;
}

/** `leave` is set when the best double is not the one the player usually leaves: remaining scores, not doubles. */
export interface DoublesTip {
  id: "doubles";
  kind: "doubles";
  numbers: { best: DoubleRate; worst: DoubleRate; leave: { usual: number; better: number } | null };
  basedOn: TipBasis;
}

/** Average score of dart 1, 2 and 3 of a turn; `weakest` is set when one is clearly below the best (pct 0..1). */
export interface DartByDartTip {
  id: "dartByDart";
  kind: "dartByDart";
  numbers: {
    avg: [number, number, number];
    weakest: { dart: 1 | 2 | 3; pct: number } | null;
    /** 3-dart averages of a leg's first three rounds against the rest, set when the start is clearly lower. */
    slowStart: { first: number; rest: number; pct: number } | null;
  };
  basedOn: TipBasis;
}

export type Tip = SpreadTip | DoublesTip | DartByDartTip;

/** Thresholds, exported so the page and the tests can refer to them. */
export const MIN_SPREAD_DARTS = 60;
export const MIN_DOUBLE_ATTEMPTS = 20;
/** Attempts a double needs to count as best or worst. */
export const MIN_PER_DOUBLE = 5;
/** Complete turns each compared group needs (dart by dart, and first rounds against the rest). */
export const MIN_TURNS = 20;
/** Gap between 1 and 5, in share points, before a pull is named. */
export const PULL_GAP = 0.05;
/** How far below the best dart, or below the rest of the leg, counts as weak. */
export const WEAK_BY = 0.1;
/** Above this remaining nobody aims at anything but treble 20. */
export const SPREAD_ABOVE = 170;

interface Used {
  matches: Set<number>;
}
const basis = (darts: number, used: Used): TipBasis => ({ darts, from: Math.min(...used.matches), to: Math.max(...used.matches) });

/**
 * Patterns in one player's darts over the period. Looks at finished X01 matches in the period the player took
 * part in. Ghost matches count here, unlike in the statistics: the player's darts in them are real darts (the
 * ghost's are never looked at). Each tip is left out without enough data behind it; see the MIN_* constants.
 * Order: spread, doubles, dart by dart.
 */
export function tips(matches: readonly StatMatch[], playerId: string, period: Period): Tip[] {
  const spread = { total: 0, twenty: 0, one: 0, five: 0, treble20: 0, used: { matches: new Set<number>() } };
  const doubles = new Map<string, { hits: number; attempts: number }>();
  const dbl = { attempts: 0, used: { matches: new Set<number>() } };
  const pos = [0, 0, 0];
  const posN = [0, 0, 0];
  const first = { points: 0, turns: 0 };
  const rest = { points: 0, turns: 0 };
  const dbd = { darts: 0, used: { matches: new Set<number>() } };

  for (const match of matches) {
    if (match.finishedAt === null || match.game === "cricket" || match.startedAt < (period.from ?? -Infinity)) continue;
    const ghost = ghostOf(match.players)?.index;
    const index = match.players.findIndex((p, i) => i !== ghost && "playerId" in p && p.playerId === playerId);
    if (index < 0) continue;
    const out = match.out ?? "double";
    const state = replayX01(match);
    for (const leg of state.legs) {
      let n = 0;
      for (const t of leg.turns) {
        if (t.player !== index) continue;
        const turnNo = n++;
        let rem = t.startRemaining;
        t.darts.forEach((d: Dart, i) => {
          if (rem > SPREAD_ABOVE) {
            spread.total++;
            spread.used.matches.add(match.startedAt);
            if (d.segment === 20) spread.twenty++;
            else if (d.segment === 1) spread.one++;
            else if (d.segment === 5) spread.five++;
            if (d.segment === 20 && d.multiplier === 3) spread.treble20++;
          }
          if (out !== "single" && isFinishable(rem, 1, out)) {
            const target = rem === 50 ? "Bull" : rem <= 40 && rem % 2 === 0 ? `D${rem / 2}` : null;
            if (target) {
              const row = doubles.get(target) ?? { hits: 0, attempts: 0 };
              row.attempts++;
              if (t.checkout && i === t.darts.length - 1 && dartLabel(d) === target) row.hits++;
              doubles.set(target, row);
              dbl.attempts++;
              dbl.used.matches.add(match.startedAt);
            }
          }
          rem -= dartScore(d);
        });
        // Dart by dart: complete, non-bust turns far from a finish.
        if (!t.bust && t.darts.length === 3 && (t.startRemaining > SPREAD_ABOVE || !isFinishable(t.startRemaining, 3, out))) {
          t.darts.forEach((d, i) => {
            pos[i] += dartScore(d);
            posN[i]++;
          });
          const g = turnNo < 3 ? first : rest;
          g.points += t.scored;
          g.turns++;
          dbd.darts += 3;
          dbd.used.matches.add(match.startedAt);
        }
      }
    }
  }

  const out: Tip[] = [];

  if (spread.total >= MIN_SPREAD_DARTS) {
    const share = (n: number) => n / spread.total;
    const [twenty, one, five] = [share(spread.twenty), share(spread.one), share(spread.five)];
    out.push({
      id: "spread20",
      kind: "spread20",
      numbers: {
        twenty,
        one,
        five,
        other: 1 - twenty - one - five,
        treble20: share(spread.treble20),
        pull: Math.abs(one - five) >= PULL_GAP ? (one > five ? 1 : 5) : null,
      },
      basedOn: basis(spread.total, spread.used),
    });
  }

  if (dbl.attempts >= MIN_DOUBLE_ATTEMPTS) {
    const rows: DoubleRate[] = [...doubles.entries()].map(([dart, r]) => ({ dart, ...r, rate: r.hits / r.attempts }));
    const ok = rows.filter((r) => r.attempts >= MIN_PER_DOUBLE);
    if (ok.length >= 2) {
      const best = [...ok].sort((a, b) => b.rate - a.rate || b.attempts - a.attempts)[0];
      const worst = [...ok].sort((a, b) => a.rate - b.rate || b.attempts - a.attempts).find((r) => r !== best)!;
      const usual = [...rows].sort((a, b) => b.attempts - a.attempts || b.hits - a.hits)[0];
      const value = (r: DoubleRate) => (r.dart === "Bull" ? 50 : Number(r.dart.slice(1)) * 2);
      out.push({
        id: "doubles",
        kind: "doubles",
        numbers: {
          best,
          worst,
          leave: usual.dart !== best.dart && best.rate > usual.rate ? { usual: value(usual), better: value(best) } : null,
        },
        basedOn: basis(dbl.attempts, dbl.used),
      });
    }
  }

  const enough = posN.every((n) => n >= MIN_TURNS);
  if (enough) {
    const avg = pos.map((p, i) => p / posN[i]) as [number, number, number];
    const best = Math.max(...avg);
    const low = avg.indexOf(Math.min(...avg));
    const gap = best > 0 ? (best - avg[low]) / best : 0;
    const weakest = gap >= WEAK_BY ? { dart: (low + 1) as 1 | 2 | 3, pct: gap } : null;
    let slowStart: DartByDartTip["numbers"]["slowStart"] = null;
    if (first.turns >= MIN_TURNS && rest.turns >= MIN_TURNS) {
      const f = first.points / first.turns;
      const r = rest.points / rest.turns;
      if (r > 0 && (r - f) / r >= WEAK_BY) slowStart = { first: f, rest: r, pct: (r - f) / r };
    }
    if (weakest || slowStart) out.push({ id: "dartByDart", kind: "dartByDart", numbers: { avg, weakest, slowStart }, basedOn: basis(dbd.darts, dbd.used) });
  }

  return out;
}
