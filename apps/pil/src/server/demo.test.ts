import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { Hono } from "hono";
import { afterEach, describe, expect, it } from "vitest";
import { createDemo } from "@homelab/server-kit";
import type { Gang } from "../shared/api";
import { ghostOf, replayCricket, replayX01 } from "../shared/ghost";
import { playTraining, trainingConfig } from "../shared/training";
import { playedBy, type StatMatch } from "../shared/stats";
import { tips } from "../shared/tips";
import { createApp } from "./app";
import { loadConfig } from "./config";
import { createDb } from "./db";
import { gangs, matches, players, trainings } from "./db/schema";
import { DEMO_CODE, openDemo, seedPilDemo } from "./demo";

const NOW = Date.UTC(2026, 11, 8, 12, 0, 0);
const DAY = 86_400_000;
const dirs: string[] = [];
afterEach(() => { for (const d of dirs.splice(0)) fs.rmSync(d, { recursive: true, force: true }); });

async function seeded(now = NOW) {
  const db = createDb(":memory:");
  await seedPilDemo(db, now);
  return db;
}

describe("pil demo seed", () => {
  it("makes Torsdagsgänget with four players, finished matches and training sessions", async () => {
    const db = await seeded();
    const gang = db.select().from(gangs).get()!;
    expect(gang).toMatchObject({ code: DEMO_CODE, name: "Torsdagsgänget" });
    expect(db.select().from(players).all().map((p) => p.name)).toEqual(["Alex", "Sam", "Kim", "Robin"]);

    const ms = db.select().from(matches).all();
    expect(ms).toHaveLength(25);
    expect(ms.filter((m) => m.game === "cricket")).toHaveLength(7); // six, and one against the ghost
    expect(ms.filter((m) => m.game === "301").length).toBeGreaterThanOrEqual(2);
    expect(ms.filter((m) => m.game === "501").length).toBeGreaterThanOrEqual(10);
    expect(ms.filter((m) => ghostOf(JSON.parse(m.players)))).toHaveLength(2);
    expect(ms.some((m) => (JSON.parse(m.players) as object[]).some((p) => "guest" in p))).toBe(true);
    for (const m of ms) {
      expect(m.finishedAt, m.id).not.toBeNull();
      expect(m.finishedAt!).toBeLessThanOrEqual(NOW);
      expect(m.startedAt).toBeGreaterThanOrEqual(NOW - 61 * DAY);
      const input = { id: m.id, legsToWin: m.legsToWin as 1 | 2 | 3 | 5, players: JSON.parse(m.players), events: JSON.parse(m.events) };
      const state = m.game === "cricket" ? replayCricket(input) : replayX01({ ...input, game: m.game, out: m.out ?? "double" });
      expect(state.finished, m.id).toBe(true);
      expect(state.matchWinner).toBe(m.winnerIndex);
    }

    const ts = db.select().from(trainings).all();
    expect(ts).toHaveLength(8);
    expect(new Set(ts.map((t) => t.mode))).toEqual(new Set(["clock", "bobs27", "checkout"]));
    for (const t of ts) {
      const state = playTraining(trainingConfig(t.mode, JSON.parse(t.options), t.id), JSON.parse(t.events));
      expect(state.finished, t.id).toBe(true);
      expect(t.finishedAt).not.toBeNull();
      expect(t.score).toBe(state.score);
    }
  });

  it("has believable averages and a clear pull to the 1 for one player", async () => {
    const db = await seeded();
    const list = db.select().from(matches).all().map((m): StatMatch => ({
      id: m.id, game: m.game, out: m.out, legsToWin: m.legsToWin as 1 | 2 | 3 | 5, players: JSON.parse(m.players), events: JSON.parse(m.events),
      startedAt: m.startedAt, finishedAt: m.finishedAt, winnerIndex: m.winnerIndex,
    }));
    const averages = db.select().from(players).all().map((p) => {
      const played = playedBy(list, p.id, "x01", {});
      const avg = played.reduce((n, { match, index }) => n + replayX01({ ...match, out: match.out ?? "double" }).average[index], 0) / played.length;
      return { name: p.name, avg, id: p.id };
    });
    for (const a of averages) expect(a.avg, a.name).toBeGreaterThan(35);
    for (const a of averages) expect(a.avg, a.name).toBeLessThan(65);
    expect(Math.max(...averages.map((a) => a.avg)) - Math.min(...averages.map((a) => a.avg))).toBeGreaterThan(8);

    const kim = averages.find((a) => a.name === "Kim")!;
    const spread = tips(list, kim.id, {}).find((t) => t.kind === "spread20");
    expect(spread?.kind === "spread20" && spread.numbers.pull).toBe(1);
  });

  it("is the same every time for the same moment", async () => {
    const dump = async () => {
      const db = await seeded();
      return { gangs: db.select().from(gangs).all(), players: db.select().from(players).all(), matches: db.select().from(matches).all(), trainings: db.select().from(trainings).all() };
    };
    expect(await dump()).toEqual(await dump());
  });

  it("moves with the clock: the same matches, shifted to the new now", async () => {
    const a = (await seeded(NOW)).select().from(matches).all();
    const b = (await seeded(NOW + 7 * DAY)).select().from(matches).all();
    // The evenings are Thursdays, so a week on they are the same evenings plus one more.
    expect(b).toHaveLength(a.length);
    expect(b.every((m) => m.finishedAt! <= NOW + 7 * DAY)).toBe(true);
  });
});

