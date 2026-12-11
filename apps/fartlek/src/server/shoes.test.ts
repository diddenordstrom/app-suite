import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { Hono } from "hono";
import { eq } from "drizzle-orm";
import { afterEach, describe, expect, it } from "vitest";
import { createDemo } from "@homelab/server-kit";
import { createApp } from "./app";
import { loadConfig } from "./config";
import { createDb } from "./db";
import * as schema from "./db/schema";
import { openDemo } from "./demo";
import { createGarminProvider, mapGarminShoe, TOKEN_PATH } from "./providers/garmin";
import { createIntervalsProvider, mapIcuShoe } from "./providers/intervalsicu";
import type { Provider, ProviderShoe } from "./providers/types";
import { syncShoes } from "./sync";
import { wrappedFor } from "./wrapped";
import type { WrappedResponse } from "../shared/wrapped";

const dirs: string[] = [];
afterEach(() => { for (const d of dirs.splice(0)) fs.rmSync(d, { recursive: true, force: true }); });

describe("Garmin gear", () => {
  it("keeps running shoes only, with the runner's limit and whether the pair is retired", () => {
    expect(mapGarminShoe({ uuid: "u1", gearTypeName: "Shoes", gearStatusName: "active", displayName: "Daily pair", gearMakeName: "Make", gearModelName: "Model 1", maximumMeters: 650000, dateBegin: "2026-02-01T00:00:00.0" }))
      .toEqual({ id: "garmin:u1", name: "Daily pair", model: "Make Model 1", distanceM: 0, limitM: 650000, firstUsed: "2026-02-01", retired: false });
    expect(mapGarminShoe({ uuid: "u2", gearTypeName: "Bike", gearStatusName: "active", displayName: "Bike" })).toBeNull();
    expect(mapGarminShoe({ uuid: "u3", gearTypeName: "Shoes", gearStatusName: "retired", displayName: "Old", maximumMeters: 0 }))
      .toMatchObject({ retired: true, limitM: null, model: null });
  });

  it("fetches the gear list for the runner's profile and the distance of each active pair", async () => {
    const calls: string[] = [];
    const fetchFn = (async (url: string | URL) => {
      const u = new URL(String(url));
      calls.push(u.pathname + u.search);
      if (u.pathname === TOKEN_PATH) return new Response(`x.${Buffer.from(JSON.stringify({ exp: 4e9 })).toString("base64url")}.y`);
      if (u.pathname === "/userprofile-service/socialProfile") return Response.json({ profileId: 42 });
      if (u.pathname === "/gear-service/gear/filterGear") return Response.json([
        { uuid: "a", gearTypeName: "Shoes", gearStatusName: "active", displayName: "A", maximumMeters: 600000 },
        { uuid: "b", gearTypeName: "Shoes", gearStatusName: "retired", displayName: "B" },
        { uuid: "c", gearTypeName: "Bike", gearStatusName: "active", displayName: "C" },
      ]);
      if (u.pathname === "/gear-service/gear/stats/a") return Response.json({ totalDistance: 123456 });
      return new Response("", { status: 404 });
    }) as typeof fetch;
    let tok: { token: string; exp: number } | null = null;
    const p = createGarminProvider({ baseUrl: "https://g.test", apiKey: "k", fetchFn, tokens: { get: () => tok, set: (token, exp) => { tok = { token, exp }; } } });
    const shoes = await p.shoes!();
    expect(shoes.map((s) => [s.id, s.distanceM, s.retired])).toEqual([["garmin:a", 123456, false], ["garmin:b", 0, true]]);
    expect(calls).toContain("/gear-service/gear/filterGear?userProfilePk=42");
    expect(calls.some((c) => c.includes("/stats/b"))).toBe(false);
  });
});

