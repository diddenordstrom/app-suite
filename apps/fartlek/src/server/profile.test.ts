import { describe, expect, it } from "vitest";
import { createApp } from "./app";
import { loadConfig } from "./config";
import { createDb } from "./db";
import { beforeTemplate, raceChunks, raceRoles } from "../shared/blockplan";
import { DEFAULT_SETTINGS, parseSettings } from "../shared/types";
import { addDays } from "../shared/dates";

const ORIGIN = "http://localhost:5173";
const config = loadConfig({ AUTH_MODE: "dev" } as NodeJS.ProcessEnv);
const send = (body: unknown, method = "POST") => ({ method, body: JSON.stringify(body), headers: { "content-type": "application/json", origin: ORIGIN } });

describe("runner profile", () => {
  it("is stored with the settings and checked", () => {
    expect(parseSettings({ ...DEFAULT_SETTINGS, level: "beginner", approach: "careful" })).toMatchObject({ level: "beginner", approach: "careful" });
    expect(parseSettings({ ...DEFAULT_SETTINGS, level: "pro" })).toBeNull();
    expect(parseSettings({ ...DEFAULT_SETTINGS, approach: "wild" })).toBeNull();
  });

  it("careful builds in 2:1 before the template, never 4:1, and takes the same template as everyone", () => {
    expect(raceChunks(10).map((c) => c.weeks)).toEqual([4, 4, 2]);
    expect(raceChunks(10, true).map((c) => c.weeks)).toEqual([4, 4, 2]);
    expect(raceChunks(22, true).map((c) => c.weeks)).toEqual([3, 3, 3, 3, 4, 4, 2]);
    expect(raceChunks(22, true)[0].roles).toEqual(["build", "build", "lighter"]);
    // 4:1 never brings a careful runner in phase, even when asked for (`long`); only weeks no block can use (1, 2 or 5)
    // build on into the block after them.
    for (let n = 1; n <= 30; n++) expect(beforeTemplate(n, true, true).every((c) => c.weeks <= 4 || !c.roles.includes("lighter"))).toBe(true);
    expect(raceChunks(15, true).map((c) => c.weeks)).toEqual([5, 4, 4, 2]);
    // A B race is the lighter week of the block fitted to it (docs/decisions/fartlek-phased-road.md, step 7): 2:1, then 3:1 ending in the race.
    expect(raceRoles(7, "B", false, true)).toEqual(["build", "build", "lighter", "build", "build", "build", "race"]);
  });

  it("without history, the block starts from the profile's weekly km", async () => {
    const target = async (level: string | null) => {
      const app = createApp(createDb(":memory:"), config);
      const s = await (await app.request("/api/settings")).json() as Record<string, unknown>;
      await app.request("/api/settings", send({ ...s, level }, "PUT"));
      const r = await (await app.request("/api/plan/block-suggest?weeks=4&rhythm=3:1")).json() as { suggestion: { weeks: { targetKm: number }[] } };
      return r.suggestion.weeks[0].targetKm;
    };
    expect(await target(null)).toBe(15);
    expect(await target("beginner")).toBe(8);
    expect(await target("experienced")).toBe(30);
  });

  it("builds a race plan's odd week on into the block after it (11 weeks out = 5 + 4 + 2, never a one-week block)", async () => {
    type Sug = { startWeek: string; suggestion: { weeks: { items: unknown[] }[] }; replaces: { id: number }[]; racePlan: { chunks: { weeks: number }[] } | null };
    const app = createApp(createDb(":memory:"), config);
    const start = (await (await app.request("/api/plan/block-suggest?weeks=4")).json() as Sug).startWeek;
    await app.request("/api/races", send({ name: "Halvmaran", date: addDays(start, 10 * 7 + 5), distanceKm: 21.0975, priority: "A" }));
    const s = await (await app.request("/api/plan/block-suggest?weeks=4")).json() as Sug;
    expect(s.racePlan?.chunks.map((c) => c.weeks)).toEqual([5, 4, 2]);
    // The first block reaches into the template, so the whole road to the race is planned at once (step 4).
    expect(s.suggestion.weeks).toHaveLength(11);
    const roles = (s as unknown as { suggestion: { weeks: { role: string }[] } }).suggestion.weeks.map((w) => w.role);
    const r = await app.request("/api/plan/block-suggest", send({ startWeek: s.startWeek, weeks: s.suggestion.weeks.map((w) => w.items), roles, blocks: [{ weeks: 5, kind: "base", name: "Bas" }, { weeks: 4, kind: "specific", name: "Formtopp" }, { weeks: 2, kind: "specific", name: "Nedtrappning" }], name: "Bas", replace: s.replaces.map((x) => x.id) }));
    expect(r.status).toBe(200);
  });
});
