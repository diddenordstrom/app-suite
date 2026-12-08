import { type Dart, dartScore, isDouble, isTreble } from "./dart";

export type OutRule = "single" | "double" | "master";

const ALL: Dart[] = [];
for (let s = 1; s <= 20; s++) for (const m of [1, 2, 3] as const) ALL.push({ segment: s, multiplier: m });
ALL.push({ segment: 25, multiplier: 1 }, { segment: 25, multiplier: 2 });

const legalFinish = (out: OutRule, d: Dart): boolean => out === "single" || isDouble(d) || (out === "master" && isTreble(d));

/** Cost of finishing on a double (lower is better): D20, D16, D8 are the doubles to leave. */
const DOUBLE_COST: Record<number, number> = { 20: 0, 16: 1, 8: 2, 18: 4, 12: 4, 10: 2.5, 4: 6, 6: 7, 2: 8, 25: 10 };

/** Lower is better. Double/master: finishing double cost. Single: a plain single (the widest target), then 25, trebles, doubles, bull. */
function finishRank(out: OutRule, d: Dart): number {
  if (out === "single") return singleOutRank(d) - 1;
  if (isDouble(d)) return DOUBLE_COST[d.segment] ?? 9 + (20 - d.segment) / 20;
  return 100 + (20 - d.segment);
}

/** Single out needs no double, so the wide single beds come first: 20 is the home segment, then down. */
function singleOutRank(d: Dart): number {
  if (d.segment === 25) return d.multiplier === 2 ? 9 : 4;
  if (d.multiplier === 1) return 1 + (20 - d.segment) / 10;
  if (d.multiplier === 3) return 5 + (20 - d.segment) / 2;
  return 6 + (20 - d.segment) / 2;
}

/** Lower is better: T20..T10, then outer bull and singles, doubles, small trebles, inner bull last. */
function setupRank(d: Dart): number {
  if (d.segment === 25) return d.multiplier === 2 ? 14 : 6;
  if (d.multiplier === 3) return d.segment >= 10 ? (20 - d.segment) / 2 : 12 + (9 - d.segment);
  if (d.multiplier === 1) return 5 + Math.abs(d.segment - 10) / 5;
  return 10 + (20 - d.segment) / 10;
}

/** Sort key: fewer darts, finishing double and setup darts weighed together, then finishing double, then setup ranks. */
function routeKey(route: Dart[], out: OutRule): number[] {
  const setup = route.slice(0, -1);
  const ranks = setup.map(out === "single" ? singleOutRank : setupRank);
  const fin = finishRank(out, route[route.length - 1]);
  return [route.length, fin + ranks.reduce((a, b) => a + b, 0), fin, ...ranks];
}

const cmp = (a: number[], b: number[]): number => {
  for (let i = 0; i < Math.min(a.length, b.length); i++) if (a[i] !== b[i]) return a[i] - b[i];
  return a.length - b.length;
};

/** Best route with exactly `len` darts, or null. Setup darts are thrown highest score first. */
function search(remaining: number, len: number, out: OutRule): Dart[] | null {
  const floor = out === "single" ? 1 : 2; // an intermediate remaining below this is a bust or dead end
  let best: Dart[] | null = null;
  let bestKey: number[] = [];
  const walk = (setup: Dart[], left: number): void => {
    if (setup.length === len - 1) {
      for (const d of ALL) {
        if (dartScore(d) !== left || !legalFinish(out, d)) continue;
        const rank = out === "single" ? singleOutRank : setupRank;
        const sorted = [...setup].sort((a, b) => dartScore(b) - dartScore(a) || rank(a) - rank(b));
        const route = [...sorted, d];
        const key = routeKey(route, out);
        if (!best || cmp(key, bestKey) < 0) [best, bestKey] = [route, key];
      }
      return;
    }
    for (const d of ALL) if (left - dartScore(d) >= floor) walk([...setup, d], left - dartScore(d));
  };
  walk([], remaining);
  return best;
}

const cache = new Map<string, Dart[] | null>();

/** Best route finishing exactly `remaining` in at most `dartsLeft` darts under the out rule, or null. */
export function suggestCheckout(remaining: number, dartsLeft: 1 | 2 | 3, out: OutRule): Dart[] | null {
  if (!Number.isInteger(remaining) || remaining < 1 || remaining > 180) return null;
  const k = `${remaining}|${dartsLeft}|${out}`;
  if (!cache.has(k)) {
    let route: Dart[] | null = null;
    for (let len = 1; len <= dartsLeft && !route; len++) route = search(remaining, len, out);
    cache.set(k, route);
  }
  return cache.get(k)?.map((d) => ({ ...d })) ?? null;
}

export const isFinishable = (remaining: number, dartsLeft: 1 | 2 | 3, out: OutRule): boolean =>
  suggestCheckout(remaining, dartsLeft, out) !== null;

/** Scores 2–170 that cannot be finished in three darts with a double out. */
export const BOGEY_3DART: readonly number[] = Array.from({ length: 169 }, (_, i) => i + 2).filter(
  (n) => !isFinishable(n, 3, "double"),
);
