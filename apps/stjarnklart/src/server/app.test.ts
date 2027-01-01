import { beforeEach, describe, expect, it } from "vitest";
import type { PushLang, PushMessage } from "@homelab/server-kit";
import { type CalendarResponse, type CloudsResponse, DEFAULT_PREFS, type StateResponse } from "../shared/api";
import { ITEMS } from "../shared/items";
import { at, createNight, suggest } from "../shared/night";
import { isHere, placeOf } from "../shared/places";
import type { Kp } from "../shared/rare";
import type { Tle } from "../shared/station";
import { createApp } from "./app";
import { createAurora } from "./aurora";
import { createClouds } from "./clouds";
import { loadConfig } from "./config";
import { createDb } from "./db";
import { users } from "./db/schema";
import { createNotice, noticeText } from "./notice";
import { createStation } from "./station";
import { createStore, type Store } from "./store";

let clock: number, store: Store, app: ReturnType<typeof createApp>, asked: string[], sky: (t: number) => number | null, down: boolean;
let db: ReturnType<typeof createDb>;
const now = () => clock;
const START = at("2027-01-05", "00:00");
/** Open-Meteo, as far as we ask it: a week of hours. */
const meteo = (async (url: string) => {
  asked.push(url);
  if (down) return Response.json({ error: true, reason: "no" }, { status: 503 });
  const time = Array.from({ length: 11 * 24 }, (_, i) => START / 1000 - 3 * 86400 + i * 3600);
  return Response.json({ hourly: { time, cloud_cover: time.map((t) => sky(t * 1000)) } });
}) as unknown as typeof fetch;

