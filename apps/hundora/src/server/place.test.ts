import { describe, expect, it } from "vitest";
import { guessChapters, guessSkip, placeIn, type Heard } from "./place";

const tracks = (...titles: string[]) => titles.map((title, i) => ({ title, end: (i + 1) * 100 }));
const heard = (t: string[], time: number, more: Partial<Heard> = {}): Heard => ({ tracks: tracks(...t), time, progress: time / (t.length * 100), finished: false, ...more });
const EIGHT = Array.from({ length: 8 }, (_, i) => `Kapitel ${i + 1}`);

describe("where somebody who listens has come", () => {
  it("goes track by track, without the intro", () => {
    const t = ["Intro", ...EIGHT, "Eftertext"];
    expect(guessSkip(tracks(...t), 8)).toBe(1);
    expect(guessChapters(tracks(...t))).toBe(8);
    expect([50, 100, 250, 300, 895, 1000].map((s) => placeIn(heard(t, s), 8, 1).pos)).toEqual([0, 0, 1, 2, 7, 8]);
    expect(placeIn(heard(t, 300), 8, 1).exact).toBe(true);
  });
  it("puts what it can't tell apart first, so that nothing opens early", () => {
    // Ten tracks and eight chapters: it may be a prologue and an epilogue, or two of either.
    const t = ["Prolog", ...EIGHT, "Epilog"];
    expect(guessSkip(tracks(...t), 8)).toBe(2);
    expect(placeIn(heard(t, 300), 8, 2).pos).toBe(1);
  });
  it("leaves room when the tracks are something else than chapters", () => {
    expect(placeIn(heard(["Boken"], 50), 38, 0)).toEqual({ pos: 17, exact: false });
    const discs = Array.from({ length: 90 }, (_, i) => `Spår ${i + 1}`);
    expect(placeIn(heard(discs, 4500), 38, 0)).toEqual({ pos: 17, exact: false });
    expect(placeIn(heard(["Boken"], 1), 38, 0).pos).toBe(0);
    // Not even at the very end, until it is finished.
    expect(placeIn(heard(["Boken"], 99.9), 38, 0).pos).toBeLessThan(38);
    expect(placeIn(heard(["Boken"], 10, { finished: true }), 38, 0).pos).toBe(38);
  });
  it("counts in percent without chapters", () => {
    expect(placeIn(heard(EIGHT, 420), null, 0)).toEqual({ pos: 52, exact: false });
    expect(placeIn(heard(EIGHT, 800), null, 0).pos).toBe(99);
    expect(placeIn(heard([], 0, { progress: 0.31 }), null, 0).pos).toBe(31);
    expect(guessChapters(tracks("Boken"))).toBeNull();
  });
});
