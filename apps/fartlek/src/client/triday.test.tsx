import { describe, expect, it } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { MemoryRouter } from "react-router-dom";
import { MixedDayCard, partHeight, SportLegend, TimeBars, TimeFigure } from "./triday";
import { WeekFigure } from "./pages/Home";
import type { HomeData } from "./types";
import { parseSteps } from "@/shared/steps";
import type { SportWeek, SportWeekRow } from "@/shared/sportweek";
import type { DayRow, MixedDay } from "@/shared/triday";
import type { Workout } from "@/shared/types";

const D = "2026-11-19", h = (n: number) => n * 3600;
const row = (o: Partial<SportWeekRow>): SportWeekRow => ({ sport: "run", doneS: 0, soFarS: 0, weekS: 0, doneM: 0, soFarM: 0, weekM: 0, estimated: false, ...o });
const week = (o: Partial<SportWeek>): SportWeek => ({ rows: [], doneS: h(4), soFarS: h(6), weekS: h(12), sessionsDone: 0, sessionsSoFar: 0, sessionsWeek: 0, estimated: false, ...o });
const text = (el: React.ReactElement) => renderToStaticMarkup(<MemoryRouter>{el}</MemoryRouter>).replace(/<svg.*?<\/svg>/g, "").replace(/<[^>]*>/g, "|").replace(/\u00a0/g, " ").replace(/\|+/g, "|");
const wo = (id: number, o: Partial<Workout>): Workout => ({ id, date: D, type: "easy", distanceKm: null, durationMin: null, zone2: false, sport: null, notes: null, status: "planned", skipReason: null, manualActivityId: null, manualUnlinked: false, steps: null, blueprint: null, ...o });

describe("the week in time", () => {
  it("replaces the km only when the week has time to show", () => {
    expect(text(<WeekFigure week={{ actualKm: 3, targetKm: 9, soFarKm: 4, sportWeek: week({}) } as unknown as HomeData["week"]} ringGoal={9} />)).toContain("|4:00|/ 6:00 h|");
    expect(text(<TimeFigure week={week({ soFarS: 0, weekS: 0 })} />)).toBe("|4:00|h|");
  });

  it("gives each sport's sum in its own unit, and what was due once it is behind", () => {
    const s = text(<SportLegend rows={[row({ sport: "swim", doneS: h(2), soFarS: h(2), weekS: h(3), doneM: 4200, soFarM: 4200, weekM: 5700 }), row({ sport: "bike", doneS: 8340, soFarS: 8100, weekS: h(5) }), row({ soFarM: 9000, soFarS: h(1), weekM: 30000, weekS: h(3) }), row({ sport: "gym", doneS: 2700, soFarS: 2700, weekS: 2700 })]} />);
    expect(s).toMatch(/4 200 m\|.*2:19 h\|.*0 av 9 km\|.*0:45 h\|/);
  });

  it("says every bar in words, and never makes a sliver or a giant of a short session", () => {
    const parts = [{ sport: "bike" as const, state: "done" as const, secs: 3660, estimated: false, workout: null }, { sport: "run" as const, state: "missed" as const, secs: 0, estimated: false, workout: wo(1, {}) }];
    const html = renderToStaticMarkup(<TimeBars days={[{ date: D, parts }, { date: "2026-11-20", parts: [] }]} today={D} />).replace(/\u00a0/g, " ");
    expect(html).toContain("torsdag: Cykel 1:01 h, klart; Lugnt, missat");
    expect(html).toContain("fredag: inget");
    expect([partHeight(60, 9000), partHeight(600, 600), partHeight(9000, 9000)]).toEqual([8, 17, 104]);
  });
});

describe("today with several sports", () => {
  const planned = (w: Workout, sport: DayRow["sport"], load = 60): DayRow => ({ sport, state: "planned", secs: h(1), estimated: false, load, workout: w, activity: null });
  const ride: DayRow = { sport: "bike", state: "done", secs: 3660, estimated: false, load: 42, workout: wo(1, { type: "cross", sport: "bike", effort: "easy", durationMin: 60, slot: "am" }), activity: { id: "r", name: "Ride", typeKey: "road_biking", isRun: false, date: D, startTimeLocal: `${D} 07:00:00`, distanceM: 29000, durationS: 3660 } };
  const card = (rows: DayRow[]) => {
    const day: MixedDay = { rows, secs: rows.reduce((a, r) => a + r.secs, 0), load: rows.reduce((a, r) => a + r.load, 0), estimated: false };
    return renderToStaticMarkup(<MemoryRouter><MixedDayCard data={{ today: D, watch: null, week: { sessions: rows.filter((r) => r.workout).map((r) => ({ workout: r.workout })) } } as unknown as HomeData} day={day} /></MemoryRouter>).replace(/\u00a0/g, " ");
  };

  it("leads with the session left, what the ride did to it, and the day's sum", () => {
    const html = card([ride, planned(wo(2, { type: "threshold", distanceKm: 10, slot: "pm", steps: parseSteps("2 km easy, 3x8 min @threshold / 2 min jog", "metric").steps }), "run", 62)]);
    for (const s of ["Tröskel, löpning", "3×8 min tröskel. Benen har redan en timme cykel i sig, så första repan", "Cykel lugnt · 61 min", "Fm · belastning 42", "Tröskel · 10 km", "Dagen: 2:01 h · belastning 104"]) expect(html).toContain(s);
    expect(html).toContain('href="/activities/r"');
  });

  it("shows a ride alone with why it is there, and no sum of one", () => {
    const html = card([planned(wo(3, { type: "cross", sport: "bike", effort: "threshold", durationMin: 75 }), "bike", 84)]);
    expect(html).toContain("Tröskel, cykling");
    expect(html).toContain("effekten du kan hålla ungefär en timme");
    expect(html).not.toContain("Dagen:");
  });

  it("shows a brick as one thing in two rows, and a done day as done", () => {
    const html = card([planned(wo(4, { type: "cross", sport: "bike", effort: "long", durationMin: 180 }), "bike"), planned(wo(5, { distanceKm: 5, brickOf: 4 }), "run")]);
    expect(html).toContain("Brick: cykling och löpning");
    expect(html).toContain("Direkt efter cykeln · belastning 60");
    expect(card([ride])).toContain("Klart för idag");
  });

  it("keeps the way into a gym session", () => {
    expect(card([ride, planned(wo(6, { type: "strength", durationMin: 45 }), "gym")])).toContain(`/gym/session?date=${D}`);
  });
});