/** As it was measured on the last day of 2026. */
const ORBIT: Tle = ["1 25544U 98067A   26365.50506069  .00007745  00000+0  14311-3 0  9998", "2 25544  51.6328  43.4281 0006375 187.5296 172.5598 15.50080265602342"];
let orbit: Tle | null, kp: Kp, light: number | null;
beforeEach(() => {
  clock = at("2027-01-05", "15:30"); asked = []; orbit = null; kp = []; light = null; sky = () => 5; down = false;
  db = createDb(":memory:"); store = createStore(db);
  app = createApp(db, loadConfig({}), { store, clouds: createClouds("http://meteo", { fetch: meteo, now }), station: async () => orbit, light: async () => null, nearby: async () => [], aurora: async () => kp, now });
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

describe("places to go to", () => {
  const ID = "0b9f2c1e-5a7d-4c3b-9e8f-1a2b3c4d5e6f", here = { name: "Mossen", lat: 58.004123, lon: 13.497321 };
  it("are kept exactly, changed and taken away", async () => {
    for (let i = 0; i < 2; i++) expect((await call("PUT", `/spots/${ID}`, here)).status).toBe(200);
    await call("PUT", `/spots/${ID}`, { ...here, name: " Stora mossen " });
    expect((await state()).spots).toEqual([{ id: ID, ...here, name: "Stora mossen" }]);
    await call("DELETE", `/spots/${ID}`);
    expect((await state()).spots).toEqual([]);
  });
  it("need a name and a position in the neighbourhood, and can't be somebody else's", async () => {
    for (const b of [{ ...here, name: "  " }, { ...here, lat: 48.85, lon: 2.35 }, { ...here, lat: "58" }, {}]) expect((await call("PUT", `/spots/${ID}`, b)).status).toBe(400);
    const other = db.insert(users).values({ sub: "other", createdAt: 1 }).returning().get();
    store.saveSpot(other.id, { id: ID, ...here }, 1);
    expect((await call("PUT", `/spots/${ID}`, { ...here, name: "Min" })).status).toBe(400);
    await call("DELETE", `/spots/${ID}`);
    expect(store.spots(other.id)).toHaveLength(1);
  });
});

describe("settings", () => {
  it("take only what there is", async () => {
    expect((await state()).prefs).toEqual(DEFAULT_PREFS);
    expect(await (await call("PATCH", "/prefs", { place: "kiruna" })).json()).toEqual({ ...DEFAULT_PREFS, place: "kiruna" });
    expect(await (await call("PATCH", "/prefs", { place: "58.00,13.50" })).json()).toMatchObject({ place: "58.00,13.50" });
    // Finer than it is kept, and too far away.
    for (const p of [{ place: "59.3293,18.0686" }, { place: "48.85,2.35" }, { latest: "03:00" }, { events: ["comets"] }, { events: "dark" }]) expect((await call("PATCH", "/prefs", p)).status).toBe(400);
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

describe("the space station", () => {
  it("is asked about twice a day, and the old orbit is used while it can't be had", async () => {
    let n = 0, broken = false;
    const station = createStation("http://celestrak", { now, fetch: (async () => { n++; return new Response(broken ? "no" : `ISS (ZARYA)\r\n${ORBIT[0]}\r\n${ORBIT[1]}\r\n`, { status: broken ? 403 : 200 }); }) as unknown as typeof fetch });
    expect(await Promise.all([station(), station()])).toEqual([ORBIT, ORBIT]);
    clock += 11 * 3600_000; await station(); expect(n).toBe(1);
    broken = true; clock += 2 * 3600_000;
    expect(await station()).toEqual(ORBIT); await station();
    expect(n).toBe(2);
  });
});

describe("northern lights", () => {
  it("reads the forecast as UTC and does without what it can't read", async () => {
    const t = new Date(clock + 3600_000).toISOString().slice(0, 19), aurora = createAurora("http://noaa", { now, fetch: (async () => Response.json([{ time_tag: t, kp: 5.67 }, { time_tag: "soon", kp: 3 }, { kp: null }, { time_tag: t, kp: 40 }])) as unknown as typeof fetch });
    expect(await aurora()).toEqual([[clock + 3600_000, 5.67]]);
  });
});

describe("the notification", () => {
  let sent: { user: number; message: PushMessage }[], me: number, lang: PushLang;
  const run = async (time: string, date = "2027-01-05") => {
    clock = at(date, time);
    await createNotice(store, createClouds("http://meteo", { fetch: meteo, now }), async () => orbit, async (p) => (isHere(p.id) ? 0.5 : light), async () => kp, { subscribedUsers: () => [me], sendTo: async (user, m) => { sent.push({ user, message: typeof m === "function" ? m(lang) : m }); return { sent: 1, removed: 0, failed: 0 }; } }, now).tick();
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
  it("mentions the space station when it comes by in the gap", () => {
    const night = createNight("2027-01-05", placeOf("stockholm")!), spot = { t: at("2027-01-05", "18:12"), alt: 25, az: 180 };
    const say = (lang: PushLang, pass = true) => noticeText(night, night.spells[0]!, suggest(night, new Set())[0]!, lang, pass ? { from: spot, top: spot, to: spot, fades: false, path: [spot] } : undefined).body;
    expect(say("sv")).toMatch(/ Rymdstationen glider förbi kl 18:12\.$/);
    expect(say("en")).toMatch(/ The space station glides past at 18:12\.$/);
    expect(say("sv", false)).not.toContain("Rymdstationen");
  });
  it("comes once more for something rare, also to one who has found it, and says when to go somewhere darker", async () => {
    light = 60; kp = [[at("2027-01-05", "19:00"), 7]];
    store.save(me, { id: "aur", date: "2026-01-01", place: "", note: "" }, 1);
    await run("15:50"); await run("16:30");
    expect(sent).toHaveLength(1);
    expect(sent[0]!.message.title).toBe("Stjärnklart i kväll");
    for (const t of ["18:20", "19:00", "21:00"]) await run(t);
    expect(sent.map((s) => s.message.title)).toEqual(["Stjärnklart i kväll", "Norrsken i natt?"]);
    expect(sent[1]!.message.body).toBe("Sällsynt, och klart från 19:00 till 22:00. Bäst kring 20:30. Åk gärna till en mörkare plats.");
  });
  it("says where to go for what can't be seen from home, and only for that", async () => {
    store.saveSpot(me, { id: "a", name: "Mossen", lat: 58, lon: 13.5 }, 1);
    await run("18:00", "2027-01-05"); expect(sent[0]!.message.body).not.toContain("Mossen");
    light = 14;
    await run("18:00", "2027-01-06"); expect(sent[1]!.message.body).toMatch(/ Åk till Mossen för [^.]+ och [^.]+\.$/);
    kp = [[at("2027-01-07", "19:00"), 7]];
    await run("18:30", "2027-01-07"); expect(sent[2]!.message.body).toMatch(/ Åk gärna till Mossen\.$/);
  });
  it("says the evening before that there is an eclipse of the sun, clouds or not", async () => {
    await run("17:30", "2027-08-01"); expect(sent).toHaveLength(0);
    for (const t of ["18:05", "20:00"]) await run(t, "2027-08-01");
    expect(sent.map((s) => [s.message.title, s.message.url])).toEqual([["Solförmörkelse i morgon", "/?sak=sol"]]);
  });
  it("tells of shooting stars before bedtime, but not of any behind clouds", async () => {
    sky = () => 90; await run("18:00", "2027-01-03"); expect(sent).toHaveLength(0);
    sky = () => 5; await run("18:00", "2027-01-03");
    expect(sent[0]!.message.title).toBe("Kvadrantiderna i natt");
  });
  it("never comes to one who has found it all", async () => {
    for (const x of ITEMS) store.save(me, { id: x.id, date: "2027-01-01", place: "", note: "" }, 1);
    await run("18:00");
    expect(sent).toHaveLength(0);
  });
});

describe("the calendar to subscribe to", () => {
  const link = async (method = "GET", body?: unknown) => (await (await call(method, "/calendar", body)).json()) as CalendarResponse;
  const path = (l: CalendarResponse) => (l.enabled ? new URL(l.url).pathname : "/api/none");
  const file = async (l: CalendarResponse) => { const r = await app.request(path(l)); return { status: r.status, type: r.headers.get("content-type"), text: (await r.text()).replace(/\r\n /g, "") }; };
  it("is off until asked for, and its link stops when it is turned off or made anew", async () => {
    expect(await link()).toEqual({ enabled: false });
    const a = await link("POST", { lang: "sv" });
    expect(await link()).toEqual(a);
    expect((await file(a)).status).toBe(200);
    expect(await link()).toMatchObject({ enabled: true, fetchedAt: clock });
    const b = await link("POST", { lang: "en" });
    expect((await file(a)).status).toBe(404);
    expect((await file(b)).text).toContain("SUMMARY:Eclipse of the sun");
    await link("DELETE");
    expect((await file(b)).status).toBe(404);
    expect((await app.request("/api/calendar/guess/stjarnklart.ics")).status).toBe(404);
  });
  it("has whole days, and the last day of a week counted in", async () => {
    const { text, type } = await file(await link("POST", { lang: "sv" }));
    expect(type).toContain("text/calendar");
    expect(text).toContain("DTSTART;VALUE=DATE:20270802\r\nDTEND;VALUE=DATE:20270803\r\nSUMMARY:Solförmörkelse");
    expect(text).toContain("DTSTART;VALUE=DATE:20270203\r\nDTEND;VALUE=DATE:20270210\r\nSUMMARY:Mörkast\\, utan måne");
    expect(text).not.toMatch(/DTSTART:|undefined|NaN|\{\w+\}/);
    const ids = text.match(/UID:.*/g)!;
    expect(new Set(ids).size).toBe(ids.length);
  });
  it("has only the kinds that are wanted, and keeps the same link", async () => {
    const l = await link("POST", { lang: "sv" });
    await call("PATCH", "/prefs", { events: ["eclipses"] });
    expect((await file(l)).text.match(/SUMMARY:.*/g)).toEqual(["SUMMARY:Solförmörkelse"]);
    await call("PATCH", "/prefs", { events: [] });
    expect((await state()).prefs.events).toEqual([]);
    expect((await file(l)).text).not.toContain("BEGIN:VEVENT");
  });
});
