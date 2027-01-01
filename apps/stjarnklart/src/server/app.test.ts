import { beforeEach, describe, expect, it } from "vitest";
import type { PushLang, PushMessage } from "@homelab/server-kit";
import type { CloudsResponse, StateResponse } from "../shared/api";
import { ITEMS } from "../shared/items";
import { at } from "../shared/night";
import { createApp } from "./app";
import { createClouds } from "./clouds";
import { loadConfig } from "./config";
import { createDb } from "./db";
import { users } from "./db/schema";
import { createNotice } from "./notice";
import { createStore, type Store } from "./store";

let clock: number, store: Store, app: ReturnType<typeof createApp>, asked: string[], sky: (t: number) => number | null, down: boolean;
let db: ReturnType<typeof createDb>;
const now = () => clock;
const START = at("2027-01-05", "00:00");
/** Open-Meteo, as far as we ask it: a week of hours. */
const meteo = (async (url: string) => {
  asked.push(url);
  if (down) return Response.json({ error: true, reason: "no" }, { status: 503 });
  const time = Array.from({ length: 9 * 24 }, (_, i) => START / 1000 - 86400 + i * 3600);
  return Response.json({ hourly: { time, cloud_cover: time.map((t) => sky(t * 1000)) } });
}) as unknown as typeof fetch;

beforeEach(() => {
  clock = at("2027-01-05", "15:30"); asked = []; sky = () => 5; down = false;
  db = createDb(":memory:"); store = createStore(db);
  app = createApp(db, loadConfig({}), { store, clouds: createClouds("http://meteo", { fetch: meteo, now }), now });
});
const call = (method: string, path: string, body?: unknown) => app.request(`/api${path}`, { method, headers: { "content-type": "application/json" }, body: body === undefined ? undefined : JSON.stringify(body) });
const state = async () => (await (await call("GET", "/state")).json()) as StateResponse;

describe("finds", () => {
  it("are kept, changed and taken away, and can be sent twice", async () => {
    for (let i = 0; i < 2; i++) expect((await call("PUT", "/finds/Jupiter", { date: "2027-01-05" })).status).toBe(200);
    await call("PUT", "/finds/Jupiter", { date: "2027-01-04", place: " Bryggan ", note: "Kallt" });
    expect((await state()).finds).toEqual([{ id: "Jupiter", date: "2027-01-04", place: "Bryggan", note: "Kallt" }]);
    await call("DELETE", "/finds/Jupiter");
    expect((await state()).finds).toEqual([]);
  });
  it("must be something in the sky, on a day that has been", async () => {
    expect((await call("PUT", "/finds/Nibiru", { date: "2027-01-05" })).status).toBe(404);
    for (const date of ["2027-02-05", "2027-02-31", "i går", undefined]) expect((await call("PUT", "/finds/Mars", { date })).status).toBe(400);
    expect((await call("PUT", "/finds/Mars", { date: "2027-01-05", note: "x".repeat(201) })).status).toBe(400);
  });
  it("are one's own", async () => {
    await call("PUT", "/finds/Jupiter", { date: "2027-01-05" });
    const other = db.insert(users).values({ sub: "other", createdAt: 1 }).returning().get();
    expect(store.finds(other.id)).toEqual([]);
  });
});

describe("settings", () => {
  it("take only what there is", async () => {
    expect((await state()).prefs).toEqual({ place: "stockholm", latest: "23:00" });
    expect(await (await call("PATCH", "/prefs", { place: "kiruna" })).json()).toEqual({ place: "kiruna", latest: "23:00" });
    for (const p of [{ place: "59.3,18.1" }, { latest: "03:00" }]) expect((await call("PATCH", "/prefs", p)).status).toBe(400);
  });
});

describe("clouds", () => {
  const get = async () => (await (await call("GET", "/clouds?place=stockholm")).json()) as CloudsResponse;
  it("are asked for once by everybody in a town, and again after half an hour", async () => {
    await Promise.all([get(), get()]);
    expect((await get()).cover[30]).toBe(5);
    expect(asked).toHaveLength(1);
    clock += 31 * 60_000; await get();
    expect(asked).toHaveLength(2);
  });
  it("are the old ones while the service is down, and none when those are too old", async () => {
    await get(); down = true; clock += 2 * 3600_000;
    expect((await get()).cover.length).toBeGreaterThan(0);
    await get();
    expect(asked).toHaveLength(2);
    clock += 5 * 3600_000;
    expect((await get()).cover).toEqual([]);
  });
});

describe("the notification", () => {
  let sent: { user: number; message: PushMessage }[], me: number, lang: PushLang;
  const run = async (time: string, date = "2027-01-05") => {
    clock = at(date, time);
    await createNotice(store, createClouds("http://meteo", { fetch: meteo, now }), { subscribedUsers: () => [me], sendTo: async (user, m) => { sent.push({ user, message: typeof m === "function" ? m(lang) : m }); return { sent: 1, removed: 0, failed: 0 }; } }, now).tick();
  };
  beforeEach(() => { sent = []; lang = "sv"; me = db.insert(users).values({ sub: "me", createdAt: 1 }).returning().get().id; });
  const gap = (from: string, hours: number) => { const a = at("2027-01-05", from); sky = (t) => (t >= a && t < a + hours * 3600_000 ? 0 : 95); };

  it("comes once, shortly before it is dark on a clear evening", async () => {
    await run("15:10"); expect(sent).toHaveLength(0);
    for (const t of ["15:45", "16:00", "16:30", "18:00", "21:00"]) await run(t);
    expect(sent).toHaveLength(1);
    expect(sent[0]!.message.title).toBe("Stjärnklart i kväll");
    expect(sent[0]!.message.body).toMatch(/^Klart från 1\d:\d\d till 0\d:\d\d\. .+ är bäst kl \d\d:\d\d och inte tänd än\.$/);
    await run("18:00", "2027-01-06");
    expect(sent).toHaveLength(2);
  });
  it("waits for the gap in the clouds, and says so in the device's language", async () => {
    gap("20:00", 4); lang = "en";
    await run("17:00"); await run("18:45"); expect(sent).toHaveLength(0);
    await run("19:15");
    expect(sent[0]!.message.title).toBe("The clouds are about to part");
  });
  it("never comes when it is overcast, unknown, too short or too late", async () => {
    sky = () => 90; await run("18:00");
    sky = () => null; await run("18:00");
    down = true; await run("18:00"); down = false;
    gap("21:00", 1); await run("20:30");
    gap("23:00", 6); await run("22:30"); await run("23:30");
    sky = () => 5; store.setPrefs(me, { latest: "20:00" }); await run("19:30");
    expect(sent).toHaveLength(0);
  });
  it("never comes to one who has found it all", async () => {
    for (const x of ITEMS) store.save(me, { id: x.id, date: "2027-01-01", place: "", note: "" }, 1);
    await run("18:00");
    expect(sent).toHaveLength(0);
  });
});
