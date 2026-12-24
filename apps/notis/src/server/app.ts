import { Hono } from "hono";
import { bodyLimit } from "hono/body-limit";
import { createAuth, type AuthEnv } from "@homelab/server-kit";
import { MAX_AUDIO_BYTES, MAX_TAGS, MAX_TEXT, type NotesResponse } from "../shared/api";
import { parseTag, uniqueTags } from "../shared/tags";
import type { Config } from "./config";
import type { Db } from "./db";
import { sessions, users } from "./db/schema";
import { exportName, exportZip } from "./export";
import { ApiError } from "./http";
import type { Notes } from "./notes";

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
/** When it was written on the phone; a clock that is ahead does not put notes in the future. */
function readTime(v: unknown, now: number): number {
  const n = Number(v);
  return Number.isFinite(n) && n > 0 ? Math.min(Math.round(n), now) : now;
}
function readObject(v: unknown): Record<string, unknown> {
  if (!v || typeof v !== "object" || Array.isArray(v)) throw bad("bad body");
  return v as Record<string, unknown>;
}

export function createApp(db: Db, notes: Notes, config: Config, { onRecording = () => {}, now = Date.now }: { onRecording?: () => void; now?: () => number } = {}) {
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
  api.use("/export", auth.requireUser);
  const json = bodyLimit({ maxSize: 512 * 1024, onError: (c) => c.json({ error: "too large" }, 413) });
  const body = async (c: { req: { json(): Promise<unknown> } }) => readObject(await c.req.json().catch(() => null));

  api.get("/notes", (c) => c.json({ notes: notes.list(c.get("user").id) } satisfies NotesResponse));

  api.put("/notes/:id", json, async (c) => {
    const b = await body(c);
    notes.createText(c.get("user").id, readId(c.req.param("id")), { text: readText(b.text), tags: readTags(b.tags), createdAt: readTime(b.createdAt, now()) }, now());
    return c.json({ ok: true });
  });

  // The sound itself is the body, as the phone recorded it.
  api.put("/notes/:id/audio", bodyLimit({ maxSize: MAX_AUDIO_BYTES, onError: (c) => c.json({ error: "too large" }, 413) }), async (c) => {
    const mime = (c.req.header("content-type") ?? "").split(";")[0].trim();
    if (!/^audio\/[\w.+-]+$/.test(mime)) throw bad("not a recording");
    const data = Buffer.from(await c.req.arrayBuffer());
    if (!data.length) throw bad("empty recording");
    const tags = readTags(c.req.queries("tag"));
    notes.createVoice(c.get("user").id, readId(c.req.param("id")), { mime, data, tags, createdAt: readTime(c.req.query("createdAt"), now()) }, now());
    onRecording();
    return c.json({ ok: true });
  });
  api.get("/notes/:id/audio", (c) => {
    const { mime, data } = notes.audio(c.get("user").id, readId(c.req.param("id")));
    const headers = { "content-type": mime, "accept-ranges": "bytes", "cache-control": "private, no-store", "x-content-type-options": "nosniff" };
    // Safari plays sound only from a server that answers range requests.
    const range = /^bytes=(\d+)-(\d*)$/.exec(c.req.header("range") ?? "");
    if (!range) return c.body(new Uint8Array(data), 200, headers);
    const from = Number(range[1]);
    const to = Math.min(range[2] ? Number(range[2]) : data.length - 1, data.length - 1);
    if (from > to) return c.body(null, 416, { "content-range": `bytes */${data.length}` });
    return c.body(new Uint8Array(data.subarray(from, to + 1)), 206, { ...headers, "content-range": `bytes ${from}-${to}/${data.length}` });
  });

  api.patch("/notes/:id", json, async (c) => {
    const b = await body(c);
    notes.update(c.get("user").id, readId(c.req.param("id")), {
      ...(b.text === undefined ? {} : { text: readText(b.text) }),
      ...(b.tags === undefined ? {} : { tags: readTags(b.tags) }),
    }, now());
    return c.json({ ok: true });
  });
  api.delete("/notes/:id", (c) => { notes.remove(c.get("user").id, readId(c.req.param("id")), now()); return c.json({ ok: true }); });
  api.post("/notes/:id/restore", (c) => { notes.restore(c.get("user").id, readId(c.req.param("id")), now()); return c.json({ ok: true }); });
  api.post("/notes/:id/retry", (c) => { notes.retry(c.get("user").id, readId(c.req.param("id")), now()); onRecording(); return c.json({ ok: true }); });
  api.post("/notes/:id/split", json, async (c) => {
    const id = readId(c.req.param("id"));
    const b = await body(c);
    if (!Array.isArray(b.pieces) || b.pieces.length < 2 || b.pieces.length > 50) throw bad("bad pieces");
    const pieces = b.pieces.map((p) => { const o = readObject(p); return { id: readId(o.id), text: readText(o.text) }; });
    if (pieces[0].id !== id || new Set(pieces.map((p) => p.id)).size !== pieces.length) throw bad("bad pieces");
    notes.split(c.get("user").id, id, pieces, now());
    return c.json({ ok: true });
  });

  api.get("/export", (c) => c.body(new Uint8Array(exportZip(notes.list(c.get("user").id))), 200, {
    "content-type": "application/zip", "content-disposition": `attachment; filename="${exportName(new Date(now()))}"`, "cache-control": "no-store",
  }));
  api.all("*", (c) => c.json({ error: "not found" }, 404));
  app.route("/api", api);
  return app;
}
