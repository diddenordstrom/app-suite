import { describe, expect, it } from "vitest";
import { addItem, amountOf, choiceOf, profile, SPORT_CHOICES, SPORT_REST_CHOICES, SPORT_TEMPLATES, targetFor, withAmount, withRange, withTarget } from "./stepedit";
import { stepRows } from "./steprows";
import { flattenSteps, parseSteps, plannedFromSteps, readSteps, resolveTarget, stepsSummary, stepsText, stepTotals, swimSecs, withJudge, type StepRefs } from "./steps";
import { TRI_SPORTS, type TriSport } from "./types";

const BIKE: StepRefs = { sport: "bike", thresholdPace: null, thresholdHr: 162, zones: [130, 144, 154, 165], easyPace: null, ftp: 245 };
const SWIM: StepRefs = { sport: "swim", thresholdPace: null, thresholdHr: null, zones: null, easyPace: null, css: 114 };
const RIDE = "15 min lugnt, 3x12 min @95-100% / 5 min lugnt, 14 min lugnt";
const POOL = "400 m lugnt, 8x100 m @css / 20 s vila, 200 m lugnt";
const read = (text: string, sport: TriSport) => { const p = parseSteps(text, "metric", sport); expect(p.errors).toEqual([]); return p.steps!; };
const target = (text: string, sport: TriSport) => { const i = read(text, sport).items[0]; return i.kind === "step" ? i.step.target : i.work.target; };
const error = (text: string, sport: TriSport) => parseSteps(text, "metric", sport).errors.map((e) => e.key);

describe("a ride's step text", () => {
  it("reads both languages to the same steps, and writes them back", () => {
    const s = read(RIDE, "bike");
    expect(read("15 min easy, 3x12 min @95-100% / 5 min easy, 14 min easy", "bike")).toEqual(s);
    expect(s).toEqual({ v: 1, items: [
      { kind: "step", step: { min: 15, target: { kind: "easy" } } },
      { kind: "repeat", times: 3, work: { min: 12, target: { kind: "ftp", lo: 95, hi: 100 } }, rest: { min: 5, target: { kind: "easy" } } },
      { kind: "step", step: { min: 14, target: { kind: "easy" } } },
    ] });
    expect(stepsText(s, "sv", "metric")).toBe(RIDE);
    expect(readSteps(JSON.stringify(s))).toEqual(s);
    expect(stepsSummary(s, "sv", "metric")).toBe("3×12 min 95-100%");
    expect(flattenSteps(s).map((f) => f.role)).toEqual(["warmup", "work", "recovery", "work", "recovery", "work", "cooldown"]);
  });

  it("aims at FTP, watts, zones or heart rate", () => {
    expect(target("10 min @ftp", "bike")).toEqual({ kind: "ftp", lo: 100, hi: 100 });
    expect(target("10 min @tröskel", "bike")).toEqual({ kind: "ftp", lo: 100, hi: 100 });
    expect(target("10 min @95 – 100 % av FTP", "bike")).toEqual({ kind: "ftp", lo: 95, hi: 100 });
    expect(target("10 min @100-95%", "bike")).toEqual({ kind: "ftp", lo: 95, hi: 100 });
    expect(target("10 min @90%", "bike")).toEqual({ kind: "ftp", lo: 90, hi: 90 });
    expect(target("10 min @230-245W", "bike")).toEqual({ kind: "watts", lo: 230, hi: 245 });
    expect(target("10 min @240 watt", "bike")).toEqual({ kind: "watts", lo: 240, hi: 240 });
    expect(target("10 min @z2", "bike")).toEqual({ kind: "zone", zone: 2 });
    expect(target("10 min @150", "bike")).toEqual({ kind: "hr", bpm: 150 });
    // A bare number is minutes on the bike, and short efforts keep their seconds.
    expect(read("10 lugnt, 8x30 s @300W / 4 min", "bike").items).toEqual([
      { kind: "step", step: { min: 10, target: { kind: "easy" } } }, { kind: "repeat", times: 8, work: { s: 30, target: { kind: "watts", lo: 300, hi: 300 } }, rest: { min: 4, target: { kind: "easy" } } },
    ]);
  });

  it("can be judged on heart rate, and says so in its text", () => {
    const s = read("60 min lugnt:puls", "bike");
    expect(resolveTarget(flattenSteps(s)[0].def, BIKE).judge).toBe("hr");
    expect(stepsText(s, "sv", "metric", "bike")).toBe("60 min lugnt:puls");
    expect(read("60 min easy:watt", "bike")).toEqual(read("60 min easy", "bike"));
    expect(withJudge(s, 0, "step", "power", "bike")).toEqual(read("60 min easy", "bike"));
  });
});

