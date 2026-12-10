import { describe, expect, it } from "vitest";
import { compass, summarizeWeather, weatherSamples, type WeatherHour } from "./weather";

const H = (t: number, o: Partial<WeatherHour> = {}): WeatherHour => ({ t, temp: null, dew: null, rh: null, feels: null, wind: null, gust: null, dir: null, precip: null, cloud: null, ...o });

describe("weather during a run", () => {
  const t0 = 1_800_000_000 - (1_800_000_000 % 3600); // on the hour
  const hours = [
    H(t0, { temp: 10, dew: 4, rh: 70, wind: 2, gust: 5, dir: 350, precip: 0, cloud: 20 }),
    H(t0 + 3600, { temp: 14, dew: 6, rh: 60, wind: 4, gust: 9, dir: 10, precip: 1.2, cloud: 80 }),
    H(t0 + 7200, { temp: 16, dew: 6, rh: 55, wind: 4, gust: 7, dir: 20, precip: 0, cloud: 50 }),
  ];

  it("samples every 10 minutes from start to end, interpolating between the hours", () => {
    const s = weatherSamples(hours, t0 + 1800, t0 + 1800 + 75 * 60);
    expect(s.map((x) => x.min)).toEqual([0, 10, 20, 30, 40, 50, 60, 70, 75]);
    expect(s[0].temp).toBe(12); // halfway from 10 to 14
    expect(s.at(-1)!.temp).toBe(15.5); // 15 min past the second hour, on the way to 16: 14 + 2 * 0.75
    // 350° to 10° goes through north, not round through south.
    expect(s[0].dir).toBe(0);
  });

  it("summarizes: means, start and end, strongest gust, rain in the hours the run covers", () => {
    const start = t0 + 1800, end = t0 + 1800 + 3600;
    const s = weatherSamples(hours, start, end);
    const w = summarizeWeather(hours, s, start, end);
    expect(w.tempStart).toBe(12);
    expect(w.tempEnd).toBe(15);
    expect(w.gustMax).toBe(9); // the second hour itself falls inside the run
    // The 1.2 mm fell in the hour before t0+3600; the run covers its second half.
    expect(w.precip).toBe(0.6);
    expect(w.dir).not.toBeNull();
    expect(w.dir! < 20 || w.dir! > 350).toBe(true);
  });

  it("gives nothing outside the hours it has", () => {
    expect(weatherSamples(hours, t0 - 7200, t0 - 3600)).toEqual([]);
  });

  it("names the compass point the wind comes from", () => {
    expect(compass(0, "sv")).toBe("N");
    expect(compass(225, "sv")).toBe("SV");
    expect(compass(90, "en")).toBe("E");
    expect(compass(355, "en")).toBe("N");
  });
});
