import { expect, it } from "vitest";
import { RATCHET_GROUPS, ratchet } from "./edgecases";

// The edge-case matrix as a ratchet (docs/decisions/fartlek-edge-matrix.md), runner group 3 of ${RATCHET_GROUPS.length}: a road may
// have only the flags its baseline lists. A new flag fails; one that went away is reported, so the baseline can be tightened with
// `npm run edge -w apps/fartlek -- --baseline`.
it(`adds no flag beyond the baseline: ${RATCHET_GROUPS[2].join(", ")}`, { timeout: 300_000 }, async () => {
  const { worse, better, missing } = await ratchet(RATCHET_GROUPS[2]);
  if (better.length) console.info(`Flags gone (tighten with npm run edge -w apps/fartlek -- --baseline):\n${better.join("\n")}`);
  expect(missing, "roads not in the baseline: npm run edge -w apps/fartlek -- --baseline").toEqual([]);
  expect(worse, "roads with new flags (see npm run edge -w apps/fartlek -- <runner>)").toEqual([]);
});
