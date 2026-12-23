import { describe, expect, it } from "vitest";
import { plannedLoad, type PlannedLoadInput, type SportRefs } from "./load";
import { parseSteps } from "./steps";
import type { TriSport } from "./types";

/* The load of steps written for a ride or a swim (watts, metres, seconds of rest), worked out by hand. */
const refs = { bike: { ftp: 245, css: null, hr: 162 }, swim: { ftp: null, css: 114, hr: null } } as unknown as SportRefs;
const load = (text: string, sport: TriSport, amount: { durationMin?: number; distanceKm?: number }) => {
  const { steps, errors } = parseSteps(text, "metric", sport);
  expect(errors).toEqual([]);
  return plannedLoad({ type: "cross", sport, effort: "threshold", status: "planned", durationMin: null, distanceKm: null, ...amount, steps } as PlannedLoadInput, null, refs);
};

describe("load from a ride's and a swim's steps", () => {
  it("adds up 3x12 min at 95-100 % of FTP and what is around it", () => {
    // 36 min at 0.975: 57.0; 39 easy min at 0.65: 27.5.
    const l = load("15 min easy, 3x12 min @95-100% / 5 min easy, 14 min easy", "bike", { durationMin: 75 });
    expect(l).toBeGreaterThanOrEqual(84);
    expect(l).toBeLessThanOrEqual(85);
  });
  it("counts a swim's metres, and nothing for the rests at the wall", () => {
    // 800 m at CSS = 912 s: 25.3; 600 m easy at 0.88 = 777 s: 14.7.
    const l = load("400 m easy, 8x100 m @css / 20 s rest, 200 m easy", "swim", { distanceKm: 1.4 });
    expect(l).toBe(40);
    expect(load("400 m easy, 8x100 m @css / 60 s rest, 200 m easy", "swim", { distanceKm: 1.4 })).toBe(l);
  });
});