describe("a swim's step text", () => {
  it("reads metres and seconds in both languages, and writes them back", () => {
    const s = read(POOL, "swim");
    expect(read("400 m easy, 8x100 m @css / 20 s rest, 200 m easy", "swim")).toEqual(s);
    expect(s.items[1]).toEqual({ kind: "repeat", times: 8, work: { m: 100, target: { kind: "css", lo: 0, hi: 0 } }, rest: { s: 20, target: { kind: "rest" } } });
    expect(stepsText(s, "sv", "metric")).toBe(POOL);
    expect(stepsText(s, "en", "imperial")).toBe("400 m easy, 8x100 m @css / 20 s rest, 200 m easy");
    // A bare rest is the wall, a rest with metres is swum.
    expect(read("8x100 @css / 20 s, 1.5 km", "swim").items).toEqual([s.items[1], { kind: "step", step: { m: 1500, target: null } }]);
    expect((read("4x100 m @css / 50 m", "swim").items[0] as { rest: unknown }).rest).toEqual({ m: 50, target: { kind: "easy" } });
  });

  it("aims at CSS, a pace per 100 m or a zone", () => {
    expect(target("100 m @css+3", "swim")).toEqual({ kind: "css", lo: 3, hi: 3 });
    expect(target("100 m @css-2", "swim")).toEqual({ kind: "css", lo: -2, hi: -2 });
    expect(target("100 m @css+2-5", "swim")).toEqual({ kind: "css", lo: 2, hi: 5 });
    expect(target("100 m @1:52", "swim")).toEqual({ kind: "pace100", sec: 112 });
    expect(target("100 m @z4", "swim")).toEqual({ kind: "zone", zone: 4 });
    // The unit's slash is not a repeat's rest, and a rest of 100 m is not the unit.
    expect(read("8x100 m @1:52/100m / 20 s vila", "swim")).toEqual(read("8x100 m @1:52 / 20 s vila", "swim"));
    expect(read("8x100 m @1:52/100 m lugnt", "swim").items[0]).toMatchObject({ rest: { m: 100, target: { kind: "easy" } } });
  });
});

