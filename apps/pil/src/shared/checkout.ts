import { type Dart, dartScore, isDouble, isTreble } from "./dart";

export type OutRule = "single" | "double" | "master";

const ALL: Dart[] = [];
for (let s = 1; s <= 20; s++) for (const m of [1, 2, 3] as const) ALL.push({ segment: s, multiplier: m });
ALL.push({ segment: 25, multiplier: 1 }, { segment: 25, multiplier: 2 });

const legalFinish = (out: OutRule, d: Dart): boolean => out === "single" || isDouble(d) || (out === "master" && isTreble(d));

const PREFERRED_DOUBLES = [20, 16, 8, 18, 12, 10, 4, 6, 2, 14, 25, 19, 17, 15, 13, 11, 9, 7, 5, 3, 1];

/** Lower is better. Double/master: fixed finishing order; single: biggest score, then single < double < treble. */
function finishRank(out: OutRule, d: Dart): number {
  if (out === "single") return -dartScore(d) * 4 + d.multiplier;
  if (isDouble(d)) return PREFERRED_DOUBLES.indexOf(d.segment);
  return 100 + (20 - d.segment);
}

/** Lower is better: T20..T10, singles 20..1, outer bull, doubles, small trebles, inner bull last. */
function setupRank(d: Dart): number {
  if (d.segment === 25) return d.multiplier === 2 ? 100 : 31;
  if (d.multiplier === 3) return d.segment >= 10 ? 20 - d.segment : 60 + (9 - d.segment);
  return (d.multiplier === 1 ? 11 : 40) + (20 - d.segment);
}

/** Sort key: fewer darts, finishing dart, total setup cost, then setup ranks in throwing order. */
function routeKey(route: Dart[], out: OutRule): number[] {
  const setup = route.slice(0, -1);
  const ranks = setup.map(setupRank);
  return [route.length, finishRank(out, route[route.length - 1]), ranks.reduce((a, b) => a + b, 0), ...ranks];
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
        const sorted = [...setup].sort((a, b) => dartScore(b) - dartScore(a) || setupRank(a) - setupRank(b));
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
