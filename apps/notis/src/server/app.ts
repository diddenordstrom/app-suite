import crypto from "node:crypto";
import { Hono } from "hono";
import { bodyLimit } from "hono/body-limit";
import { createAuth, createMcp, createOAuth, dailyDue, parseTime, type AuthEnv, type Push } from "@homelab/server-kit";
import { type CalendarEvent, MAX_AUDIO_BYTES, MAX_DAYS, MAX_EVENT_TITLE, MAX_LINKS, MAX_PICTURE_BYTES, MAX_MANY, MAX_RULES, MAX_TAGS, MAX_TEXT, MAX_WORDS, type Mode, type NotesResponse, type PersonPatch, type Prefs, type Rules, type Words } from "../shared/api";
import { isPerson, parseTag, uniqueTags } from "../shared/tags";
import { createCalendarLinks, eventFile } from "./calendar";
import type { Config } from "./config";
import type { Db } from "./db";
import { oauthClients, oauthCodes, oauthTokens, sessions, users } from "./db/schema";
import { exportFiles, exportName } from "./export";
import { ApiError } from "./http";
import { MCP_ACCESS, MCP_INSTRUCTIONS, mcpTools } from "./mcp";
import type { Notes } from "./notes";
import { createPeople } from "./people";
import { zipStream } from "@homelab/server-kit";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const bad = (msg: string) => new ApiError(400, msg);

function readId(v: unknown): string {
  if (typeof v !== "string" || !UUID.test(v)) throw bad("bad id");
  return v;
}
function readText(v: unknown): string {
  if (typeof v !== "string" || !v.trim()) throw bad("text is required");
  if (v.length > MAX_TEXT) throw new ApiError(413, "text is too long");
  return v.trim();
}
function readTags(v: unknown): string[] {
  if (v === undefined) return [];
  if (!Array.isArray(v) || v.length > MAX_TAGS) throw bad("bad tags");
  return uniqueTags(v.map((t) => {
    const tag = typeof t === "string" ? parseTag(t) : null;
    if (!tag) throw bad("bad tag");
    return tag;
  }));
}
function readLinks(v: unknown): string[] {
  if (v === undefined) return [];
  if (!Array.isArray(v) || v.length > MAX_LINKS) throw bad("bad links");
  return [...new Set(v.map(readId))];
}
/** `old`: what an app that has not been updated yet does not know of stays as it was. */
function readRules(b: Record<string, unknown>, old: Rules): Rules {
  const mode = (v: unknown): Mode => { if (v !== "auto" && v !== "suggest" && v !== "off") throw bad("bad rule"); return v; };
  if (typeof b.ask !== "boolean" || typeof b.lists !== "boolean" || (b.names !== "auto" && b.names !== "suggest") || !Array.isArray(b.own) || b.own.length > MAX_RULES) throw bad("bad rules");
  const words = (v: unknown): string[] => { if (!Array.isArray(v) || v.length > MAX_WORDS) throw bad("bad words"); return [...new Set(v.map((w) => short(w, 60).toLocaleLowerCase("sv")).filter(Boolean))]; };
  const readWords = (v: unknown): Words => { const w = readObject(v); return { on: words(w.on), not: words(w.not) }; };
  const listen = b.listen === undefined ? null : readObject(b.listen);
  return {
    listen: listen ? { todo: readWords(listen.todo), buy: readWords(listen.buy), tell: readWords(listen.tell) } : old.listen,
    ask: b.ask, lists: b.lists, names: b.names, people: mode(b.people), topics: mode(b.topics), links: mode(b.links),
    own: b.own.map((x) => {
      const o = readObject(x);
      if (!Array.isArray(o.words) || o.words.length > 30) throw bad("bad words");
      return { id: readId(o.id), words: o.words.map((w) => short(w, 60)).filter(Boolean), tags: readTags(o.tags), linkTo: o.linkTo === null || o.linkTo === undefined ? null : readId(o.linkTo) };
    }),
  };
}
/** When it was written on the phone; a clock that is ahead does not put notes in the future. */
function readTime(v: unknown, now: number): number {
  const n = Number(v);
  return Number.isFinite(n) && n > 0 ? Math.min(Math.round(n), now) : now;
}
function readObject(v: unknown): Record<string, unknown> {
  if (!v || typeof v !== "object" || Array.isArray(v)) throw bad("bad body");
  return v as Record<string, unknown>;
}

