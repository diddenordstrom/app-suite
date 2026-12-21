import { describe, expect, it } from "vitest";
import { PAIN_WORDS, PAUSE, injuryWay, newPause, offerArea, painWord, pauseDay, pauseKind, pauseOn, pauseSkip, pauseTo, pausesType } from "./pause";
import { awayWeek } from "./away";
import { summarizeWeek } from "./compliance";

describe("sick mode's pause", () => {
  it("starts today with a short guess at its end", () => {
    expect(newPause("sickBody", "2026-12-15")).toEqual({ from: "2026-12-15", to: "2026-12-18" });
    expect(newPause("sickHead", "2026-12-15")).toEqual({ from: "2026-12-15", to: "2026-12-17" });
    expect(pauseDay("2026-12-15", "2026-12-16")).toBe(2);
  });

  it("stops every run; with a fever gym and other sport too; rest days stay", () => {
    expect(pausesType("sickHead", "threshold")).toBe(true);
    expect(pausesType("sickHead", "strength")).toBe(false);
    expect(pausesType("sickBody", "strength")).toBe(true);
    expect(pausesType("sickBody", "rest")).toBe(false);
  });

  it("is read by the engine as no running: a fever as off days, a head cold as no runs", () => {
    const at = (reason: "sickHead" | "sickBody") => awayWeek([{ from: "2026-12-14", to: "2026-12-20", ...pauseKind(reason), reason }], "2026-12-14", [2, 4, 0], 0);
    expect(at("sickBody")!.offDays).toHaveLength(7);
    expect(at("sickHead")!.runDays).toEqual([]);
    expect(at("sickHead")!.offDays).toEqual([]);
  });

  it("stretches while still ill, ends two fever-free days on, and stops yesterday when well", () => {
    const p = { from: "2026-12-15", to: "2026-12-18", reason: "sickBody" as const };
    expect(pauseTo(p, "still", "2026-12-16")).toBe("2026-12-18");
    expect(pauseTo(p, "still", "2026-12-18")).toBe("2026-12-20");
    expect(pauseTo(p, "feverFree", "2026-12-17")).toBe("2026-12-18");
    expect(pauseTo(p, "end", "2026-12-17")).toBe("2026-12-16");
    // Ended on its first day: the pause goes.
    expect(pauseTo(p, "end", "2026-12-15")).toBeNull();
    // Never past its longest.
    expect(pauseTo({ ...p, to: "2027-01-25" }, "still", "2027-01-25")).toBe("2027-01-25");
    expect(PAUSE.maxDays).toBe(42);
  });

  it("only a period with a reason is a pause", () => {
    const trip = { from: "2026-12-14", to: "2026-12-20", kind: "off" as const };
    expect(pauseOn([trip], "2026-12-15")).toBeNull();
    expect(pauseOn([trip, { ...trip, reason: "sickHead" as const }], "2026-12-15")?.reason).toBe("sickHead");
  });
});

describe("a paused week", () => {
  const w = (id: number, date: string, status: "planned" | "skipped", skipReason: string | null) => ({
    id, date, type: "easy" as const, distanceKm: 8, durationMin: null, zone2: false, sport: null, notes: null, status, skipReason,
    manualActivityId: null, manualUnlinked: false, steps: null, blueprint: null,
  });
  it("is paused, not behind, when its sessions were skipped as sick", () => {
    const sick = summarizeWeek("2026-12-07", [w(1, "2026-12-08", "skipped", "sick"), w(2, "2026-12-10", "skipped", "sick")], [], null, "2026-12-16");
    expect(sick.status).toBe("paused");
    const missed = summarizeWeek("2026-12-07", [w(1, "2026-12-08", "planned", null), w(2, "2026-12-10", "planned", null)], [], null, "2026-12-16");
    expect(missed.status).toBe("behind");
  });
});

describe("injury mode", () => {
  let id = 0;
  const pain = (date: string, level: number, area = "knee") => ({ id: ++id, date, activityId: null, area, level, note: null });

  it("stops the runs only, and skips them as injury", () => {
    expect(pauseKind("injury")).toEqual({ kind: "easy", runs: 0 });
    expect(pausesType("injury", "long")).toBe(true);
    expect(pausesType("injury", "strength")).toBe(false);
    expect(pausesType("injury", "cross")).toBe(false);
    expect(pauseSkip("injury")).toBe("injury");
    expect(pauseSkip("sickBody")).toBe("sick");
  });

  it("reads any stored level as one of the five words", () => {
    expect([0, 1, 2, 3, 4, 5, 6, 7, 8, 10].map(painWord)).toEqual(["none", "barely", "barely", "barely", "running", "changes", "changes", "changes", "cantRun", "cantRun"]);
    expect(PAIN_WORDS.map((w) => w.level)).toEqual([0, 2, 4, 6, 8]);
    // "Märks knappt" counts as a low day on the way back, "Känns när jag springer" doesn't.
    expect(PAIN_WORDS[1].level <= PAUSE.lowPain && PAIN_WORDS[2].level > PAUSE.lowPain).toBe(true);
  });

  it("walks the way back on days in a row at Lite or less, and a day that hurts starts it again", () => {
    const from = "2027-01-14";
    expect(injuryWay([], "knee", from, "2027-01-14")).toMatchObject({ step: 1, lowDays: 0, today: null, yesterday: null });
    const log = [pain("2027-01-14", 5), pain("2027-01-15", 3), pain("2027-01-16", 0)];
    expect(injuryWay(log, "knee", from, "2027-01-16")).toMatchObject({ step: 2, lowDays: 2, today: 0, yesterday: 3 });
    // Not answered yet today: yesterday's row counts.
    expect(injuryWay([...log, pain("2027-01-17", 0)], "knee", from, "2027-01-18")).toMatchObject({ step: 3, lowDays: 3, today: null });
    // The test jog hurt: back to step 1.
    expect(injuryWay([...log, pain("2027-01-17", 0), pain("2027-01-18", 5)], "knee", from, "2027-01-18").step).toBe(1);
    // A day not answered breaks the row; another area doesn't count; nothing before the pause counts.
    expect(injuryWay([pain("2027-01-15", 0), pain("2027-01-17", 0)], "knee", from, "2027-01-17").lowDays).toBe(1);
    expect(injuryWay([pain("2027-01-16", 0, "calf")], "knee", from, "2027-01-16").lowDays).toBe(0);
    expect(injuryWay([pain("2027-01-13", 0), pain("2027-01-14", 0)], "knee", from, "2027-01-14").lowDays).toBe(1);
  });

  it("offers the area with the most days among the pain that counted", () => {
    const log = [pain("2027-01-10", 5, "calf"), pain("2027-01-11", 5), pain("2027-01-12", 6), pain("2027-01-13", 5)];
    expect(offerArea(log, ["2027-01-11", "2027-01-12", "2027-01-13"])).toBe("knee");
    expect(offerArea(log, [])).toBeNull();
  });

  it("keeps the injury limit at three days that hurt", () => {
    expect(PAUSE.testJogAfter).toBe(3);
    expect(PAUSE.lowPain).toBe(3);
  });
});
