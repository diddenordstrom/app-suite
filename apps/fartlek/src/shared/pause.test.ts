import { describe, expect, it } from "vitest";
import { PAUSE, newPause, pauseDay, pauseKind, pauseOn, pauseTo, pausesType } from "./pause";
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