const short = (v: unknown, max = 80): string => { if (typeof v !== "string" || v.length > max) throw bad("bad text"); return v.trim(); };
const time = (v: unknown): number | null => { if (v === null) return null; if (typeof v !== "number" || !Number.isSafeInteger(v) || v < 0) throw bad("bad time"); return v; };
const isDate = (v: unknown): v is string => typeof v === "string" && /^\d{4}-\d{2}-\d{2}$/.test(v) && !Number.isNaN(Date.parse(v));
/** A day that has been. The phone may be a day ahead of the server's clock. */
function readPast(v: unknown, now: number): string | null {
  if (v !== null && !(isDate(v) && Date.parse(v) <= now + 86_400_000)) throw bad("bad day");
  return v;
}
function readPerson(b: Record<string, unknown>): PersonPatch {
  const p: PersonPatch = {};
  if (b.every !== undefined) { if (b.every !== null && !(Number.isInteger(b.every) && (b.every as number) >= 0 && (b.every as number) <= 3650)) throw bad("bad rhythm"); p.every = b.every as number | null; }
  if (b.birthday !== undefined) { if (b.birthday !== null && !isDate(b.birthday)) throw bad("bad birthday"); p.birthday = b.birthday as string | null; }
  if (b.days !== undefined) {
    if (!Array.isArray(b.days) || b.days.length > MAX_DAYS) throw bad("bad days");
    p.days = b.days.map((x) => {
      const d = readObject(x);
      if (!short(d.label, 60) || typeof d.yearly !== "boolean" || !isDate(d.date)) throw bad("bad day");
      return { id: readId(d.id), label: short(d.label, 60), date: d.date, yearly: d.yearly };
    });
  }
  if (b.outside !== undefined) { if (typeof b.outside !== "boolean") throw bad("bad choice"); p.outside = b.outside; }
  if (b.town !== undefined) p.town = short(b.town);
  if (b.phone !== undefined) { p.phone = short(b.phone, 30); if (!/^[+\d ()-]*$/.test(p.phone)) throw bad("bad phone"); }
  if (b.also !== undefined) { if (!Array.isArray(b.also) || b.also.length > 10) throw bad("bad names"); p.also = b.also.map((n) => parseTag(`@${short(n, 40)}`)?.slice(1)).filter((n) => n !== undefined); }
  if (b.contactAt !== undefined) p.contactAt = time(b.contactAt);
  if (b.snoozedUntil !== undefined) p.snoozedUntil = time(b.snoozedUntil);
  return p;
}
function readPrefs(b: Record<string, unknown>): Partial<Prefs> {
  const p: Partial<Prefs> = {};
  if (b.nudgeDay !== undefined) { if (b.nudgeDay !== null && ![0, 1, 2, 3, 4, 5, 6].includes(b.nudgeDay as number)) throw bad("bad day"); p.nudgeDay = b.nudgeDay as number | null; }
  if (b.nudgeTime !== undefined) { const t = parseTime(b.nudgeTime); if (!t) throw bad("bad time"); p.nudgeTime = t; }
  if (b.diaryTime !== undefined) { const t = b.diaryTime === null ? null : parseTime(b.diaryTime); if (b.diaryTime !== null && !t) throw bad("bad time"); p.diaryTime = t; }
  if (b.timeZone !== undefined) { try { new Intl.DateTimeFormat("sv", { timeZone: short(b.timeZone) }); } catch { throw bad("bad time zone"); } p.timeZone = short(b.timeZone); }
  if (b.sharePeople !== undefined) { if (typeof b.sharePeople !== "boolean") throw bad("bad choice"); p.sharePeople = b.sharePeople; }
  return p;
}

function readEvent(b: Record<string, unknown>): CalendarEvent {
  const title = short(b.title, MAX_EVENT_TITLE);
  if (!title) throw bad("title is required");
  if (b.day !== undefined) { if (!isDate(b.day)) throw bad("bad day"); return { title, day: b.day }; }
  const start = time(b.start);
  // The year 9999 is where the format ends.
  if (start === null || start > 253_370_000_000_000) throw bad("bad time");
  return { title, start };
}

