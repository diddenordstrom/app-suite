import { expect, it } from "vitest";
import { RATCHET_GROUPS, RUNNERS } from "./edgecases";

it("puts every runner of the matrix in exactly one ratchet group", () => {
  expect(RATCHET_GROUPS.flat().sort()).toEqual(RUNNERS.map((r) => r.name).sort());
});