describe("pil demo route", () => {
  function setup() {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "pil-demo-"));
    dirs.push(dir);
    const config = loadConfig({ DATABASE_PATH: path.join(dir, "app.db"), AUTH_MODE: "oidc", OIDC_ISSUER: "https://i", OIDC_CLIENT_ID: "c" } as NodeJS.ProcessEnv);
    const realDb = createDb(":memory:");
    const app = new Hono();
    createDemo({ dir: path.join(dir, "demo"), secret: config.sessionSecret, secure: false, landing: `/g/${DEMO_CODE}`, open: (file, fresh) => openDemo(file, fresh, config) }).mount(app);
    app.route("/", createApp(realDb, config));
    return { app, realDb, dir };
  }

  it("gives a visitor the demo gang of their own and never touches the real database", async () => {
    const { app, realDb } = setup();
    const r = await app.request("/demo", { headers: { "cf-connecting-ip": "9.9.9.9" } });
    expect(r.headers.get("location")).toBe(`/g/${DEMO_CODE}`);
    const cookie = r.headers.get("set-cookie")!.split(";")[0];

    expect(await (await app.request("/api/health", { headers: { cookie } })).json()).toEqual({ ok: true, demo: true });
    const gang = (await (await app.request(`/api/gangs/${DEMO_CODE}`, { headers: { cookie } })).json()) as Gang;
    expect(gang.name).toBe("Torsdagsgänget");
    expect(gang.players.map((p) => p.name)).toEqual(["Alex", "Sam", "Kim", "Robin"]);
    expect(((await (await app.request(`/api/gangs/${DEMO_CODE}/matches`, { headers: { cookie } })).json()) as unknown[]).length).toBe(25);

    // without the cookie the request reaches the real app, which has no such gang
    expect(await (await app.request("/api/health")).json()).toEqual({ ok: true, demo: false });
    expect((await app.request(`/api/gangs/${DEMO_CODE}`)).status).toBe(404);
    expect(realDb.select().from(gangs).all()).toHaveLength(0);
  });

  it("treats the demo user as an admin of their own throwaway database only", async () => {
    const { app } = setup();
    const r = await app.request("/demo", { headers: { "cf-connecting-ip": "9.9.9.7" } });
    const cookie = r.headers.get("set-cookie")!.split(";")[0];
    const api = (method: string, path: string, body?: unknown, c?: string) =>
      app.request(`/api${path}`, { method, headers: { "content-type": "application/json", ...(c ? { cookie: c } : {}) }, body: body === undefined ? undefined : JSON.stringify(body) });
    expect(await (await api("GET", "/me", undefined, cookie)).json()).toEqual({ user: { name: "Demo", email: null }, admin: true, authMode: "demo" });
    const made = await api("POST", "/gangs", { name: "Mitt gäng" }, cookie);
    expect(made.status).toBe(201);
    const list = (await (await api("GET", "/admin/gangs", undefined, cookie)).json()) as { id: string; name: string; players: number }[];
    expect(list.map((g) => g.name).sort()).toEqual(["Mitt gäng", "Torsdagsgänget"]);
    const demoGang = list.find((g) => g.name === "Torsdagsgänget")!;
    expect(demoGang.players).toBe(4);
    expect((await api("DELETE", `/admin/gangs/${demoGang.id}`, undefined, cookie)).status).toBe(204);
    // outside the demo, the same calls are for the real app's admins only (the real app signs in with oidc here)
    expect((await api("GET", "/admin/gangs")).status).toBe(401);
  });

  it("refuses to change the demo gang's code, and ending the demo deletes the file", async () => {
    const { app, dir } = setup();
    const r = await app.request("/demo", { headers: { "cf-connecting-ip": "9.9.9.8" } });
    const cookie = r.headers.get("set-cookie")!.split(";")[0];
    expect((await app.request(`/api/gangs/${DEMO_CODE}/code`, { method: "POST", headers: { cookie } })).status).toBe(403);
    expect(fs.readdirSync(path.join(dir, "demo")).filter((f) => f.endsWith(".db"))).toHaveLength(1);
    expect((await app.request("/api/auth/logout", { method: "POST", headers: { cookie } })).status).toBe(200);
    expect(fs.readdirSync(path.join(dir, "demo")).filter((f) => f.endsWith(".db"))).toHaveLength(0);
  });
});
