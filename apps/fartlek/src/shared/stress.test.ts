import { expect, it } from "vitest";
import { stress } from "./stress";
import { STYLE_NORSK } from "./style";

// The stress test (shared/stress.ts, docs/decisions/fartlek-training-styles.md) on a fixed sample of made-up runners: nothing
// crashes, a plan is the same twice, the rules that hold everywhere hold, and the known gaps (the decision page's open questions)
// grow no bigger. Tighten the numbers when a gap is closed; `npx tsx src/shared/stress.ts 20000` searches further.
const KNOWN: Record<string, number> = { "quality.over": 100, "week.overTarget": 18, "profile.moreLoad": 1 };
// Norsk tröskel: a stricter profile rests earlier by form, so its load over a block is now and then a little higher (open). 9 → 12
// when a lighter week was capped at the build week before it as planned (docs/decisions/fartlek-phased-road.md): the cap bites
// on one profile's plan and not the other's, by under one point of fitness.
const KNOWN_NORSK: Record<string, number> = { "quality.over": 86, "week.overTarget": 19, "profile.moreLoad": 12 };

for (const [name, style, known] of [["Fartlek", undefined, KNOWN], ["Norsk tröskel", STYLE_NORSK, KNOWN_NORSK]] as const) {
  it(`plans 500 made-up runners inside the governor's rules (${name})`, { timeout: 120_000 }, () => {
    const r = stress(500, 1, style);
    expect(r.errors).toEqual([]);
    const over = [...r.counts].filter(([rule, n]) => n > (known[rule] ?? 0)).map(([rule, n]) => `${rule}: ${n} (known ${known[rule] ?? 0}): ${r.byRule.get(rule)?.[0]}`);
    expect(over).toEqual([]);
  });
}