interface Hooks {
  onRecording?: () => void;
  now?: () => number;
  push?: Push;
}

export function createApp(db: Db, notes: Notes, config: Config, { onRecording = () => {}, now = Date.now, push }: Hooks = {}) {
  const people = createPeople(db);
  const auth = createAuth(db, config, { users, sessions });
  const app = new Hono();
  const api = new Hono<AuthEnv>();

  api.onError((err, c) => {
    if (err instanceof ApiError) return c.json({ error: err.message }, err.status);
    console.error(err);
    return c.json({ error: "server error" }, 500);
  });
  api.get("/health", (c) => c.json({ ok: true }));
  api.route("/auth", auth.routes());

  api.use("/notes/*", auth.requireUser);
  for (const path of ["/export", "/trash", "/tags/*", "/people/*", "/prefs", "/rules", "/push/*", "/mcp/*"]) api.use(path, auth.requireUser);
  const json = bodyLimit({ maxSize: 1024 * 1024, onError: (c) => c.json({ error: "too large" }, 413) });
  const body = async (c: { req: { json(): Promise<unknown> } }) => readObject(await c.req.json().catch(() => null));

  api.get("/notes", (c) => {
    const userId = c.get("user").id;
    return c.json({ notes: notes.list(userId), people: people.list(userId), rules: notes.rules(userId) } satisfies NotesResponse);
  });

  api.get("/trash", (c) => c.json({ trash: notes.trash(c.get("user").id) }));
  api.delete("/trash", (c) => { notes.emptyTrash(c.get("user").id); return c.json({ ok: true }); });

  api.put("/notes/:id", json, async (c) => {
    const b = await body(c);
    notes.createText(c.get("user").id, readId(c.req.param("id")), { text: readText(b.text), tags: readTags(b.tags), createdAt: readTime(b.createdAt, now()) }, now());
    return c.json({ ok: true });
  });

  // The sound itself is the body, as the phone recorded it.
  const SOUND = "/notes/:id/audio/:rec";
  const soundLimit = bodyLimit({ maxSize: MAX_AUDIO_BYTES, onError: (c) => c.json({ error: "too large" }, 413) });
  const sound = async (req: { header(name: string): string | undefined; arrayBuffer(): Promise<ArrayBuffer> }) => {
    const mime = (req.header("content-type") ?? "").split(";")[0].trim();
    if (!/^audio\/[\w.+-]+$/.test(mime)) throw bad("not a recording");
    const data = Buffer.from(await req.arrayBuffer());
    if (!data.length) throw bad("empty recording");
    return { mime, data };
  };
  api.put(SOUND, soundLimit, async (c) => {
    const { mime, data } = await sound(c.req);
    notes.addRecording(c.get("user").id, readId(c.req.param("id")), { id: readId(c.req.param("rec")), mime, data, tags: readTags(c.req.queries("tag")), createdAt: readTime(c.req.query("createdAt"), now()) }, now());
    onRecording();
    return c.json({ ok: true });
  });
  api.get(SOUND, (c) => {
    const { mime, data } = notes.audio(c.get("user").id, readId(c.req.param("id")), readId(c.req.param("rec")));
    const headers = { "content-type": mime, "accept-ranges": "bytes", "cache-control": "private, no-store", "x-content-type-options": "nosniff" };
    // Safari plays sound only from a server that answers range requests.
    const range = /^bytes=(\d+)-(\d*)$/.exec(c.req.header("range") ?? "");
    if (!range) return c.body(new Uint8Array(data), 200, headers);
    const from = Number(range[1]);
    const to = Math.min(range[2] ? Number(range[2]) : data.length - 1, data.length - 1);
    if (from > to) return c.body(null, 416, { "content-range": `bytes */${data.length}` });
    return c.body(new Uint8Array(data.subarray(from, to + 1)), 206, { ...headers, "content-range": `bytes ${from}-${to}/${data.length}` });
  });
  api.post(`${SOUND}/retry`, (c) => { notes.retry(c.get("user").id, readId(c.req.param("id")), readId(c.req.param("rec"))); onRecording(); return c.json({ ok: true }); });

  const PICTURE = "/notes/:id/pictures/:pic";
  const jpeg = async (v: unknown) => {
    const data = v instanceof File ? Buffer.from(await v.arrayBuffer()) : null;
    // The phone always makes a JPEG; anything else is not from the app.
    if (!data || data.length < 4 || data[0] !== 0xff || data[1] !== 0xd8 || data[2] !== 0xff) throw bad("not a picture");
    return data;
  };
  const side = (v: unknown) => { const n = Number(v); if (!Number.isInteger(n) || n < 1 || n > 10_000) throw bad("bad size"); return n; };
  api.put(PICTURE, bodyLimit({ maxSize: MAX_PICTURE_BYTES, onError: (c) => c.json({ error: "too large" }, 413) }), async (c) => {
    const form = await c.req.parseBody().catch(() => ({}) as Record<string, unknown>);
    notes.addPicture(c.get("user").id, readId(c.req.param("id")), {
      id: readId(c.req.param("pic")), width: side(c.req.query("width")), height: side(c.req.query("height")),
      data: await jpeg(form.data), small: await jpeg(form.small), tags: readTags(c.req.queries("tag")), createdAt: readTime(c.req.query("createdAt"), now()),
    }, now());
    return c.json({ ok: true });
  });
  api.get(PICTURE, (c) => c.body(new Uint8Array(notes.picture(c.get("user").id, readId(c.req.param("id")), readId(c.req.param("pic")), c.req.query("small") ? "small" : "data")), 200, {
    // A picture never changes, so the phone can keep it and show it without a connection.
    "content-type": "image/jpeg", "cache-control": "private, max-age=31536000, immutable", vary: "Cookie", "x-content-type-options": "nosniff",
  }));
  api.delete(PICTURE, (c) => { notes.removePicture(c.get("user").id, readId(c.req.param("id")), readId(c.req.param("pic")), now()); return c.json({ ok: true }); });
  api.post(`${PICTURE}/restore`, (c) => { notes.removePicture(c.get("user").id, readId(c.req.param("id")), readId(c.req.param("pic")), null); return c.json({ ok: true }); });

  api.post("/tags/rename", json, async (c) => {
    const b = await body(c);
    const [from, to] = [b.from, b.to].map((v) => (typeof v === "string" ? parseTag(v) : null));
    if (!from || !to || isPerson(from) !== isPerson(to)) throw bad("bad tag");
    const userId = c.get("user").id;
    if (from !== to) { notes.renameTag(userId, from, to, now()); if (isPerson(from)) people.rename(userId, from, to); }
    return c.json({ ok: true });
  });

  api.post("/tags/drop", json, async (c) => {
    const b = await body(c);
    const tag = typeof b.tag === "string" ? parseTag(b.tag) : null;
    if (!tag) throw bad("bad tag");
    const userId = c.get("user").id;
    notes.dropTag(userId, tag, now());
    if (isPerson(tag)) people.remove(userId, tag);
    return c.json({ ok: true });
  });
  api.post("/tags/many", json, async (c) => {
    const b = await body(c);
    const tag = typeof b.tag === "string" ? parseTag(b.tag) : null;
    if (!tag || !Array.isArray(b.ids) || b.ids.length > MAX_MANY) throw bad("bad tag");
    notes.tagMany(c.get("user").id, tag, b.ids.map(readId), b.off === true);
    return c.json({ ok: true });
  });

  api.patch("/notes/:id", json, async (c) => {
    const b = await body(c);
    notes.update(c.get("user").id, readId(c.req.param("id")), {
      ...(b.text === undefined ? {} : { text: readText(b.text) }),
      ...(typeof b.base === "string" ? { base: b.base } : {}),
      ...(b.tags === undefined ? {} : { tags: readTags(b.tags) }),
      ...(b.links === undefined ? {} : { links: readLinks(b.links) }),
      ...(b.remindAt === undefined ? {} : { remindAt: time(b.remindAt) }),
      ...(b.happenedOn === undefined ? {} : { happenedOn: readPast(b.happenedOn, now()) }),
    }, now());
    return c.json({ ok: true });
  });
  api.delete("/notes/:id", (c) => { notes.remove(c.get("user").id, readId(c.req.param("id")), now()); return c.json({ ok: true }); });
  api.post("/notes/:id/restore", (c) => { notes.restore(c.get("user").id, readId(c.req.param("id")), now()); return c.json({ ok: true }); });
  api.post("/notes/:id/split", json, async (c) => {
    const id = readId(c.req.param("id"));
    const b = await body(c);
    if (!Array.isArray(b.pieces) || b.pieces.length < 2 || b.pieces.length > 50) throw bad("bad pieces");
    const pieces = b.pieces.map((p) => { const o = readObject(p); return { id: readId(o.id), text: readText(o.text) }; });
    if (pieces[0].id !== id || new Set(pieces.map((p) => p.id)).size !== pieces.length) throw bad("bad pieces");
    notes.split(c.get("user").id, id, pieces, now());
    return c.json({ ok: true });
  });

  const links = createCalendarLinks(now);
  api.post("/notes/:id/event", json, async (c) => {
    const id = readId(c.req.param("id"));
    const event = readEvent(await body(c));
    // The same id for the same words, so putting it in twice does not make two.
    const uid = `${id}-${crypto.createHash("sha256").update(event.title).digest("hex").slice(0, 12)}@notis`;
    return c.json({ path: `/api/event/${links.add(eventFile(event, uid, `${config.publicUrl}/lapp/${id}`, now()))}/notis.ics` });
  });
  api.get("/event/:key/notis.ics", (c) => {
    const file = links.get(c.req.param("key"));
    if (!file) throw new ApiError(404, "the link has expired");
    return c.body(file, 200, { "content-type": "text/calendar; charset=utf-8", "content-disposition": "inline; filename=notis.ics", "cache-control": "private, no-store", "x-content-type-options": "nosniff" });
  });

  api.put("/people/:tag", json, async (c) => {
    const tag = parseTag(c.req.param("tag"));
    if (!tag?.startsWith("@")) throw bad("bad person");
    people.save(c.get("user").id, tag, readPerson(await body(c)), now());
    return c.json({ ok: true });
  });
  api.delete("/people/:tag", (c) => { people.remove(c.get("user").id, c.req.param("tag")); return c.json({ ok: true }); });
  api.get("/prefs", (c) => c.json(people.prefs(c.get("user").id)));
  api.patch("/prefs", json, async (c) => {
    const userId = c.get("user").id;
    const patch = readPrefs(await body(c));
    people.savePrefs(userId, patch);
    const saved = people.prefs(userId);
    if (patch.diaryTime !== undefined) {
      // A time that has passed today starts tomorrow, instead of asking the moment it is picked.
      const { due, date } = dailyDue(new Date(now()), saved.timeZone, saved.diaryTime, null);
      people.setDiaryOn(userId, due ? date : null);
    }
    return c.json(saved);
  });
  api.put("/rules", json, async (c) => { people.saveRules(c.get("user").id, readRules(await body(c), notes.rules(c.get("user").id))); return c.json({ ok: true }); });
  if (push) api.route("/", push.routes());

  // Claude connects here: OAuth through the app's own sign-in, and tools that search and add notes.
  if (config.mcpEnabled) {
    const oauth = createOAuth(db, config, auth, { users, oauthClients, oauthCodes, oauthTokens }, { appName: "Notis", scope: "notes", access: MCP_ACCESS });
    app.route("/", oauth.routes());
    app.route("/", createMcp(oauth, { name: "notis", version: "1.0.0", instructions: MCP_INSTRUCTIONS }, mcpTools(notes, people, now)).routes());
    api.get("/mcp/connections", (c) => c.json({ url: oauth.resource, connections: oauth.connectionsOf(c.get("user").id) }));
    api.delete("/mcp/connections/:id", (c) => { oauth.revoke(c.get("user").id, c.req.param("id")); return c.json({ ok: true }); });
  } else api.get("/mcp/connections", (c) => c.json({ url: null, connections: [] }));

  api.get("/export", (c) => {
    const userId = c.get("user").id;
    const files = exportFiles(notes.list(userId), people.list(userId), new Date(now()), (note, pic) => notes.picture(userId, note, pic, "data"));
    return c.body(zipStream(files), 200, { "content-type": "application/zip", "content-disposition": `attachment; filename="${exportName(new Date(now()))}"`, "cache-control": "no-store" });
  });
  api.all("*", (c) => c.json({ error: "not found" }, 404));
  app.route("/api", api);
  return app;
}