describe("intervals.icu gear", () => {
  it("keeps shoes, takes the shortest distance reminder as the limit and a retired date as retired", () => {
    expect(mapIcuShoe({ id: "g1", type: "Shoes", name: "Pair", distance: 250000, purchased: "2026-03-01T00:00:00", reminders: [{ distance: 800 }, { distance: 600000 }] }))
      .toEqual({ id: "icu:g1", name: "Pair", model: null, distanceM: 250000, limitM: 600000, firstUsed: "2026-03-01", retired: false });
    expect(mapIcuShoe({ id: "g2", type: "Shoes", name: "Km limit", distance: 1000, reminders: [{ distance: 700 }] })?.limitM).toBe(700000);
    expect(mapIcuShoe({ id: "g3", type: "Shoes", name: "Done", retired: "2026-06-01" })?.retired).toBe(true);
    expect(mapIcuShoe({ id: "g4", type: "Bike", name: "Bike" })).toBeNull();
  });

  it("reads the athlete's gear list", async () => {
    const fetchFn = (async (url: string | URL) => {
      const u = new URL(String(url));
      return u.pathname === "/api/v1/athlete/i9/gear" ? Response.json([{ id: "g1", type: "Shoes", name: "Pair", distance: 1000 }, { id: "g2", type: "Bike", name: "B" }]) : new Response("", { status: 404 });
    }) as typeof fetch;
    const p = createIntervalsProvider({ baseUrl: "https://i.test", apiKey: "k", athleteId: "i9", today: "2026-12-11", dateOf: () => null, fetchFn });
    expect((await p.shoes!()).map((s) => s.id)).toEqual(["icu:g1"]);
  });
});

function userDb() {
  const db = createDb(":memory:");
  const user = db.insert(schema.users).values({ sub: "runner", email: null, name: "Runner", createdAt: Date.now() }).returning().get();
  return { db, userId: user.id };
}
const pair = (id: string, km: number): ProviderShoe => ({ id, name: id, model: null, distanceM: km * 1000, limitM: null, firstUsed: null, retired: false });
const fake = (name: string, shoes: () => Promise<ProviderShoe[]>) => ({ name, shoes }) as unknown as Provider;

describe("syncShoes", () => {
  it("replaces the stored pairs, and keeps them when the source fails", async () => {
    const { db, userId } = userDb();
    expect(await syncShoes(db, userId, fake("garmin", async () => [pair("garmin:a", 100), pair("garmin:b", 200)]))).toBe(2);
    expect(await syncShoes(db, userId, fake("garmin", async () => [pair("garmin:b", 210)]))).toBe(1);
    const rows = () => db.select().from(schema.shoes).where(eq(schema.shoes.userId, userId)).all();
    expect(rows().map((r) => [r.id, r.distanceM, r.source])).toEqual([["garmin:b", 210000, "garmin"]]);
    expect(await syncShoes(db, userId, fake("garmin", async () => { throw new Error("HTTP 403"); }))).toBeNull();
    expect(rows()).toHaveLength(1);
  });

  it("does nothing for a source without gear", async () => {
    const { db, userId } = userDb();
    expect(await syncShoes(db, userId, { name: "garmin" } as unknown as Provider)).toBeNull();
  });
});

describe("wrapped shoes", () => {
  it("are null without synced gear", () => {
    const { db, userId } = userDb();
    expect(wrappedFor(db, userId).shoes).toBeNull();
  });

  it("show the demo runner's active pairs, the worn one first in line, and only for the running year", async () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "fartlek-shoes-"));
    dirs.push(dir);
    const config = loadConfig({ AUTH_MODE: "oidc", OIDC_ISSUER: "https://i", OIDC_CLIENT_ID: "c" } as NodeJS.ProcessEnv);
    const app = new Hono();
    createDemo({ dir, secret: config.sessionSecret, secure: false, open: (file, fresh) => openDemo(file, fresh, config) }).mount(app);
    app.route("/", createApp(createDb(":memory:"), config));
    const cookie = (await app.request("/demo", { headers: { "cf-connecting-ip": "9.9.9.9" } })).headers.get("set-cookie")!.split(";")[0];

    const w = (await (await app.request("/api/wrapped", { headers: { cookie } })).json()) as WrappedResponse;
    expect(w.shoes).not.toBeNull();
    expect(w.shoes!.pairs.map((p) => p.name)).toEqual(["Daily trainers", "Tempo shoes"]);
    expect(w.shoes!.pairs[w.shoes!.worn].name).toBe("Daily trainers");
    expect(w.shoes!.tired).toBe(true);
    expect(w.shoes!.pairs[1]).toMatchObject({ limitKm: 700, ownLimit: false });

    const past = (await (await app.request(`/api/wrapped?year=${w.year - 1}`, { headers: { cookie } })).json()) as WrappedResponse;
    expect(past.shoes).toBeNull();
  });
});
