import { expect, it } from "vitest";
import { settle } from "./live";

it("settles what was heard the same way twice, and never the last word", () => {
  expect(settle("", "Karin ringde")).toEqual({ sure: "", rest: "Karin ringde" });
  expect(settle("Karin ringde idag.", "Karin ringde idag, och berättade")).toEqual({ sure: "Karin ringde idag,", rest: "och berättade" });
  expect(settle("Hon ville ha släpp", "Hon vill låna släpkärran")).toEqual({ sure: "Hon", rest: "vill låna släpkärran" });
  expect(settle("Köp mjölk", "Köp mjölk")).toEqual({ sure: "Köp", rest: "mjölk" });
  expect(settle("Köp mjölk", "")).toEqual({ sure: "", rest: "" });
});
