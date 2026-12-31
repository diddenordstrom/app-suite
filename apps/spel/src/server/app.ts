import { randomBytes, randomInt, randomUUID } from "node:crypto";
import { eq, lte } from "drizzle-orm";
import { Hono, type Context } from "hono";
import { bodyLimit } from "hono/body-limit";
import { HTTPException } from "hono/http-exception";
import { streamSSE } from "hono/streaming";
import { clientIp, createRateLimiter } from "@homelab/server-kit";
import { CODE, MAX_ANSWER, MAX_NAME, type ErrorCode, type Mode } from "../shared/api";
import type { Db } from "./db";
import { rooms } from "./db/schema";
import * as rules from "./game";
import { Refused, type Game, type Random, type Seat } from "./game";

/** A game goes this long after the last press. */
export const KEEP = 24 * 60 * 60_000;
export const CREATE_LIMIT = { max: 60, windowMs: 60 * 60_000 };
/** Tries at codes that don't exist, per IP. */
export const UNKNOWN_LIMIT = { max: 40, windowMs: 10 * 60_000 };
/** A comment line on the stream this often, so that proxies keep it open. */
export const HEARTBEAT_MS = 25_000;
const TOKEN = /^[\w-]{22}$/;

type Body = Record<string, unknown>;
const invalid = () => new Refused("invalid", 400);
const token = () => randomBytes(16).toString("base64url");
const chance: Random = () => randomInt(2 ** 32) / 2 ** 32;

function line(v: unknown, max: number, empty = false): string {
  if (typeof v !== "string") throw invalid();
  const s = v.replace(/\s+/g, " ").trim();
  if ((!s && !empty) || s.length > max) throw invalid();
  return s;
}
function mode(v: unknown): Mode {
  if (v !== "music" && v !== "title") throw invalid();
  return v;
}
function whole(v: unknown): number {
  if (!Number.isInteger(v)) throw invalid();
  return v as number;
}

export function sweep(db: Db, now: number) {
  db.delete(rooms).where(lte(rooms.expiresAt, now)).run();
}

