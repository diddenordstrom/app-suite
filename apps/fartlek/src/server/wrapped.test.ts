import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { Hono } from "hono";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createDemo } from "@homelab/server-kit";
import { createApp } from "./app";
import { loadConfig } from "./config";
import { createDb } from "./db";
import { openDemo } from "./demo";
import { parseYear } from "./wrapped";
import { ASSUMED_KG, type WrappedResponse } from "../shared/wrapped";

const dirs: string[] = [];
// Wrapped is the year so far, which is empty in the first days of January.
beforeEach(() => { vi.useFakeTimers({ toFake: ["Date"] }); vi.setSystemTime(new Date("2026-12-15T10:00:00Z")); });
afterEach(() => { vi.useRealTimers(); for (const d of dirs.splice(0)) fs.rmSync(d, { recursive: true, force: true }); });

async function demoApp() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "fartlek-wrapped-"));
  dirs.push(dir);
  const config = loadConfig({ AUTH_MODE: "oidc", OIDC_ISSUER: "https://i", OIDC_CLIENT_ID: "c" } as NodeJS.ProcessEnv);
  const app = new Hono();
  createDemo({ dir, secret: config.sessionSecret, secure: false, open: (file, fresh) => openDemo(file, fresh, config) }).mount(app);
  app.route("/", createApp(createDb(":memory:"), config));
  const r = await app.request("/demo", { headers: { "cf-connecting-ip": "9.9.9.9" } });
  return { app, config, cookie: r.headers.get("set-cookie")!.split(";")[0] };
}

describe("wrapped", () => {
  it("sums the demo runner's year", async () => {
    const { app, cookie } = await demoApp();
    const res = await app.request("/api/wrapped", { headers: { cookie } });
    expect(res.status).toBe(200);
    const w = (await res.json()) as WrappedResponse;
    expect(w.empty).toBe(false);
    expect(w.totals.runs).toBeGreaterThan(0);
    expect(w.totals.km).toBeGreaterThan(0);
    expect(w.clock.hours.reduce((s, x) => s + x, 0)).toBe(w.totals.runs);
    expect(w.zones.secs).toHaveLength(5);
    expect(w.weeks.every((x) => x.weekStart >= `${w.year - 1}-12-25` && x.weekStart <= w.to)).toBe(true);
    expect(["marathons", "from", "almost", "sweden"]).toContain(w.distance.kind);
  });

  it("estimates the kcal from 80 kg without a weigh-in, and says so", async () => {
    const { app, config, cookie } = await demoApp();
    const get = async () => (await (await app.request("/api/wrapped", { headers: { cookie } })).json()) as WrappedResponse;
    const withWeight = await get();
    expect(withWeight.fun.kcalAssumedKg).toBeNull();
    const weights = (await (await app.request("/api/weights", { headers: { cookie } })).json()) as { date: string }[];
    for (const x of weights) await app.request(`/api/weights/${x.date}`, { method: "DELETE", headers: { cookie, origin: config.publicUrl } });
    const w = await get();
    expect(w.fun.kcalAssumedKg).toBe(ASSUMED_KG);
    // About 1 kcal per kg and km (shared/kcal.ts), run by run.
    expect(Math.abs((w.fun.kcal ?? 0) - ASSUMED_KG * w.totals.km)).toBeLessThan(w.totals.runs);
  });

  it("is refused without a sign-in", async () => {
    const { app } = await demoApp();
    expect((await app.request("/api/wrapped")).status).toBe(401);
  });

  it("takes a past year and falls back to this one", () => {
    expect(parseYear("2025", "2026-12-11")).toBe(2025);
    expect(parseYear(undefined, "2026-12-11")).toBe(2026);
    expect(parseYear("2027", "2026-12-11")).toBe(2026);
    expect(parseYear("x", "2026-12-11")).toBe(2026);
  });
});
