import { expect, it } from "vitest";
import { stepsBack } from "./trail";

it("the arrow goes back to the last other page, past a view changed inside this one", () => {
  expect(stepsBack("/activities/1", ["/", "/activities/1"], 1)).toBe(-1);
  expect(stepsBack("/stats", ["/", "/plan", "/stats", "/stats"], 3)).toBe(-2);
});

it("the arrow leads to the parent when the way here isn't known", () => {
  expect(stepsBack("/activities/1", ["/activities/1"], 0)).toBeNull();
  // Loaded anew on the third step: what lay before is another load of the app.
  expect(stepsBack("/settings/swim", [undefined, undefined, "/settings/swim"], 2)).toBeNull();
  expect(stepsBack("/", ["/"], null)).toBeNull();
});
