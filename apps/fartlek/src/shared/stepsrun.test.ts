import { describe, expect, it } from "vitest";
import { intervalsDoc } from "./intervalsdoc";
import { matchSteps, verdictOf } from "./stepmatch";
import { amountOf, profile, TARGET_CHOICES, TEMPLATES, withAmount } from "./stepedit";
import { flattenSteps, parseSteps, plannedFromSteps, resolveTarget, stepsName, stepsSummary, stepsText, stepTotals, type StepRefs } from "./steps";
import type { Lap } from "./types";

/*
 * What a run's step text turns into, all the way to the watch, as it was before rides and swims had steps
 * (docs/decisions/fartlek-triathlon.md). The snapshot was written by that code; a run must never read differently.
 */

const AMOUNTS = ["2 km", "1.5 km", "1,5 km", "400 m", "10 min", "45 s", "90 sek", "3", "1 mi", "12 minuter"];
const TARGETS = ["", "lugnt", "easy", "jogg", "vila", "@tröskel", "@threshold", "tempo", "@undertröskel", "strides", "@z1", "@z2", "@zon 3", "@z4", "@z5", "@90%", "@105 %", "@4:40", "@165", "@165 bpm", "@tröskel:puls", "lugnt:tempo", "lugnt:puls"];
const SESSIONS = [
  "", "2 km lugnt, 3x8 min @tröskel / 2 min jogg, 1.5 km lugnt", "10 min easy, 6x400 m @3:50 / 90 s jog, 10 min easy", "6 km lugnt, 4x20 s strides / 1 min jogg",
  "5x1 km @4:00", "2x400 m @4:00 / 90 s jogg", "1x5 km @90% / 1 km lugnt", "12x1 min @z5 / 1 min vila, 5 min", "3 km easy; 3 km @z3; 3 km @threshold; 1 km easy",
  "8x100 m @3:20 / 20 s rest", "2 km lugnt, 2x3 km @92% / 1 km lugnt, 2 km",
];
/** What a ride or a swim may say, and a run may not. */
const NOT_RUN = ["10 min @css", "100 m @css+3", "12 min @95-100%", "12 min @ftp", "12 min @240w", "12 min @230-245W", "10 min @tröskl", "100 m @1:52/100m", "400 m stilla", "60x1 min", "3x8 min / 1 min / 1 min", "0 km", "8 min @40%", "8 min @z6", "hej", "8 min @165:fart", "8 min @165:watt"];

const REFS: Record<string, StepRefs> = {
  full: { thresholdPace: 250, thresholdHr: 170, zones: [129, 145, 158, 170], easyPace: 330 },
  bare: { thresholdPace: null, thresholdHr: null, zones: null, easyPace: null },
};
const laps = (n: number): Lap[] => Array.from({ length: n }, (_, i) => ({ index: i, distanceM: i % 2 ? 1900 : 700, durationS: i % 2 ? 480 : 240, avgHr: i % 2 ? 168 : 140, startS: Math.floor(i / 2) * 720 + (i % 2) * 240, trigger: "manual" }));

function everything(text: string) {
  return (["metric", "imperial"] as const).map((units) => {
    const p = parseSteps(text, units, "sv");
    if (!p.steps) return p;
    const s = p.steps;
    return {
      steps: s, sv: stepsText(s, "sv", units), en: stepsText(s, "en", units), summary: stepsSummary(s, "sv", units), name: stepsName(s, { distanceKm: 8, durationMin: null }, "sv", units),
      roles: flattenSteps(s).map((f) => `${f.role}${f.rep ?? ""}`).join(" "),
      amounts: s.items.map((i) => amountOf(i.kind === "step" ? i.step : i.work, units)), back: s.items.map((i) => { const d = i.kind === "step" ? i.step : i.work; return withAmount(d, amountOf(d, units), units); }),
      by: Object.fromEntries(Object.entries(REFS).map(([k, refs]) => [k, {
        planned: plannedFromSteps(s, refs), totals: stepTotals(s, refs), targets: s.items.map((i) => resolveTarget(i.kind === "step" ? i.step : i.work, refs)),
        watch: [intervalsDoc(s, refs, 170), intervalsDoc(s, refs, null)], profile: profile(s, refs),
      }])),
    };
  });
}

describe("a run's steps", () => {
  it("read, count and reach the watch as they did before the other sports", () => {
    const texts = [...AMOUNTS.map((a) => `${a} lugnt`), ...TARGETS.map((t) => `8 min ${t}`), ...SESSIONS, ...NOT_RUN];
    expect(texts.map((t) => `${t} => ${JSON.stringify(everything(t))}`).join("\n")).toMatchSnapshot();
  });

  it("are judged as before", () => {
    const out = SESSIONS.filter(Boolean).map((text) => {
      const m = matchSteps(parseSteps(text, "metric").steps!, laps(9), null, REFS.full);
      return `${text} => ${JSON.stringify([m, m.ok ? verdictOf(m) : null])}`;
    });
    expect(out.join("\n")).toMatchSnapshot();
  });

  it("have the builder's choices and templates as before", () => {
    expect(JSON.stringify({ TARGET_CHOICES, TEMPLATES })).toMatchSnapshot();
  });
});
