import { describe, expect, it } from "vitest";
import recording from "./recording/api.json";
import forecast from "./recording/forecast.json";
import { DEFAULT_SETTINGS, SPORT_CHOICES } from "../../../../fartlek/src/shared/types";

describe("the Fartlek recording", () => {
  it("is a demo's, with nobody's account details in it", () => {
    const text = JSON.stringify(recording);
    expect(recording.activity).toMatch(/^demo:/);
    expect(text).not.toMatch(/"(sub|email|userId|user)":/);
    expect(text).not.toMatch(/"notes?":"/);
  });

  // The pages run on these settings: a field they ask for and the recording lacks would break the frames.
  it("has every setting Fartlek has, with choices it still knows", () => {
    const settings = recording.responses["/settings"];
    expect(Object.keys(settings)).toEqual(expect.arrayContaining(Object.keys(DEFAULT_SETTINGS)));
    expect(settings.sports.filter((s) => !(SPORT_CHOICES as readonly string[]).includes(s))).toEqual([]);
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
