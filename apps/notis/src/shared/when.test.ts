import { expect, it } from "vitest";
import { awayTooLong } from "./when";

it("the lock closes after a while away, and when it can't tell", () => {
  const now = 10_000_000;
  expect([awayTooLong(5, now - 299_000, now), awayTooLong(5, now - 300_000, now), awayTooLong(0, now, now)]).toEqual([false, true, true]);
  expect([null, NaN, now + 1].map((since) => awayTooLong(5, since, now))).toEqual([true, true, true]);
});
