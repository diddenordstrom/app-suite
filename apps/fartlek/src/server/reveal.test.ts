import { describe, expect, it } from "vitest";
import { bidRace, buildReveal } from "./reveal";
import type { Race } from "../shared/types";

type R = Pick<Race, "id" | "date" | "priority">;

const bid = (raceId: number, seconds: number) => ({ raceId, name: "Race", distanceKm: 42.195, seconds });

describe("race bid reveal", () => {
  it("prefers the next A race over an earlier B race", () => {
    const races: R[] = [{ id: 1, date: "2027-03-01", priority: "B" }, { id: 2, date: "2027-05-01", priority: "A" }, { id: 3, date: "2027-04-01", priority: "A" }];
    expect(bidRace(races, "2027-01-01")?.id).toBe(3);
  });
  it("falls back to the next race, and skips past ones", () => {
    const races: R[] = [{ id: 1, date: "2026-12-01", priority: "A" }, { id: 2, date: "2027-03-01", priority: "C" }];
    expect(bidRace(races, "2026-12-16")?.id).toBe(2);
    expect(bidRace([] as R[], "2026-12-16")).toBeNull();
  });
  it("reports the change in seconds, negative when faster", () => {
    expect(buildReveal(bid(1, 11715), bid(1, 11692))?.bid).toMatchObject({ before: 11715, seconds: 11692, deltaS: -23 });
  });
  it("gives nothing when the race changed or a bid is missing", () => {
    expect(buildReveal(bid(1, 100), bid(2, 90))).toBeNull();
    expect(buildReveal(null, bid(1, 90))).toBeNull();
  });
});
