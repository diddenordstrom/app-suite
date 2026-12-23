import { describe, expect, it } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { planText, resultText, sportLines, SportRows } from "./plansport";
import { fmtDist, fmtHours, fmtMetres, fmtNum, fmtWatts } from "../shared/format";
import type { useFmt } from "./prefs";
import type { Activity, Workout } from "../shared/types";

const fmt = {
  unit: "km", units: "metric", distNum: (km: number) => Math.round(km * 10) / 10, dist: (km: number, d = 1) => fmtDist(km, "metric", d, "sv-SE"), num: (n: number) => fmtNum(n, 0, 1, "sv-SE"),
  hours: (s: number) => fmtHours(s), metres: (m: number) => fmtMetres(m, "sv-SE"), watts: fmtWatts,
} as unknown as ReturnType<typeof useFmt>;
const plain = (s: string) => s.replace(/\u00a0/g, " ");
const row = (x: object) => ({ doneS: 0, soFarS: 0, weekS: 0, doneM: 0, soFarM: 0, weekM: 0, estimated: false, ...x });

describe("each sport in its own unit (tests run in Swedish)", () => {
  it("names what is planned and what was done", () => {
    const w = (x: Partial<Workout>) => plain(planText({ type: "easy", sport: null, zone2: false, distanceKm: null, durationMin: null, ...x } as Workout, fmt));
    expect(w({ type: "cross", sport: "swim", effort: "easy", distanceKm: 1.8, durationMin: 45 })).toBe("Sim lugnt · 1 800 m");
    expect(w({ type: "cross", sport: "bike", effort: "long", durationMin: 180 })).toBe("Cykel långpass · 3 h");
    expect(w({ type: "strength", durationMin: 45 })).toBe("Gym · 45 min");
    expect(w({ distanceKm: 9 })).toBe("Lugnt · 9 km");
    const a = (x: Partial<Activity>) => plain(resultText({ isRun: false, distanceM: 0, durationS: 0, ...x } as Activity, fmt));
    expect(a({ typeKey: "road_biking", distanceM: 41788, durationS: 4680, avgPower: 212 })).toBe("78 min · 212 W");
    expect(a({ typeKey: "lap_swimming", distanceM: 1800, durationS: 2695 })).toBe("1 800 m · 45 min");
    expect(a({ typeKey: "running", isRun: true, distanceM: 6020, durationS: 2100 })).toBe("6 km · 35 min");
  });
  it("gives a row to the three sports only, and marks the one that is behind", () => {
    const rows = [row({ sport: "swim", doneM: 4200, soFarM: 4200, weekM: 5700 }), row({ sport: "run", soFarM: 9000, weekM: 40_000 }), row({ sport: "gym", doneS: 2700, weekS: 2700 })] as Parameters<typeof sportLines>[0];
    const html = renderToStaticMarkup(<SportRows lines={sportLines(rows, fmt)} finished={false} of={(n) => `av ${n}`} />);
    const text = plain(html.replace(/<[^>]+>/g, " ")).replace(/\s+/g, " ");
    expect(text).toMatch(/Sim 4 200 \/ 4 200 m av 5 700 m Löpning 0 \/ 9 km ↓ av 40 km/);
    expect(text).not.toMatch(/Gym/);
  });
});
