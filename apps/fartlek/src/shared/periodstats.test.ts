import { describe, expect, it } from "vitest";
import { rampOver } from "./periodstats";

describe("ramp rule", () => {
  it("flags a planned week more than 10 % over the bigger of the two weeks before", () => {
    expect(rampOver(45, [40, 30])).toBe(0.13);
    expect(rampOver(44, [40, 30])).toBeNull();
    expect(rampOver(44, [30, 40])).toBeNull();
    expect(rampOver(40, [null, null])).toBeNull();
    expect(rampOver(null, [30, 30])).toBeNull();
  });
});
