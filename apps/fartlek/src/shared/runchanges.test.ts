import { describe, expect, it } from "vitest";
import { longestOf, pbsOf } from "./runchanges";
import type { DatedDistanceEffort } from "./bestefforts";

const e = (activityId: string, date: string, distanceM: number, timeS: number): DatedDistanceEffort => ({ activityId, date, distanceM, timeS, startS: 0, gapTimeS: null, fine: false });

describe("pbsOf", () => {
  const all = [e("a", "2026-11-01", 5000, 1500), e("b", "2026-11-20", 5000, 1460), e("b", "2026-11-20", 10000, 3100), e("c", "2026-12-10", 5000, 1421)];
  it("lists the distances a run beat every earlier time on", () => {
    expect(pbsOf("c", "2026-12-10", all)).toEqual([{ distanceM: 5000, timeS: 1421, prevS: 1460 }]);
  });
  it("ignores a first-ever time and a run that did not improve", () => {
    expect(pbsOf("b", "2026-11-20", all).map((p) => p.distanceM)).toEqual([5000]); // 10 km has nothing to beat
    expect(pbsOf("a", "2026-11-01", all)).toEqual([]);
  });
  it("ignores runs of other days that come later", () => {
    expect(pbsOf("b", "2026-11-20", [...all, e("d", "2026-12-20", 5000, 1000)])).toEqual([{ distanceM: 5000, timeS: 1460, prevS: 1500 }]);
  });
});

describe("longestOf", () => {
  const runs = ["2026-10-01", "2026-10-08", "2026-10-15", "2026-10-22", "2026-10-29"].map((date) => ({ date, distanceM: 12000 }));
  it("counts the weeks back to a run at least as long", () => {
    expect(longestOf({ date: "2026-12-06", distanceM: 14000 }, [...runs, { date: "2026-10-30", distanceM: 15000 }])).toEqual({ weeks: 5 });
  });
  it("is the longest on record when nothing before is as long", () => {
    expect(longestOf({ date: "2026-12-06", distanceM: 32000 }, runs)).toEqual({ weeks: null });
  });
  it("says nothing for a short run, a recent equal run or little history", () => {
    expect(longestOf({ date: "2026-12-06", distanceM: 8000 }, runs)).toBeNull();
    expect(longestOf({ date: "2026-11-05", distanceM: 12000 }, runs)).toBeNull();
    expect(longestOf({ date: "2026-12-06", distanceM: 32000 }, runs.slice(0, 2))).toBeNull();
  });
});
