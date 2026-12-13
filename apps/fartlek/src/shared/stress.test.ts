import { expect, it } from "vitest";
import { stress } from "./stress";

// The stress test (shared/stress.ts, docs/decisions/fartlek-training-styles.md) on a fixed sample of made-up runners: nothing
// crashes, a plan is the same twice, the rules that hold everywhere hold, and the known gaps (the decision page's open questions)
// grow no bigger. Tighten the numbers when a gap is closed; `npx tsx src/shared/stress.ts 20000` searches further.
const KNOWN: Record<string, number> = { "quality.over": 278, "week.overTarget": 64, "hard.adjacent": 46, "profile.longerLong": 1, "profile.moreLoad": 1 };

it("plans 500 made-up runners inside the governor's rules", { timeout: 120_000 }, () => {
  const r = stress(500);
  expect(r.errors).toEqual([]);
  const over = [...r.counts].filter(([rule, n]) => n > (KNOWN[rule] ?? 0)).map(([rule, n]) => `${rule}: ${n} (known ${KNOWN[rule] ?? 0}): ${r.byRule.get(rule)?.[0]}`);
  expect(over).toEqual([]);
});
