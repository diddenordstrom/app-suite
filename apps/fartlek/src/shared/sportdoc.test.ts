import { describe, expect, it } from "vitest";
import { brickNote, plainNotes, sportDoc, sportEventName, type SportAccount } from "./intervalsdoc";
import { parseSteps, type StepRefs } from "./steps";
import type { TriSport } from "./types";

const NONE: SportAccount = { ftp: null, lthr: null, css: null }, ALL: SportAccount = { ftp: 210, lthr: 160, css: 104 };
const refs = (sport: TriSport, x: Partial<StepRefs> = {}): StepRefs => ({ sport, thresholdPace: null, thresholdHr: null, zones: null, easyPace: null, ftp: 200, css: 104, ...x });
const steps = (text: string, sport: TriSport) => parseSteps(text, "metric", sport).steps!;
const RIDE = "15 min lugnt, 3x12 min @95-100% / 5 min lugnt, 14 min lugnt", POOL = "400 m lugnt, 8x100 m @css / 20 s vila, 200 m lugnt";
const ride = (text: string, r = refs("bike"), acc = ALL) => sportDoc(steps(text, "bike"), r, "bike", acc);
const swim = (text: string, r = refs("swim"), acc = ALL, poolM: number | null = null) => sportDoc(steps(text, "swim"), r, "swim", acc, "en", poolM);

describe("a ride as intervals.icu text", () => {
  it("has our watts, and few reps written out so no rest can go missing", () => {
    expect(ride(RIDE)).toEqual({ steps: 7, missing: [], text: [
      "- 15m 110-150w intensity=warmup",
      "- 12m 190-200w intensity=interval",
      "- 5m intensity=recovery",
      "- 12m 190-200w intensity=interval",
      "- 5m intensity=recovery",
      "- 12m 190-200w intensity=interval",
      "- 14m 110-150w intensity=cooldown",
    ].join("\n") });
    expect(ride("10x30 s @300W / 90 s vila").text).toBe("9x\n- 30s 291-309w intensity=interval\n- 1m30s intensity=rest\n\n- 30s 291-309w intensity=interval");
    expect(ride("10x30 s @300W / 90 s vila").steps).toBe(19);
    expect(ride("30 km @z3").text).toBe("- 30km 150-180w intensity=active");
  });

  it("without our FTP takes a share of theirs, else heart rate, else a word", () => {
    const none = refs("bike", { ftp: null, zones: [128, 142, 152, 163] });
    expect(ride("15 min lugnt, 12 min @95-100%", none).text).toBe("- 15m 55-75% intensity=warmup\n- 12m 95-100% intensity=interval");
    expect(ride("12 min @95-100%", none, { ...NONE, lthr: 160 })).toEqual({ text: "- 12m 96-102% LTHR intensity=interval", steps: 1, missing: ["ftp"] });
    expect(ride("15 min lugnt, 12 min @95-100%, 3 min @115%", none, NONE)).toEqual({ text: "- Easy 15m intensity=warmup\n- Threshold 12m intensity=interval\n- Hard 3m intensity=interval", steps: 3, missing: ["ftp"] });
    expect(ride("12 min @230-245W", none, NONE).text).toBe("- 12m 230-245w intensity=interval");
    expect(ride("12 min @150")).toMatchObject({ text: "- 12m 92-96% LTHR intensity=active", missing: [] });
    expect(ride("12 min @150", refs("bike"), NONE)).toMatchObject({ text: "- Heart rate (150) 12m intensity=active", missing: ["lthr"] });
  });
});

describe("a swim as intervals.icu text", () => {
  it("has the pace as target and cue, the whole repeat and never a bare m", () => {
    const d = swim(POOL, refs("swim"), ALL, 25);
    expect(d).toEqual({ steps: 18, missing: [], text: [
      "pool length: 25m",
      "",
      "- Easy 400mtr intensity=warmup",
      "",
      "8x",
      "- CSS (1:44/100m) 100mtr 1:42-1:46/100m Pace intensity=interval",
      "- 20s intensity=rest",
      "",
      "- Easy 200mtr intensity=cooldown",
    ].join("\n") });
    expect(swim(POOL).text).not.toContain("pool length");
    expect(swim(POOL, refs("swim"), ALL, 22.86).text).not.toContain("pool length");
    expect(swim("1500 m @css+6").text).toBe("- Swim (1:50/100m) 1500mtr 1:48-1:52/100m Pace intensity=interval");
    expect(swim("2x100 m @1:52 / 50 m lugnt").text).toBe("2x\n- Swim (1:52/100m) 100mtr 1:50-1:54/100m Pace intensity=interval\n- Easy 50mtr intensity=recovery");
  });

  it("without our CSS takes a share of theirs, else a word, and never heart rate", () => {
    const none = refs("swim", { css: null });
    expect(swim("100 m @css", none).text).toBe("- CSS 100mtr 98-102% Pace intensity=interval");
    expect(swim("100 m @css, 100 m @css+3", none, { ...NONE, lthr: 160 })).toEqual({ text: "- CSS 100mtr intensity=interval\n- CSS (+3 s) 100mtr intensity=interval", steps: 2, missing: ["css"] });
    expect(swim("100 m @1:52", none, NONE)).toMatchObject({ missing: ["css"] });
    expect(swim("400 m lugnt", none, NONE)).toMatchObject({ text: "- Easy 400mtr intensity=active", missing: [] });
    expect(swim("400 m @140").text).toBe("- Heart rate (140) 400mtr intensity=active");
  });
});

it("names the session, says what a brick follows, and keeps notes from being read as steps", () => {
  expect(sportEventName(steps(RIDE, "bike"), "bike", "threshold", "sv")).toBe("Cykel tröskel 3×12 min");
  expect(sportEventName(steps(POOL, "swim"), "swim", "threshold", "en")).toBe("Swim threshold 8×100 m");
  expect(sportEventName(steps("60 min lugnt", "bike"), "bike", null, "sv")).toBe("Cykel");
  expect(brickNote("bike", "sv")).toBe("Direkt efter cykeln");
  expect(plainNotes("Ta med:\n- 30s stretch\n  * 2 km\n8x\nklart - 5m")).toBe("Ta med:\n• 30s stretch\n  • 2 km\n8 ×\nklart - 5m");
});
