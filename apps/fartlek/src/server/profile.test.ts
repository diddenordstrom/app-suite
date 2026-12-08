import { describe, expect, it } from "vitest";
import { createApp } from "./app";
import { loadConfig } from "./config";
import { createDb } from "./db";
import { raceChunks, raceRoles } from "../shared/blockplan";
import { DEFAULT_SETTINGS, parseSettings } from "../shared/types";

const ORIGIN = "http://localhost:5173";
const config = loadConfig({ AUTH_MODE: "dev" } as NodeJS.ProcessEnv);
const send = (body: unknown, method = "POST") => ({ method, body: JSON.stringify(body), headers: { "content-type": "application/json", origin: ORIGIN } });

describe("runner profile", () => {
  it("is stored with the settings and checked", () => {
    expect(parseSettings({ ...DEFAULT_SETTINGS, level: "beginner", approach: "careful" })).toMatchObject({ level: "beginner", approach: "careful" });
    expect(parseSettings({ ...DEFAULT_SETTINGS, level: "pro" })).toBeNull();
    expect(parseSettings({ ...DEFAULT_SETTINGS, approach: "wild" })).toBeNull();
  });

  it("careful builds race blocks in 2:1, others in 3:1", () => {
    expect(raceChunks(10).map((c) => c.weeks)).toEqual([2, 4, 4]);
    expect(raceChunks(10, true).map((c) => c.weeks)).toEqual([3, 3, 4]);
    expect(raceChunks(10, true)[1].roles).toEqual(["build", "build", "lighter"]);
    expect(raceRoles(7, "B", false, true)).toEqual(["build", "build", "lighter", "build", "build", "lighter", "race"]);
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
    expect(await target("beginner")).toBe(10);
    expect(await target("experienced")).toBe(40);
  });
});
