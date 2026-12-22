import { describe, expect, it } from "vitest";
import recording from "./recording/api.json";
import forecast from "./recording/forecast.json";

describe("the Fartlek recording", () => {
  it("is a demo's, with nobody's account details in it", () => {
    const text = JSON.stringify(recording);
    expect(recording.activity).toMatch(/^demo:/);
    expect(text).not.toMatch(/"(sub|email|userId|user)":/);
    expect(text).not.toMatch(/"notes?":"/);
  });

  it("agrees with the forecast the page prints", () => {
    const marathon = recording.responses["/races"].find((r) => r.priority === "A")!;
    const { current } = recording.responses["/races/predictions"].predictions.find((p) => p.raceId === marathon.id)!;
    expect(forecast.seconds).toBe(current!.seconds);
    expect(forecast.goalSeconds).toBe(marathon.goalSeconds);
    // The prediction is the middle one of three; the page says so.
    expect(forecast.estimates.map((e) => e.seconds).sort((a, b) => a - b)[1]).toBe(forecast.seconds);
  });
});
