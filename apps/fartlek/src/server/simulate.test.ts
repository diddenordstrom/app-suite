import { Hono } from "hono";
import { setSignedCookie } from "hono/cookie";
import { describe, expect, it } from "vitest";
import { simulate } from "./simulate";
import { createApp } from "./app";
import { createDb } from "./db";
import { loadConfig } from "./config";

// The plan simulator (docs/decisions/fartlek-simulator.md): the real app, block after block, every session run as planned.
describe("simulate", () => {
  it("plans every week up to the race, ending with the race week, and leaves real data alone", async () => {
    const r = await simulate({
      history: [34, 35, 36, 35, 34, 36, 35, 35], runDays: [2, 4, 6, 0], gymDays: [1], threshold: { pace: 260, hr: 172 },
      race: { inWeeks: 8, distanceKm: 21.0975, goalSeconds: 6000 }, start: "2027-01-04",
    });
    expect(r.weeks).toHaveLength(8);
    expect(r.weeks.map((w) => w.weekStart)).toEqual(Array.from({ length: 8 }, (_, i) => new Date(Date.UTC(2027, 0, 4 + i * 7)).toISOString().slice(0, 10)));
    expect(r.weeks.at(-1)!.role).toBe("race");
    expect(r.race).toEqual({ date: "2027-02-28", distanceKm: 21.0975 });
    // Gym on every Monday, never a run there.
    for (const w of r.weeks) expect(w.sessions).toContain("G60");
    expect(r.raceForm).not.toBeNull();
  }, 30_000);

  it("plans a number of weeks without a race", async () => {
    const r = await simulate({ history: [30, 30, 30, 30, 30, 30], weeks: 6, start: "2027-01-04" });
    expect(r.weeks).toHaveLength(6);
    expect(r.race).toBeNull();
  }, 30_000);

  it("plans around known absence (docs/decisions/fartlek-life-calendar.md)", async () => {
    const base = { history: [40, 40, 42, 40, 42, 44, 42, 40], runDays: [2, 4, 6, 0], weeks: 8, start: "2027-01-04" };
    const r = await simulate({ ...base, away: [{ from: "2027-01-18", to: "2027-01-24", kind: "off" }, { from: "2027-02-08", to: "2027-02-14", kind: "easy" }] });
    const w = (ws: string) => r.weeks.find((x) => x.weekStart === ws)!;
    expect(w("2027-01-18")).toMatchObject({ km: 0, role: "lighter", away: "off7", sessions: "" });
    expect(w("2027-02-08").role).toBe("lighter");
    expect(w("2027-02-08").longKm).toBeNull();
    expect(w("2027-02-08").sessions).not.toMatch(/[LT]/);
    expect(w("2027-01-04").away).toBeNull();
  }, 30_000);

  it("manages absence periods at /api/away", async () => {
    const app = createApp(createDb(":memory:"), loadConfig({ AUTH_MODE: "dev" } as NodeJS.ProcessEnv));
    const req = (p: string, method = "GET", b?: unknown) => app.request(`/api${p}`, { method, ...(b ? { body: JSON.stringify(b) } : {}), headers: { "content-type": "application/json", origin: "http://localhost:5173" } });
    expect((await req("/away", "POST", { from: "2027-01-10", to: "2027-01-05", kind: "off" })).status).toBe(400);
    expect((await req("/away", "POST", { from: "2027-01-01", to: "2027-06-01", kind: "off" })).status).toBe(400);
    const made = await req("/away", "POST", { from: "2027-01-05", to: "2027-01-10", kind: "easy", runs: 3, label: "semester" });
    expect(made.status).toBe(201);
    const { id } = await made.json() as { id: number };
    expect(await (await req("/away")).json()).toEqual([{ id, from: "2027-01-05", to: "2027-01-10", kind: "easy", runs: 3, label: "semester", reason: null }]);
    expect((await req(`/away/${id}`, "DELETE")).status).toBe(200);
    expect(await (await req("/away")).json()).toEqual([]);
  });

  it("is served at POST /api/sim, with the input checked", async () => {
    const app = createApp(createDb(":memory:"), loadConfig({ AUTH_MODE: "dev" } as NodeJS.ProcessEnv));
    const post = (b: unknown, q = "") => app.request(`/api/sim${q}`, { method: "POST", body: JSON.stringify(b), headers: { "content-type": "application/json", origin: "http://localhost:5173" } });
    expect((await post({ history: [] })).status).toBe(400);
    expect((await post({ history: [30], start: "2027-01-05" })).status).toBe(400);
    const res = await post({ history: [30, 30, 30, 30], weeks: 4, start: "2027-01-04" }, "?format=text");
    expect(res.status).toBe(200);
    expect(await res.text()).toMatch(/^start 2027-01-04/);
  }, 30_000);

  it("refuses POST /api/sim to a signed-in user who is not an admin, and always in the demo", async () => {
    const input = { history: [30, 30, 30, 30], weeks: 4, start: "2027-01-04" };
    const post = (app: ReturnType<typeof createApp>, cookie = "") =>
      app.request("/api/sim", { method: "POST", body: JSON.stringify(input), headers: { "content-type": "application/json", origin: "http://localhost:5173", cookie } });
    const demo = createApp(createDb(":memory:"), { ...loadConfig({ AUTH_MODE: "dev" } as NodeJS.ProcessEnv), authMode: "demo" });
    expect((await post(demo)).status).toBe(403);

    // A real sign-in (oidc) whose identity provider sent no admin group.
    const config = loadConfig({ AUTH_MODE: "oidc", OIDC_ISSUER: "https://i", OIDC_CLIENT_ID: "c" } as NodeJS.ProcessEnv);
    const db = createDb(":memory:");
    const app = createApp(db, config);
    db.$client.exec(`insert into users (id, sub, created_at) values (1, 'runner', 0); insert into sessions (id, user_id, expires_at) values ('s', 1, ${Date.now() + 1e6});`);
    const signed = async (name: string, value: string) => {
      const a = new Hono();
      a.get("/", async (c) => { await setSignedCookie(c, name, value, config.sessionSecret); return c.text("ok"); });
      return (await a.request("/")).headers.get("set-cookie")!.split(";")[0];
    };
    const cookie = `${await signed("sid", "s")}; ${await signed("grp", JSON.stringify({ sub: "runner", groups: [] }))}`;
    expect((await app.request("/api/settings", { headers: { cookie } })).status).toBe(200);
    expect((await post(app, cookie)).status).toBe(403);
  });
});
