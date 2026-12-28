import { describe, expect, it } from "vitest";
import { dayText, kronor, names, priceText, sum, wishParts } from "./text";

it("writes names, days and money the Swedish way", () => {
  expect(names(["Anna", "Per", "Kalle"])).toBe("Anna, Per och Kalle");
  expect(dayText("2026-12-24")).toBe("24\u00a0december");
  expect(kronor(250)).toBe("250\u00a0kr");
  expect([priceText("300"), priceText(" 300 kr "), priceText("en tia"), priceText(" ")]).toEqual(["300 kr", "300 kr", "en tia", null]);
});

it("reads a sum however it is written", () => {
  expect(["250", " 1 250 kr", "", "250 kr."].map((s) => sum(s, 100_000))).toEqual([250, 1250, null, 250]);
  for (const bad of ["0", "-5", "12,50", "mycket", "100001"]) expect(sum(bad, 100_000)).toBeUndefined();
});

describe("wishParts", () => {
  it("makes links of web addresses and nothing else", () => {
    expect(wishParts("Tofflor, storlek 43")).toEqual([{ text: "Tofflor, storlek 43" }]);
    expect(wishParts("Den här: https://www.example.com/a?b=1.")).toEqual([{ text: "Den här: " }, { text: "example.com", href: "https://www.example.com/a?b=1" }, { text: "." }]);
    expect(wishParts("javascript:alert(1)")).toEqual([{ text: "javascript:alert(1)" }]);
  });
});
