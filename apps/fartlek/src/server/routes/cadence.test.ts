import { describe, expect, it } from "vitest";
import { lapCadence } from "./overview";

describe("lapCadence", () => {
  it("weights laps by time and leaves out walking laps and laps without cadence", () => {
    expect(lapCadence([
      { durationS: 600, cadence: 170 },
      { durationS: 300, cadence: 176 },
      { durationS: 120, cadence: 80 },
      { durationS: 60, cadence: null },
    ])).toBe(172);
  });
  it("is null when the watch gave no cadence", () => {
    expect(lapCadence([{ durationS: 600, cadence: null }])).toBeNull();
    expect(lapCadence([])).toBeNull();
  });
});