describe("the text", () => {
  it.each(TRI_SPORTS)("of every %s target and template survives the round trip", (sport) => {
    const texts = sport === "bike" ? ["10 min @ftp", "10 min @88%", "10 min @88-94%", "30 s @400W", "20 km @z3", "5 min vila", "10 min", "10 min @z2:puls"] : ["100 m @css-5..-2", "100 m @css-2..+2", "100 m @css+3", "50 m @0:58", "30 s vila", "10 min lugnt", "100 m @z5"];
    for (const s of [...texts.map((x) => read(x, sport)), ...SPORT_TEMPLATES[sport].map((x) => x.steps)]) for (const l of ["sv", "en"] as const) expect(read(stepsText(s, l, "metric", sport), sport)).toEqual(s);
  });

  it("says what is wrong, for the sport", () => {
    expect(error("10 min jogg", "bike")).toEqual(["tri.sessions.err.bikeTarget"]);
    expect(error("10 min @4:40", "bike")).toEqual(["tri.sessions.err.bikeTarget"]);
    expect(error("10 min @css", "bike")).toEqual(["tri.sessions.err.bikeTarget"]);
    expect(error("100 m @95%", "swim")).toEqual(["tri.sessions.err.swimTarget"]);
    expect(error("100 m strides", "swim")).toEqual(["tri.sessions.err.swimTarget"]);
    expect(error("10 min @z2:tempo", "bike")).toEqual(["tri.sessions.err.bikeJudge"]);
    expect(error("100 m @css:watt", "swim")).toEqual(["tri.sessions.err.swimJudge"]);
    expect(error("4x100 m @css / 50 m vila", "swim")).toEqual(["tri.sessions.err.restTime"]);
    expect(error("10 min @20%", "bike")).toEqual(["steps.badTarget"]);
    expect(error("100 m @0:20", "swim")).toEqual(["steps.badTarget"]);
    expect(error("0 min", "bike")).toEqual(["steps.badAmount"]);
    expect(error("1:30 lugnt", "bike")).toEqual(["steps.cantRead"]);
    expect(error("60x50 m @css", "swim")).toEqual(["steps.badRepeat"]);
    expect(parseSteps("10 min lugnt, 5 min @fort", "metric", "bike").errors).toEqual([{ key: "tri.sessions.err.bikeTarget", params: { text: "fort", item: 2 } }]);
  });

  it("takes the sport in either place, and is a run's without one", () => {
    expect(parseSteps(RIDE, "metric", "sv", "bike")).toEqual(parseSteps(RIDE, "metric", "bike"));
    expect(parseSteps("2 km lugnt", "metric", "run")).toEqual(parseSteps("2 km lugnt", "metric"));
  });
});

describe("what a target means", () => {
  const at = (text: string, refs: StepRefs) => resolveTarget(flattenSteps(read(text, refs.sport as TriSport))[0].def, refs);
  it("is watts from the FTP, and the zone's heart rate without one", () => {
    expect(at("12 min @95-100%", BIKE)).toMatchObject({ watts: [233, 245], pace: null, judge: "power" });
    expect(at("12 min @ftp", BIKE).watts).toEqual([238, 252]);
    expect(at("12 min lugnt", BIKE)).toMatchObject({ watts: [135, 184], hrCeiling: true });
    expect(at("12 min @z4", BIKE).watts).toEqual([221, 257]);
    expect(at("12 min @z4", { ...BIKE, powerZones: [140, 190, 225, 260] }).watts).toEqual([225, 260]);
    const none = { ...BIKE, ftp: null };
    expect(at("12 min @95-100%", none)).toMatchObject({ watts: null, hr: [155, 165], judge: "hr" });
    expect(at("3 min @115%", none)).toMatchObject({ watts: null, hr: null, judge: null });
    expect(at("12 min @230-245W", none)).toMatchObject({ watts: [230, 245], judge: "power" });
    expect(at("12 min @ftp", { ...none, zones: null }).judge).toBeNull();
  });
  it("is a pace per 100 m from the CSS, and nothing without one", () => {
    expect(at("100 m @css", SWIM)).toMatchObject({ pace100: [112, 116], pace: null, judge: "pace" });
    expect(at("100 m @css+3", SWIM).pace100).toEqual([115, 119]);
    expect(at("100 m @css-5..-2", SWIM).pace100).toEqual([109, 112]);
    expect(at("100 m lugnt", SWIM)).toMatchObject({ pace100: [122, 131], hrCeiling: true });
    expect(at("100 m @css", { ...SWIM, css: null, zones: [130, 144, 154, 165] })).toMatchObject({ pace100: null, judge: null });
    expect(at("100 m lugnt", { ...SWIM, css: null, zones: [130, 144, 154, 165] }).judge).toBeNull();
    expect(at("20 s vila", SWIM).judge).toBeNull();
  });
});

