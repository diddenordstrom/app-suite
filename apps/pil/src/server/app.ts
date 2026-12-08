import { randomUUID } from "node:crypto";
import { and, asc, eq, gt, sql } from "drizzle-orm";
import { Hono, type Context, type MiddlewareHandler } from "hono";
import { bodyLimit } from "hono/body-limit";
import { streamSSE } from "hono/streaming";
import { HTTPException } from "hono/http-exception";
import { clientIp, createAuth, createRateLimiter } from "@homelab/server-kit";
import { replayCricket, replayX01 } from "../shared/ghost";
import { randomCode, normalizeCode, isCode } from "./codes";
import type { Db } from "./db";
import type { Config } from "./config";
import { gangs, matches, players, sessions, trainings, users } from "./db/schema";
import { ApiError, badRequest, conflict, createCounter, notFound } from "./http";
import { playTraining, trainingConfig } from "../shared/training";
import { LiveBus } from "./live";
import { isObject, isUuid, MAX_GANG_NAME, name, parseMatch, parseTraining, type Body, type MatchPlayer } from "./validate";

export const MAX_BODY_BYTES = 256 * 1024;
/** Requests for a code that does not exist, per IP: the brute-force guard on the 5-character code. */
export const UNKNOWN_CODE_LIMIT = { max: 20, windowMs: 10 * 60_000 };
export const CREATE_GANG_LIMIT = { max: 10, windowMs: 60 * 60_000 };
/** Replacing a gang's code, per IP: same budget as creating a gang. */
export const CHANGE_CODE_LIMIT = CREATE_GANG_LIMIT;
/** A comment line on the live stream this often, so proxies keep it open. */
export const LIVE_HEARTBEAT_MS = 25_000;

type Gang = typeof gangs.$inferSelect;
type Env = { Variables: { gang: Gang } };

const playerJson = (p: typeof players.$inferSelect) => ({ id: p.id, name: p.name, archived: p.archived });

function matchJson(m: typeof matches.$inferSelect) {
  return {
    id: m.id,
    game: m.game,
    out: m.out,
    legsToWin: m.legsToWin,
    players: JSON.parse(m.players) as MatchPlayer[],
    events: JSON.parse(m.events) as unknown[],
    startedAt: m.startedAt,
    updatedAt: m.updatedAt,
    finishedAt: m.finishedAt,
    winnerIndex: m.winnerIndex,
    rev: m.rev,
  };
}

function trainingJson(t: typeof trainings.$inferSelect) {
  return {
    id: t.id,
    playerId: t.playerId,
    mode: t.mode,
    options: JSON.parse(t.options) as unknown,
    events: JSON.parse(t.events) as unknown[],
    startedAt: t.startedAt,
    updatedAt: t.updatedAt,
    finishedAt: t.finishedAt,
    score: t.score,
  };
}

/** The `since` query: a number, or absent. */
function sinceParam(raw: string | undefined): number | undefined {
  if (raw === undefined) return undefined;
  const since = Number(raw);
  if (raw === "" || !Number.isFinite(since)) throw badRequest("since must be a number");
  return since;
}

async function jsonBody(c: { req: { json: () => Promise<unknown> } }): Promise<Body> {
  let v: unknown;
  try {
    v = await c.req.json();
  } catch {
    throw badRequest("invalid JSON body");
  }
  if (!isObject(v)) throw badRequest("body must be an object");
  return v;
}

const isUniqueViolation = (e: unknown) => /UNIQUE constraint failed/.test(String((e as Error)?.message ?? e));

/** Creates a gang with a fresh code, retrying on the rare clash with an existing one. */
function insertGang(db: Db, gangName: string, createdAt: number): string {
  for (;;) {
    const code = randomCode();
    try {
      db.insert(gangs).values({ id: randomUUID(), code, name: gangName, createdAt }).run();
      return code;
    } catch (e) {
      if (!isUniqueViolation(e)) throw e;
    }
  }
}

/** Gives the gang a new random code, retrying on a clash, and returns it. */
function replaceCode(db: Db, gangId: string): string {
  for (;;) {
    const code = randomCode();
    try {
      db.update(gangs).set({ code }).where(eq(gangs.id, gangId)).run();
      return code;
    } catch (e) {
      if (!isUniqueViolation(e)) throw e;
    }
  }
}