export function createApp(db: Db, opts: { now?: () => number; random?: Random; heartbeatMs?: number } = {}) {
  const now = opts.now ?? Date.now, random = opts.random ?? chance;
  const app = new Hono(), api = new Hono();
  const creations = createRateLimiter(CREATE_LIMIT), unknown = createRateLimiter(UNKNOWN_LIMIT);
  /** Whoever follows a game. One server process, so no broker is needed. */
  const listeners = new Map<string, Set<() => void>>();

  app.use("*", async (c, next) => {
    await next();
    c.res.headers.set("Referrer-Policy", "no-referrer");
    if (c.req.path !== "/") c.res.headers.set("X-Robots-Tag", "noindex, nofollow");
  });
  api.onError((err, c) => {
    if (err instanceof Refused) return c.json({ error: err.code }, err.status);
    if (err instanceof HTTPException) return err.getResponse();
    console.error(err);
    return c.json({ error: "server" satisfies ErrorCode }, 500);
  });
  api.use("*", bodyLimit({ maxSize: 8 * 1024 }));
  api.use("*", async (c, next) => { await next(); c.res.headers.set("Cache-Control", "no-store"); });

  const body = async (c: Context): Promise<Body> => {
    const v: unknown = await c.req.json().catch(() => null);
    if (!v || typeof v !== "object" || Array.isArray(v)) throw invalid();
    return v as Body;
  };
  const find = (code: string): Game | undefined => {
    const row = CODE.test(code) ? db.select().from(rooms).where(eq(rooms.code, code)).get() : undefined;
    return row && row.expiresAt > now() ? row.game : undefined;
  };
  const load = (c: Context): Game => {
    const g = find(c.req.param("code") ?? "");
    if (g) return g;
    if (!unknown.hit(clientIp(c), now())) throw new Refused("limited", 429);
    throw new Refused("gone", 404);
  };
  const save = (g: Game) => {
    const row = { game: g, expiresAt: now() + KEEP };
    db.insert(rooms).values({ code: g.code, ...row }).onConflictDoUpdate({ target: rooms.code, set: row }).run();
    for (const tell of listeners.get(g.code) ?? []) tell();
  };
  const key = (c: Context) => { const k = c.req.header("x-key") ?? ""; return TOKEN.test(k) ? k : null; };

  api.get("/health", (c) => c.json({ ok: true }));

  api.post("/rooms", async (c) => {
    const b = await body(c), m = mode(b.mode), solo = b.solo === true;
    if (!creations.hit(clientIp(c), now())) throw new Refused("limited", 429);
    let code = rules.newCode(random);
    while (find(code)) code = rules.newCode(random);
    const host = token(), g = rules.newGame({ code, host, mode: m, solo }, random);
    // Alone the same phone does both, so one key is enough, and there is nobody to wait for.
    if (solo) {
      rules.join(g, { id: randomUUID(), token: host, name: "Solo" });
      rules.begin(g, 0);
    }
    save(g);
    return c.json({ code, key: host }, 201);
  });

  api.get("/rooms/:code", (c) => c.json(rules.view(load(c), key(c))));

  api.post("/rooms/:code/players", async (c) => {
    const b = await body(c), g = load(c), seat = { id: randomUUID(), token: token(), name: line(b.name, MAX_NAME) };
    rules.join(g, seat);
    save(g);
    return c.json({ key: seat.token }, 201);
  });

  // Everything below loads, changes and saves without waiting for anything in between, so two presses can't mix.
  const act = (path: string, does: (g: Game, b: Body, k: string | null) => void) => api.post(`/rooms/:code/${path}`, async (c) => {
    const b = await body(c), g = load(c), k = key(c);
    does(g, b, k);
    save(g);
    return c.json(rules.view(g, k));
  });
  const asHost = (does: (g: Game, b: Body) => void) => (g: Game, b: Body, k: string | null) => {
    if (k !== g.host) throw new Refused("gone", 403);
    does(g, b);
  };
  const asPlayer = (does: (g: Game, p: Seat, b: Body) => void) => (g: Game, b: Body, k: string | null) => {
    const p = g.players.find((q) => q.token === k);
    if (!p) throw new Refused("gone", 403);
    does(g, p, b);
  };
  act("begin", asHost((g, b) => rules.begin(g, whole(b.round))));
  act("skip", asHost((g, b) => rules.skip(g, whole(b.round))));
  act("again", asHost((g, b) => { rules.again(g, mode(b.mode), random); if (g.solo) rules.begin(g, 0); }));
  act("remove", asHost((g, b) => rules.leave(g, line(b.id, 64))));
  act("leave", asPlayer((g, p) => rules.leave(g, p.id)));
  act("place", asPlayer((g, p, b) => rules.place(g, p, whole(b.round), whole(b.slot))));
  act("hint", asPlayer((g, p, b) => rules.hint(g, p, whole(b.round))));
  act("answer", asPlayer((g, p, b) => rules.answer(g, p, whole(b.round), { film: line(b.film, MAX_ANSWER, true), director: line(b.director, MAX_ANSWER, true), music: line(b.music, MAX_ANSWER, true) })));
  act("hurry", asPlayer((g, p, b) => rules.hurry(g, p, whole(b.round))));
  act("buy", asPlayer((g, p, b) => rules.buy(g, p, whole(b.round))));

  /** The game as it is, and again after each change. EventSource can't send headers, so the key is in the address. */
  api.get("/rooms/:code/live", (c) => {
    const { code } = load(c), k = TOKEN.test(c.req.query("key") ?? "") ? c.req.query("key")! : null;
    c.header("X-Accel-Buffering", "no");
    return streamSSE(c, async (stream) => {
      let ended!: () => void;
      const done = new Promise<void>((r) => (ended = r));
      const tell = () => { const g = find(code); if (g) stream.writeSSE({ data: JSON.stringify(rules.view(g, k)) }).catch(() => ended()); };
      stream.onAbort(() => ended());
      const set = listeners.get(code) ?? new Set();
      listeners.set(code, set.add(tell));
      tell();
      try {
        while (!stream.aborted && !stream.closed) {
          let timer: ReturnType<typeof setTimeout> | undefined;
          const tick = new Promise<"tick">((r) => (timer = setTimeout(() => r("tick"), opts.heartbeatMs ?? HEARTBEAT_MS)));
          const res = await Promise.race([tick, done]);
          clearTimeout(timer);
          if (res !== "tick") break;
          await stream.write(": ping\n\n");
        }
      } finally {
        set.delete(tell);
        if (!set.size && listeners.get(code) === set) listeners.delete(code);
      }
    });
  });

  api.all("*", (c) => c.json({ error: "gone" satisfies ErrorCode }, 404));
  app.route("/api", api);
  return app;
}
