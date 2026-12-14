import { afterAll, beforeAll, expect, it, vi } from "vitest";
import { GOLDEN_GROUPS, GOLDEN_TODAY, goldenEdge } from "./golden";

// The golden net (docs/decisions/fartlek-training-styles.md), runner group 3 of ${GOLDEN_GROUPS.length}: the runners on Norsk tröskel.
// Regenerate on purpose with `npx vitest run golden -u`.
beforeAll(() => { vi.useFakeTimers({ toFake: ["Date"] }); vi.setSystemTime(new Date(`${GOLDEN_TODAY}T10:00:00Z`)); });
afterAll(() => { vi.useRealTimers(); });
for (const name of GOLDEN_GROUPS[2]) {
  it(`plans ${name}'s roads as before`, { timeout: 300_000 }, async () => {
    await expect(await goldenEdge(name)).toMatchFileSnapshot(`./golden/${name}.txt`);
  });
}
