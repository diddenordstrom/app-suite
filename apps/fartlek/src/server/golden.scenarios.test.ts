import { afterAll, beforeAll, expect, it, vi } from "vitest";
import { GOLDEN_GROUPS, GOLDEN_TODAY, goldenScenarios } from "./golden";
import { RUNNERS } from "./edgecases";

// The golden net (docs/decisions/fartlek-training-styles.md): every planning scenario must plan as before.
// Regenerate on purpose with `npx vitest run golden -u`.
beforeAll(() => { vi.useFakeTimers({ toFake: ["Date"] }); vi.setSystemTime(new Date(`${GOLDEN_TODAY}T10:00:00Z`)); });
afterAll(() => { vi.useRealTimers(); });
it("plans every scenario as before", { timeout: 300_000 }, async () => {
  await expect(await goldenScenarios()).toMatchFileSnapshot("./golden/scenarios.txt");
});
it("puts every runner of the matrix in exactly one golden group", () => {
  expect(GOLDEN_GROUPS.flat().sort()).toEqual(RUNNERS.map((r) => r.name).sort());
});
