import { describe, expect, it } from "vitest";
import { createApp } from "./app";
import { loadConfig } from "./config";
import { createDb } from "./db";
import * as schema from "./db/schema";

const config = loadConfig({ AUTH_MODE: "dev" } as NodeJS.ProcessEnv);

describe("a run's best efforts on its page", () => {
  it("lists where each stored effort starts, so a best-effort link can shade the stretch", async () => {
    const db = createDb(":memory:");
    const app = createApp(db, config);
    await app.request("/api/settings");
    db.insert(schema.activities).values({ userId: 1, id: "garmin:1", name: "Run", typeKey: "running", startTimeLocal: "2026-11-03 07:00:00", date: "2026-11-03", distanceM: 10000, durationS: 3000, isRun: true }).run();
    db.insert(schema.distanceEfforts).values({ userId: 1, activityId: "garmin:1", date: "2026-11-03", distanceM: 5000, timeS: 1320.5, startS: 640, gapTimeS: 1300, fine: true }).run();
    db.insert(schema.bestEfforts).values({ userId: 1, activityId: "garmin:1", date: "2026-11-03", durationS: 1200, distanceM: 4500, startS: 700, gap: false }).run();
    const d = await (await app.request("/api/activities/garmin:1")).json() as { efforts: { distances: unknown[]; durations: unknown[] } };
    expect(d.efforts.distances).toEqual([{ distanceM: 5000, timeS: 1320.5, startS: 640, gapTimeS: 1300, fine: true }]);
    expect(d.efforts.durations).toEqual([{ durationS: 1200, distanceM: 4500, startS: 700 }]);
  });
});