/**
 * `demo` marks the instance serving one demo visitor's own database (see demo.ts): the client reads it from /api/health.
 * Pil has no accounts for playing; sign-in (server-kit) is only for the admins (members of the `config.adminGroup` Pocket ID group, see server-kit), who create and manage gangs.
 */
export function createApp(db: Db, config: Config, opts: { now?: () => number; demo?: boolean; heartbeatMs?: number } = {}) {
  const demo = opts.demo === true;
  const live = new LiveBus();
  const now = opts.now ?? Date.now;
  const app = new Hono();
  const api = new Hono<Env>();
  const unknownCodes = createCounter(UNKNOWN_CODE_LIMIT);
  const creations = createRateLimiter(CREATE_GANG_LIMIT);
  const codeChanges = createRateLimiter(CHANGE_CODE_LIMIT);
  const auth = createAuth(db, config, { users, sessions });

  /** Whether the signed-in user is an admin: the suite's admin group (dev mode always); in the demo instance the demo user is, in their own throwaway database. */
  async function isAdmin(c: Context): Promise<boolean> {
    const user = await auth.currentUser(c);
    if (!user) return false;
    return config.authMode === "demo" || (await auth.isAdmin(c, user));
  }
  /** 401 without a signed-in user, 403 for a signed-in user who is not an admin. */
  const requireAdmin: MiddlewareHandler = async (c, next) => {
    if (!(await auth.currentUser(c))) throw new ApiError(401, "sign in required");
    if (!(await isAdmin(c))) throw new ApiError(403, "admin only");
    await next();
  };

  api.onError((err, c) => {
    if (err instanceof ApiError) return c.json({ error: err.message }, err.status);
    if (err instanceof HTTPException) return err.getResponse();
    console.error(err);
    return c.json({ error: "internal error" }, 500);
  });

  api.route("/auth", auth.routes());
  api.use("*", bodyLimit({ maxSize: MAX_BODY_BYTES, onError: (c) => c.json({ error: "body too large" }, 413) }));
  api.get("/health", (c) => c.json({ ok: true, demo }));

  /** Who is signed in and whether they may create and manage gangs. The client reads this on start. */
  api.get("/me", async (c) => {
    const user = await auth.currentUser(c);
    return c.json({ user: user ? { name: user.name, email: user.email } : null, admin: await isAdmin(c), authMode: config.authMode });
  });

  // Creating a gang is for admins: 401 when not signed in, 403 when signed in but not an admin. Joining by code needs no account.
  api.post("/gangs", requireAdmin, async (c) => {
    if (!creations.hit(clientIp(c), now())) throw new ApiError(429, "too many groups created, try again later");
    const gangName = name((await jsonBody(c)).name, "name", MAX_GANG_NAME);
    const code = insertGang(db, gangName, now());
    return c.json({ code, name: gangName, players: [] }, 201);
  });

  // --- admin: all gangs, whatever their code ----------------------------------------------------
  const admin = new Hono<Env>();
  admin.use("*", requireAdmin);

  admin.get("/gangs", (c) => {
    const rows = db.select({
      id: gangs.id,
      name: gangs.name,
      code: gangs.code,
      createdAt: gangs.createdAt,
      players: sql<number>`(select count(*) from players p where p.gang_id = gangs.id)`,
      matches: sql<number>`(select count(*) from matches m where m.gang_id = gangs.id)`,
      lastMatch: sql<number | null>`(select max(m.updated_at) from matches m where m.gang_id = gangs.id)`,
      lastTraining: sql<number | null>`(select max(t.updated_at) from trainings t where t.gang_id = gangs.id)`,
    }).from(gangs).all();
    return c.json(rows
      .map((g) => ({
        id: g.id, name: g.name, code: g.code, createdAt: g.createdAt, players: g.players, matches: g.matches,
        lastActive: Math.max(g.createdAt, g.lastMatch ?? 0, g.lastTraining ?? 0),
      }))
      .sort((a, b) => b.lastActive - a.lastActive || a.name.localeCompare(b.name)));
  });

  const adminGang = (id: string) => {
    const g = db.select().from(gangs).where(eq(gangs.id, id)).get();
    if (!g) throw notFound("unknown group");
    return g;
  };

  admin.patch("/gangs/:id", async (c) => {
    const g = adminGang(c.req.param("id"));
    const gangName = name((await jsonBody(c)).name, "name", MAX_GANG_NAME);
    db.update(gangs).set({ name: gangName }).where(eq(gangs.id, g.id)).run();
    return c.json({ id: g.id, name: gangName, code: g.code });
  });

  admin.post("/gangs/:id/code", (c) => {
    const g = adminGang(c.req.param("id"));
    return c.json({ code: replaceCode(db, g.id) });
  });

  // Foreign keys cascade, but everything is deleted explicitly (children first) so it does not depend on the pragma.
  admin.delete("/gangs/:id", (c) => {
    const g = adminGang(c.req.param("id"));
    db.transaction((tx) => {
      tx.delete(trainings).where(eq(trainings.gangId, g.id)).run();
      tx.delete(matches).where(eq(matches.gangId, g.id)).run();
      tx.delete(players).where(eq(players.gangId, g.id)).run();
      tx.delete(gangs).where(eq(gangs.id, g.id)).run();
    });
    return c.body(null, 204);
  });
  api.route("/admin", admin);

  // Everything under /gangs/:code needs a known code. Misses count against the caller's IP.
  const byCode: MiddlewareHandler<Env> = async (c, next) => {
    const ip = clientIp(c);
    if (unknownCodes.blocked(ip, now())) throw new ApiError(429, "too many unknown codes, try again later");
    const code = normalizeCode(c.req.param("code") ?? "");
    const gang = isCode(code) ? db.select().from(gangs).where(eq(gangs.code, code)).get() : undefined;
    if (!gang) {
      unknownCodes.record(ip, now());
      throw notFound("unknown code");
    }
    c.set("gang", gang);
    await next();
  };
  api.use("/gangs/:code", byCode);
  api.use("/gangs/:code/*", byCode);

  const gangPlayers = (gangId: string) => db.select().from(players).where(eq(players.gangId, gangId)).orderBy(asc(players.createdAt), asc(players.name)).all();
  const gangView = (g: Gang) => ({ code: g.code, name: g.name, players: gangPlayers(g.id).map(playerJson) });

  api.get("/gangs/:code", (c) => c.json(gangView(c.get("gang"))));

  api.patch("/gangs/:code", async (c) => {
    const g = c.get("gang");
    const gangName = name((await jsonBody(c)).name, "name", MAX_GANG_NAME);
    db.update(gangs).set({ name: gangName }).where(eq(gangs.id, g.id)).run();
    return c.json(gangView({ ...g, name: gangName }));
  });

  // Replaces the code: the old one stops working at once (changing and revoking are the same thing).
  api.post("/gangs/:code/code", (c) => {
    const g = c.get("gang");
    if (demo) throw new ApiError(403, "the code of the demo gang can't be changed");
    if (!codeChanges.hit(clientIp(c), now())) throw new ApiError(429, "too many code changes, try again later");
    return c.json({ code: replaceCode(db, g.id) });
  });

  const nameTaken = (gangId: string, n: string, exceptId?: string) =>
    !!db.select({ id: players.id }).from(players)
      .where(and(eq(players.gangId, gangId), sql`lower(${players.name}) = lower(${n})`))
      .all().some((p) => p.id !== exceptId);

  api.post("/gangs/:code/players", async (c) => {
    const g = c.get("gang");
    const playerName = name((await jsonBody(c)).name);
    if (nameTaken(g.id, playerName)) throw conflict("a player with that name already exists");
    const row = { id: randomUUID(), gangId: g.id, name: playerName, createdAt: now(), archived: false };
    try {
      db.insert(players).values(row).run();
    } catch (e) {
      if (isUniqueViolation(e)) throw conflict("a player with that name already exists");
      throw e;
    }
    return c.json(playerJson(row), 201);
  });

  api.patch("/gangs/:code/players/:id", async (c) => {
    const g = c.get("gang");
    const p = db.select().from(players).where(and(eq(players.id, c.req.param("id")), eq(players.gangId, g.id))).get();
    if (!p) throw notFound("unknown player");
    const b = await jsonBody(c);
    const patch: Partial<typeof players.$inferInsert> = {};
    if (b.name !== undefined) patch.name = name(b.name);
    if (b.archived !== undefined) {
      if (typeof b.archived !== "boolean") throw badRequest("archived must be a boolean");
      patch.archived = b.archived;
    }
    if (!Object.keys(patch).length) throw badRequest("nothing to change");
    if (patch.name && nameTaken(g.id, patch.name, p.id)) throw conflict("a player with that name already exists");
    try {
      db.update(players).set(patch).where(eq(players.id, p.id)).run();
    } catch (e) {
      if (isUniqueViolation(e)) throw conflict("a player with that name already exists");
      throw e;
    }
    return c.json(playerJson({ ...p, ...patch }));
  });

  api.get("/gangs/:code/matches", (c) => {
    const g = c.get("gang");
    const since = sinceParam(c.req.query("since"));
    const rows = db.select().from(matches)
      .where(since === undefined ? eq(matches.gangId, g.id) : and(eq(matches.gangId, g.id), gt(matches.updatedAt, since)))
      .orderBy(sql`${matches.updatedAt} desc`, sql`${matches.startedAt} desc`).all();
    return c.json(rows.map(matchJson));
  });

  const gangMatch = (gangId: string, id: string) => {
    const m = isUuid(id) ? db.select().from(matches).where(eq(matches.id, id)).get() : undefined;
    if (!m || m.gangId !== gangId) throw notFound("unknown match");
    return m;
  };

  api.get("/gangs/:code/matches/:id", (c) => c.json(matchJson(gangMatch(c.get("gang").id, c.req.param("id")))));

  /**
   * Server-Sent Events for phones following a match: the match now, then again after every change, how many
   * phones follow it and which players they belong to, and `deleted` when it is cancelled.
   */
  api.get("/gangs/:code/matches/:id/live", (c) => {
    const g = c.get("gang");
    const m = gangMatch(g.id, c.req.param("id"));
    // `?player=` is who this phone says it is: a saved player of the gang, or nobody. Not checked beyond that,
    // since anyone with the code may play; it only drives the "on a phone" mark.
    const asked = c.req.query("player");
    const player = asked && gangPlayers(g.id).some((p) => p.id === asked) ? asked : null;
    const heartbeatMs = opts.heartbeatMs ?? LIVE_HEARTBEAT_MS;
    c.header("X-Accel-Buffering", "no");
    return streamSSE(c, async (stream) => {
      let ended!: () => void;
      const done = new Promise<void>((r) => (ended = r));
      const send = (msg: unknown) => { stream.writeSSE({ data: JSON.stringify(msg) }).catch(() => ended()); };
      stream.onAbort(() => ended());
      // The match as it is now, then the subscription (whose follower count reaches everyone, this phone too).
      // Nothing awaits in between, so no change can slip past.
      const current = db.select().from(matches).where(eq(matches.id, m.id)).get();
      if (current) send({ type: "match", match: matchJson(current), ...live.presence(m.id, { player }) });
      else send({ type: "deleted" });
      const off = live.subscribe(m.id, player, (msg) => { send(msg); if (msg.type === "deleted") ended(); });
      try {
        while (!stream.aborted && !stream.closed) {
          let timer: ReturnType<typeof setTimeout> | undefined;
          const tick = new Promise<"tick">((r) => (timer = setTimeout(() => r("tick"), heartbeatMs)));
          const res = await Promise.race([tick, done]);
          clearTimeout(timer);
          if (res !== "tick") break;
          await stream.write(": ping\n\n");
        }
      } finally {
        off();
      }
    });
  });

  api.put("/gangs/:code/matches/:id", async (c) => {
    const g = c.get("gang");
    const id = c.req.param("id");
    if (!isUuid(id)) throw badRequest("match id must be a uuid");
    const body = await jsonBody(c);
    const input = parseMatch(body);
    const baseRev = body.baseRev;
    if (baseRev !== undefined && !(Number.isInteger(baseRev) && (baseRev as number) >= 0)) throw badRequest("baseRev must be a whole number");

    const known = new Set(gangPlayers(g.id).map((p) => p.id));
    for (const p of input.players) if ("playerId" in p && !known.has(p.playerId)) throw badRequest("player does not belong to this group");

    let matchWinner: number | undefined;
    let finished: boolean;
    try {
      const state = input.game === "cricket"
        ? replayCricket({ id, legsToWin: input.legsToWin, players: input.players, events: input.events })
        : replayX01({ id, game: input.game, out: input.out, legsToWin: input.legsToWin, players: input.players, events: input.events });
      ({ matchWinner, finished } = state);
    } catch (e) {
      throw badRequest(e instanceof Error ? e.message : "invalid events");
    }

    const existing = db.select().from(matches).where(eq(matches.id, id)).get();
    if (existing && existing.gangId !== g.id) throw notFound("unknown match");
    const events = JSON.stringify(input.events);
    // Nothing new (a retry, or a phone echoing what it was sent): answer with the stored copy, whatever baseRev says.
    if (existing && existing.events === events) return c.json(matchJson(existing));
    // A phone that saw an older revision than the stored one would overwrite darts it never saw: it gets the
    // current match back and adopts it. Clients that send no baseRev keep the old last-write-wins.
    if (existing && baseRev !== undefined && baseRev !== existing.rev) return c.json({ error: "the match has changed", match: matchJson(existing) }, 409);
    const t = now();
    const row = {
      id,
      gangId: g.id,
      rev: (existing?.rev ?? -1) + 1,
      game: input.game,
      out: input.out,
      legsToWin: input.legsToWin,
      players: JSON.stringify(input.players),
      events,
      startedAt: input.startedAt,
      updatedAt: t,
      finishedAt: finished ? (existing?.finishedAt ?? t) : null,
      winnerIndex: finished ? (matchWinner ?? null) : null,
    };
    db.insert(matches).values(row).onConflictDoUpdate({ target: matches.id, set: { ...row, id: undefined, gangId: undefined } }).run();
    const json = matchJson(row);
    live.emit(id, { type: "match", match: json, ...live.presence(id) });
    return c.json(json);
  });

  api.delete("/gangs/:code/matches/:id", (c) => {
    const g = c.get("gang");
    const res = db.delete(matches).where(and(eq(matches.id, c.req.param("id")), eq(matches.gangId, g.id))).run();
    if (!res.changes) throw notFound("unknown match");
    live.emit(c.req.param("id"), { type: "deleted" });
    return c.body(null, 204);
  });

  api.get("/gangs/:code/trainings", (c) => {
    const g = c.get("gang");
    const since = sinceParam(c.req.query("since"));
    const rows = db.select().from(trainings)
      .where(since === undefined ? eq(trainings.gangId, g.id) : and(eq(trainings.gangId, g.id), gt(trainings.updatedAt, since)))
      .orderBy(sql`${trainings.updatedAt} desc`, sql`${trainings.startedAt} desc`).all();
    return c.json(rows.map(trainingJson));
  });

  // The server replays the events: finishedAt and score are derived, never taken from the client.
  api.put("/gangs/:code/trainings/:id", async (c) => {
    const g = c.get("gang");
    const id = c.req.param("id");
    if (!isUuid(id)) throw badRequest("training id must be a uuid");
    const input = parseTraining(await jsonBody(c));
    if (!gangPlayers(g.id).some((p) => p.id === input.playerId)) throw badRequest("player does not belong to this group");

    let state;
    try {
      state = playTraining(trainingConfig(input.mode, input.options, id), input.events);
    } catch (e) {
      throw badRequest(e instanceof Error ? e.message : "invalid events");
    }

    const existing = db.select().from(trainings).where(eq(trainings.id, id)).get();
    if (existing && existing.gangId !== g.id) throw notFound("unknown training");
    const t = now();
    const row = {
      id,
      gangId: g.id,
      playerId: input.playerId,
      mode: input.mode,
      options: JSON.stringify(input.options),
      events: JSON.stringify(input.events),
      startedAt: input.startedAt,
      updatedAt: t,
      finishedAt: state.finished ? (existing?.finishedAt ?? t) : null,
      score: state.finished ? state.score : null,
    };
    db.insert(trainings).values(row).onConflictDoUpdate({ target: trainings.id, set: { ...row, id: undefined, gangId: undefined } }).run();
    return c.json(trainingJson(row));
  });

  api.delete("/gangs/:code/trainings/:id", (c) => {
    const g = c.get("gang");
    const res = db.delete(trainings).where(and(eq(trainings.id, c.req.param("id")), eq(trainings.gangId, g.id))).run();
    if (!res.changes) throw notFound("unknown training");
    return c.body(null, 204);
  });

  app.route("/api", api);
  return app;
}
