import { Hono } from "hono";
import { bodyLimit } from "hono/body-limit";
import { createAuth, type AuthEnv, type Push } from "@homelab/server-kit";
import { createCalendar } from "./calendar";
import { EVENT_KINDS } from "../shared/events";
import { type AuroraResponse, type Find, LATEST, type LightResponse, type NearbyResponse, MAX_NOTE, MAX_PLACE, type Prefs, type StateResponse, type StationResponse } from "../shared/api";
import { itemOf } from "../shared/items";
import { hereId, placeOf } from "../shared/places";
import { MAX_SPOTS, MAX_SPOT_NAME, type Spot } from "../shared/spots";
import type { GetAurora } from "./aurora";
import type { GetClouds } from "./clouds";
import type { GetLight, GetNearby } from "./light";
import type { GetStation } from "./station";
import type { Config } from "./config";
import type { Db } from "./db";
import { sessions, users } from "./db/schema";
import type { Store } from "./store";

class ApiError extends Error {
  constructor(readonly status: 400 | 404, message: string) { super(message); }
}
const bad = (msg: string) => new ApiError(400, msg);
const short = (v: unknown, max: number): string => { if (v === undefined) return ""; if (typeof v !== "string" || v.length > max) throw bad("bad text"); return v.trim(); };
function readItem(id: string): string {
  if (!itemOf(id)) throw new ApiError(404, "no such thing in the sky");
  return id;
}
function readFind(id: string, b: Record<string, unknown>, now: number): Find {
  const date = b.date;
  // A day ahead is let through: the phone may be past midnight before the server is.
  if (typeof date !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(date) || Number.isNaN(Date.parse(date)) || new Date(date).toISOString().slice(0, 10) !== date || Date.parse(date) > now + 864e5 || date < "1900") throw bad("bad date");
  return { id, date, place: short(b.place, MAX_PLACE), note: short(b.note, MAX_NOTE) };
}
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
function readSpot(id: string, b: Record<string, unknown>): Spot {
  const { lat, lon } = b, name = short(b.name, MAX_SPOT_NAME);
  if (!UUID.test(id)) throw bad("bad id");
  if (!name) throw bad("name is required");
  if (typeof lat !== "number" || typeof lon !== "number" || !hereId(lat, lon)) throw bad("bad position");
  return { id, name, lat, lon };
}
function readPrefs(b: Record<string, unknown>): Partial<Prefs> {
  const p: Partial<Prefs> = {};
  if (b.place !== undefined) { const place = placeOf(b.place); if (!place) throw bad("bad place"); p.place = place.id; }
  if (b.latest !== undefined) { if (!(LATEST as readonly unknown[]).includes(b.latest)) throw bad("bad time"); p.latest = b.latest as string; }
  if (b.events !== undefined) { const list = b.events; if (!Array.isArray(list)) throw bad("bad kinds"); p.events = EVENT_KINDS.filter((k) => list.includes(k)); if (p.events.length !== list.length) throw bad("bad kinds"); }
  return p;
}

export function createApp(db: Db, config: Config, { store, clouds, station, light, nearby, aurora, push, now = Date.now }: { store: Store; clouds: GetClouds; station: GetStation; light: GetLight; nearby: GetNearby; aurora: GetAurora; push?: Pick<Push, "routes">; now?: () => number }) {
  const app = new Hono();
  const api = new Hono<AuthEnv>();
  const auth = createAuth(db, config, { users, sessions });
  api.onError((err, c) => {
    if (err instanceof ApiError) return c.json({ error: err.message }, err.status);
    console.error(err);
    return c.json({ error: "server error" }, 500);
  });
  api.get("/health", (c) => c.json({ ok: true }));
  api.route("/auth", auth.routes());
  for (const path of ["/state", "/finds/*", "/spots/*", "/nearby", "/prefs", "/clouds", "/station", "/light", "/aurora", "/push/*", "/calendar"]) api.use(path, auth.requireUser);

  const json = bodyLimit({ maxSize: 16 * 1024, onError: (c) => c.json({ error: "too large" }, 413) });
  const body = async (c: { req: { json(): Promise<unknown> } }) => {
    const b = await c.req.json().catch(() => null);
    if (!b || typeof b !== "object" || Array.isArray(b)) throw bad("bad body");
    return b as Record<string, unknown>;
  };

  api.get("/state", (c) => { const id = c.get("user").id; return c.json({ finds: store.finds(id), prefs: store.prefs(id), spots: store.spots(id) } satisfies StateResponse); });
  api.put("/finds/:id", json, async (c) => {
    store.save(c.get("user").id, readFind(readItem(c.req.param("id")), await body(c), now()), now());
    return c.json({ ok: true });
  });
  api.delete("/finds/:id", (c) => { store.remove(c.get("user").id, readItem(c.req.param("id"))); return c.json({ ok: true }); });
  api.put("/spots/:id", json, async (c) => {
    const userId = c.get("user").id, spot = readSpot(c.req.param("id"), await body(c)), mine = store.spots(userId);
    if (mine.length >= MAX_SPOTS && !mine.some((s) => s.id === spot.id)) throw bad("too many places");
    if (!store.saveSpot(userId, spot, now())) throw bad("bad id");
    return c.json({ ok: true });
  });
  api.delete("/spots/:id", (c) => { store.removeSpot(c.get("user").id, c.req.param("id")); return c.json({ ok: true }); });
  api.patch("/prefs", json, async (c) => c.json(store.setPrefs(c.get("user").id, readPrefs(await body(c)))));
  api.get("/clouds", async (c) => {
    const place = placeOf(c.req.query("place"));
    if (!place) throw bad("bad place");
    return c.json(await clouds(place));
  });
  api.get("/nearby", async (c) => {
    const place = placeOf(c.req.query("place"));
    if (!place) throw bad("bad place");
    return c.json({ place: place.id, rings: await nearby(place) } satisfies NearbyResponse);
  });
  api.get("/aurora", async (c) => c.json({ kp: await aurora() } satisfies AuroraResponse));
  api.get("/light", async (c) => {
    const place = placeOf(c.req.query("place"));
    if (!place) throw bad("bad place");
    return c.json({ place: place.id, ratio: await light(place) } satisfies LightResponse);
  });
  api.get("/station", async (c) => c.json({ tle: await station() } satisfies StationResponse));
  // A calendar can't sign in: the secret in its link is the key.
  const calendar = createCalendar(db, config, store, now);
  api.get("/calendar/:token/stjarnklart.ics", (c) => {
    const file = calendar.file(c.req.param("token"));
    return file === null ? c.text("Not found", 404) : c.body(file, 200, { "content-type": "text/calendar; charset=utf-8", "content-disposition": "inline; filename=stjarnklart.ics", "cache-control": "private, max-age=300", "x-robots-tag": "noindex", "x-content-type-options": "nosniff" });
  });
  api.get("/calendar", (c) => c.json(calendar.link(c.get("user").id)));
  api.post("/calendar", json, async (c) => c.json(calendar.make(c.get("user").id, (await body(c)).lang === "en" ? "en" : "sv")));
  api.delete("/calendar", (c) => { calendar.drop(c.get("user").id); return c.json({ enabled: false }); });
  if (push) api.route("/", push.routes());
  api.all("*", (c) => c.json({ error: "not found" }, 404));
  app.route("/api", api);
  return app;
}