describe("the planned amount", () => {
  it("of a ride is its minutes, or its km when it is all distance", () => {
    expect(plannedFromSteps(read(RIDE, "bike"), BIKE, "bike")).toEqual({ distanceKm: null, durationMin: 75 });
    expect(plannedFromSteps(read("60 km lugnt", "bike"), BIKE, "bike")).toEqual({ distanceKm: 60, durationMin: null });
    expect(plannedFromSteps(read("15 min lugnt, 27 km @z3", "bike"), BIKE, "bike")).toEqual({ distanceKm: null, durationMin: 75 });
  });
  it("of a swim is its metres and the whole session's minutes; the wall is not swum", () => {
    const s = read(POOL, "swim");
    // 400 + 200 m at 2:06.5 and 800 m at 1:54, and seven rests of 20 s.
    expect(swimSecs(s, SWIM)).toBe(Math.round(6 * 126.5 + 8 * 114));
    expect(plannedFromSteps(s, SWIM, "swim")).toEqual({ distanceKm: 1.4, durationMin: Math.round((6 * 126.5 + 8 * 114 + 140) / 60) });
    expect(plannedFromSteps(read("8x100 m @css / 90 s vila", "swim"), SWIM, "swim").durationMin! * 60 - swimSecs(read("8x100 m @css / 90 s vila", "swim"), SWIM)).toBeGreaterThan(9 * 60);
    expect(plannedFromSteps(s, { ...SWIM, css: null }, "swim").distanceKm).toBe(1.4);
    expect(stepTotals(s, SWIM).km).toBeCloseTo(1.4);
  });
});

describe("the list in the dialog", () => {
  it("has a row per step and the rest between reps", () => {
    expect(stepRows(read(RIDE, "bike"), BIKE, "bike")).toEqual([
      { item: 0, role: "warmup", label: "warmup", times: null, amount: { min: 15 }, target: [{ kind: "word", word: "easy" }], band: "easy" },
      { item: 1, role: "work", label: null, times: 3, amount: { min: 12 }, target: [{ kind: "watts", lo: 233, hi: 245 }, { kind: "pct", lo: 95, hi: 100, ofFtp: false }], band: "hard" },
      { item: 1, role: "recovery", label: "restBetween", times: null, amount: { min: 5 }, target: [{ kind: "word", word: "easy" }], band: "easy" },
      { item: 2, role: "cooldown", label: "cooldown", times: null, amount: { min: 14 }, target: [{ kind: "word", word: "easy" }], band: "easy" },
    ]);
  });
});

describe("the builder's edits", () => {
  it.each(TRI_SPORTS)("offer targets a %s can have, each readable as text", (sport) => {
    for (const c of [...SPORT_CHOICES[sport], ...SPORT_REST_CHOICES[sport]]) {
      expect(choiceOf(targetFor(c))).toBe(c);
      const amount = c === "rest" ? { s: 20 } : sport === "bike" ? { min: 5 } : { m: 100 };
      const s = { v: 1 as const, items: [{ kind: "step" as const, step: withTarget({ ...amount, target: null }, c) }] };
      expect(read(stepsText(s, "sv", "metric", sport), sport)).toEqual(s);
    }
    for (const kind of ["step", "repeat"] as const) { const s = addItem(null, kind, sport); expect(read(stepsText(s, "en", "metric", sport), sport)).toEqual(s); }
  });
  it("keep metres and seconds in the water, and a range in order", () => {
    expect(amountOf({ m: 1500 }, "metric")).toEqual({ value: 1500, unit: "m" });
    expect(withAmount({ m: 100, target: null }, { value: 20, unit: "s" }, "metric", "swim")).toEqual({ s: 20, target: null });
    expect(withAmount({ min: 5, target: null }, { value: 200, unit: "m" }, "metric", "swim")).toEqual({ m: 200, target: null });
    expect(withRange({ min: 5, target: { kind: "ftp", lo: 95, hi: 100 } }, "lo", 105).target).toEqual({ kind: "ftp", lo: 105, hi: 105 });
  });
  it("draw the profile by time, a swim's metres included", () => {
    const segs = profile(read(POOL, "swim"), SWIM);
    expect(segs).toHaveLength(17);
    expect(segs[1].min * 60).toBeCloseTo(114);
  });
});
