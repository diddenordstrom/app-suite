import { expect, it } from "vitest";
import { anotherQuestion, QUESTIONS, questionOf } from "./diary";
import { addDays } from "./when";

const everyone = QUESTIONS.map((_, i) => i);
const sorted = (xs: number[]) => [...xs].sort((a, b) => a - b);

it("gives each day its question, and every question its day, also over a new year", () => {
  expect(questionOf("2026-12-26")).toBe(questionOf("2026-12-26"));
  expect(sorted(everyone.map((i) => questionOf(addDays("2026-12-26", i))))).toEqual(everyone);
  expect(QUESTIONS[questionOf("2025-03-01")]).toBeDefined();
});
it("shows all the others before one comes back, and not tomorrow's first", () => {
  const seen = [questionOf("2026-12-26")];
  while (seen.length < QUESTIONS.length) seen.push(anotherQuestion(seen.at(-1)!));
  expect(sorted(seen)).toEqual(everyone);
  expect(anotherQuestion(seen[0])).not.toBe(questionOf("2026-12-27"));
});
