import { describe, expect, it } from "vitest";
import { sessionWhy } from "./sessionwhy";
import type { Workout } from "./types";

const w = (id: number, date: string, type: Workout["type"], km: number, status: Workout["status"] = "planned") =>
  ({ id, date, type, distanceKm: km, durationMin: null, status, steps: null }) as unknown as Workout;

describe("sessionWhy", () => {
  const week = [w(1, "2027-04-27", "easy", 6), w(2, "2027-04-28", "easy", 5.9), w(3, "2027-04-30", "intervals", 9.4), w(4, "2027-05-01", "easy", 4), w(5, "2027-05-02", "long", 21)];
  it("calls an intervals session VO2 and the short easy run before the long run a shakeout", () => {
    expect(week.map((x) => sessionWhy(x, week))).toEqual([null, null, "vo2", "shakeout", null]);
  });
  it("says nothing of an easy run before the long run that isn't the week's shortest, or the only one", () => {
    const even = [w(1, "2027-04-27", "easy", 4), w(4, "2027-05-01", "easy", 4), w(5, "2027-05-02", "long", 21)];
    expect(sessionWhy(even[1], even)).toBeNull();
    const lone = [w(4, "2027-05-01", "easy", 4), w(5, "2027-05-02", "long", 21)];
    expect(sessionWhy(lone[0], lone)).toBeNull();
  });
  it("says nothing of a session that was skipped", () => {
    expect(sessionWhy(w(3, "2027-04-30", "intervals", 9.4, "skipped"), week)).toBeNull();
  });
});
