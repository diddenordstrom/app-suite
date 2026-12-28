import { randomBytes, randomInt, randomUUID } from "node:crypto";
import { asc, eq, lte } from "drizzle-orm";
import { Hono } from "hono";
import { bodyLimit } from "hono/body-limit";
import { HTTPException } from "hono/http-exception";
import { clientIp, createRateLimiter } from "@homelab/server-kit";
import { MAX_NAME, MAX_OWES, MAX_PRICE, MAX_WISH, MAX_WISHES, type ErrorCode, type Slip, type TomteView } from "../shared/api";
import { draw, MAX_PEOPLE, MIN_PEOPLE, repair, type Draw } from "../shared/draw";
import type { Db } from "./db";
import { draws, people } from "./db/schema";

const DAY = 24 * 60 * 60_000;
/** Everything goes this long after the gifts are exchanged, or after the draw when there is no date. */
export const KEEP_AFTER_DATE = 30 * DAY;
export const KEEP_WITHOUT_DATE = 60 * DAY;
export const CREATE_LIMIT = { max: 20, windowMs: 60 * 60_000 };
const TOKEN = /^[\w-]{22}$/;
/** A page that can stand on the home screen: a slip or a tomte's list. */
const START = /^\/[lt]\/[\w-]{22}$/;

type Person = typeof people.$inferSelect;
type Body = Record<string, unknown>;

class Refused extends Error {
  constructor(readonly code: ErrorCode, readonly status: 400 | 404 | 409 | 429) { super(code); }
}
const invalid = () => new Refused("invalid", 400);

const token = () => randomBytes(16).toString("base64url");
/** Chance that nobody can guess at. */
const random = () => randomInt(2 ** 32) / 2 ** 32;

function text(v: unknown, max: number): string {
  if (typeof v !== "string") throw invalid();
  const s = v.replace(/\s+/g, " ").trim();
  if (!s || s.length > max) throw invalid();
  return s;
}
const optional = (v: unknown, max: number) => (v === null || v === undefined || v === "" ? null : text(v, max));

function day(v: unknown, now: number): { date: string; at: number } | null {
  if (v === null || v === undefined || v === "") return null;
  const at = typeof v === "string" && /^\d{4}-\d{2}-\d{2}$/.test(v) ? Date.parse(`${v}T00:00:00Z`) : NaN;
  if (Number.isNaN(at) || new Date(at).toISOString().slice(0, 10) !== v || at < now - 2 * DAY || at > now + 366 * DAY) throw invalid();
  return { date: v, at };
}

const same = (a: string, b: string) => a.toLocaleLowerCase("sv") === b.toLocaleLowerCase("sv");

/** Deletes the draws whose time is up. */
export function sweep(db: Db, now: number) {
  db.delete(draws).where(lte(draws.expiresAt, now)).run();
}

export function createApp(db: Db, now: () => number = Date.now) {
  const app = new Hono();
  const api = new Hono();
  const creations = createRateLimiter(CREATE_LIMIT);

  // The address is the key, so it goes to no other site and into no search engine.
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
  api.use("*", bodyLimit({ maxSize: 32 * 1024 }));
  api.use("*", async (c, next) => { await next(); c.res.headers.set("Cache-Control", "no-store"); });

  const body = async (c: { req: { json: () => Promise<unknown> } }): Promise<Body> => {
    const v = await c.req.json().catch(() => null);
    if (!v || typeof v !== "object" || Array.isArray(v)) throw invalid();
    return v as Body;
  };

  const everyone = (drawId: string) => db.select().from(people).where(eq(people.drawId, drawId)).orderBy(asc(people.position)).all();
  const theDraw = (t: string) => {
    const d = TOKEN.test(t) ? db.select().from(draws).where(eq(draws.token, t)).get() : undefined;
    if (!d || d.expiresAt <= now()) throw new Refused("gone", 404);
    return d;
  };
  const thePerson = (t: string) => {
    const p = TOKEN.test(t) ? db.select().from(people).where(eq(people.token, t)).get() : undefined;
    const d = p && db.select().from(draws).where(eq(draws.id, p.drawId)).get();
    if (!p || !d || d.expiresAt <= now()) throw new Refused("gone", 404);
    return { p, d };
  };

  api.get("/health", (c) => c.json({ ok: true }));

  /** So that a shortcut on the home screen opens the page it was made from. */
  api.get("/manifest", (c) => {
    const start = c.req.query("start") ?? "/";
    if (start !== "/" && !START.test(start)) throw invalid();
    return c.json({
      name: "Klapp", short_name: "Klapp", id: start, start_url: start, scope: "/", display: "standalone",
      background_color: "#fbf7f2", theme_color: "#fbf7f2",
      icons: [{ src: "/icon-192.png", sizes: "192x192", type: "image/png" }, { src: "/icon-512.png", sizes: "512x512", type: "image/png", purpose: "any maskable" }],
    }, 200, { "Content-Type": "application/manifest+json" });
  });

  // --- the tomte -------------------------------------------------------------------------------
  api.post("/draws", async (c) => {
    const b = await body(c), t = now();
    if (!Array.isArray(b.names) || !Array.isArray(b.rules)) throw invalid();
    if (b.names.length < MIN_PEOPLE) throw new Refused("few", 400);
    if (b.names.length > MAX_PEOPLE) throw new Refused("many", 400);
    const names = b.names.map((n) => text(n, MAX_NAME));
    if (names.some((n, i) => names.findIndex((m) => same(m, n)) !== i)) throw new Refused("duplicate", 400);
    const place = (v: unknown) => { if (!Number.isInteger(v) || (v as number) < 0 || (v as number) >= names.length) throw invalid(); return v as number; };
    const tomte = b.tomte === null || b.tomte === undefined ? null : place(b.tomte);
    const ids = names.map(() => randomUUID() as string);
    if (b.rules.length > 200) throw invalid();
    const rules = b.rules.map((set) => {
      if (!Array.isArray(set)) throw invalid();
      const s = [...new Set(set.map(place))];
      if (s.length < 2) throw invalid();
      return s.map((i) => ids[i]);
    });
    const when = day(b.date, t), price = optional(b.price, MAX_PRICE);
    const drawn = draw(ids, rules, random);
    if (!drawn) throw new Refused("impossible", 409);
    if (!creations.hit(clientIp(c), t)) throw new Refused("limited", 429);

    const d = { id: randomUUID(), token: token(), rules, date: when?.date ?? null, price, createdAt: t, expiresAt: when ? Math.max(when.at, t) + KEEP_AFTER_DATE : t + KEEP_WITHOUT_DATE };
    db.transaction((tx) => {
      tx.insert(draws).values(d).run();
      tx.insert(people).values(ids.map((id, i) => ({ id, drawId: d.id, token: token(), name: names[i], position: i, isTomte: i === tomte, recipientId: drawn.get(id)!, wishes: [] }))).run();
    });
    return c.json({ token: d.token }, 201);
  });

  api.get("/draws/:token", (c) => {
    const d = theDraw(c.req.param("token"));
    return c.json({ people: everyone(d.id).map((p) => ({ id: p.id, name: p.name, token: p.token, opened: p.openedAt !== null, tomte: p.isTomte })) } satisfies TomteView);
  });

  /** The slips that change when the draw is repaired for `ids`, and the draw itself. */
  function repaired(before: Person[], ids: string[], rules: string[][]): { after: Draw; changed: Person[] } {
    const current: Draw = new Map(before.map((p) => [p.id, p.recipientId]));
    const after = repair(ids, rules, current, new Set(before.filter((p) => p.bought).map((p) => p.id)), random);
    if (!after) throw new Refused("impossible", 409);
    return { after, changed: before.filter((p) => after.has(p.id) && after.get(p.id) !== p.recipientId) };
  }
  /** A changed slip is closed again. What is owed stays, for the money was spent whoever the gift is for. */
  const newSlip = (to: string, gone: string | null) => ({ recipientId: to, sealed: true, bought: false, gone });

  // Both take `dry`: how many slips would change, without changing any.
  api.post("/draws/:token/people", async (c) => {
    const b = await body(c), d = theDraw(c.req.param("token")), all = everyone(d.id);
    if (all.length >= MAX_PEOPLE) throw new Refused("many", 409);
    const known = new Set(all.map((p) => p.id));
    if (!Array.isArray(b.apart) || !b.apart.every((id): id is string => typeof id === "string" && known.has(id))) throw invalid();
    const id = randomUUID() as string, rules = [...d.rules, ...[...new Set(b.apart)].map((other) => [id, other])];
    const { after, changed } = repaired(all, [...all.map((p) => p.id), id], rules);
    if (b.dry === true) return c.json({ changes: changed.length });
    const name = text(b.name, MAX_NAME);
    if (all.some((p) => same(p.name, name))) throw new Refused("duplicate", 409);
    db.transaction((tx) => {
      tx.update(draws).set({ rules }).where(eq(draws.id, d.id)).run();
      tx.insert(people).values({ id, drawId: d.id, token: token(), name, position: all[all.length - 1].position + 1, recipientId: after.get(id)!, wishes: [] }).run();
      for (const p of changed) tx.update(people).set(newSlip(after.get(p.id)!, null)).where(eq(people.id, p.id)).run();
    });
    return c.json({ changes: changed.length, id });
  });

  api.post("/draws/:token/people/:id/leave", async (c) => {
    const b = await body(c), d = theDraw(c.req.param("token")), all = everyone(d.id);
    const who = all.find((p) => p.id === c.req.param("id"));
    if (!who) throw new Refused("gone", 404);
    if (all.length <= MIN_PEOPLE) throw new Refused("few", 409);
    const left = all.filter((p) => p !== who);
    const rules = d.rules.map((set) => set.filter((id) => id !== who.id)).filter((set) => set.length > 1);
    const { after, changed } = repaired(left, left.map((p) => p.id), rules);
    if (b.dry !== true) db.transaction((tx) => {
      tx.update(draws).set({ rules }).where(eq(draws.id, d.id)).run();
      for (const p of changed) tx.update(people).set(newSlip(after.get(p.id)!, p.recipientId === who.id ? who.name : null)).where(eq(people.id, p.id)).run();
      tx.delete(people).where(eq(people.id, who.id)).run();
    });
    return c.json({ changes: changed.length });
  });

  // --- a slip ----------------------------------------------------------------------------------
  function slip(t: string): Slip {
    const { p, d } = thePerson(t);
    const own = { name: p.name, wishes: p.wishes, date: d.date, price: d.price };
    if (p.sealed) return { ...own, sealed: true, again: p.openedAt !== null, gone: p.gone };
    const all = everyone(d.id), to = all.find((q) => q.id === p.recipientId)!;
    return {
      ...own, sealed: false, to: { name: to.name, wishes: to.wishes }, bought: p.bought,
      helper: p.helperName === null ? null : { name: p.helperName, owes: p.owes, paid: p.paid },
      owed: all.filter((q) => q.helperId === p.id && q.owes !== null && !q.paid).map((q) => ({ name: q.name, owes: q.owes! })),
      helpers: all.filter((q) => q.id !== p.id && q.id !== to.id).map((q) => ({ id: q.id, name: q.name })),
    };
  }

  // Reading never opens it: chat apps fetch the links that are sent in them.
  api.get("/slips/:token", (c) => c.json(slip(c.req.param("token"))));

  api.post("/slips/:token/open", (c) => {
    const { p } = thePerson(c.req.param("token"));
    if (p.sealed) db.update(people).set({ sealed: false, gone: null, openedAt: p.openedAt ?? now() }).where(eq(people.id, p.id)).run();
    return c.json(slip(p.token));
  });

  api.put("/slips/:token/wishes", async (c) => {
    const b = await body(c), { p } = thePerson(c.req.param("token"));
    if (!Array.isArray(b.wishes) || b.wishes.length > MAX_WISHES) throw invalid();
    const wishes = b.wishes.filter((w) => typeof w !== "string" || w.trim()).map((w) => text(w, MAX_WISH));
    db.update(people).set({ wishes }).where(eq(people.id, p.id)).run();
    return c.json(slip(p.token));
  });

  /** The slip may have changed while the page was open; then it has to be opened before it is bought for. */
  const opened = (t: string) => {
    const { p } = thePerson(t);
    if (p.sealed) throw new Refused("changed", 409);
    return p;
  };

  api.put("/slips/:token/bought", async (c) => {
    const b = await body(c), p = opened(c.req.param("token"));
    if (typeof b.bought !== "boolean") throw invalid();
    db.update(people).set(b.bought ? { bought: true } : { bought: false, helperId: null, helperName: null, owes: null, paid: false }).where(eq(people.id, p.id)).run();
    return c.json(slip(p.token));
  });

  /** Someone else bought it: one of the others by `id`, or anyone by `name`. */
  api.put("/slips/:token/helper", async (c) => {
    const b = await body(c), p = opened(c.req.param("token"));
    const owes = b.owes === null || b.owes === undefined ? null : b.owes;
    if (owes !== null && (!Number.isInteger(owes) || (owes as number) < 1 || (owes as number) > MAX_OWES)) throw invalid();
    let helper: { helperId: string | null; helperName: string };
    if (b.id !== undefined && b.id !== null) {
      // Never the one who gets the gift: their own slip would tell them who gives to them.
      const q = everyone(p.drawId).find((x) => x.id === b.id && x.id !== p.id && x.id !== p.recipientId);
      if (!q) throw invalid();
      helper = { helperId: q.id, helperName: q.name };
    } else helper = { helperId: null, helperName: text(b.name, MAX_NAME) };
    db.update(people).set({ bought: true, ...helper, owes: owes as number | null, paid: false }).where(eq(people.id, p.id)).run();
    return c.json(slip(p.token));
  });

  api.post("/slips/:token/paid", (c) => {
    const p = opened(c.req.param("token"));
    db.update(people).set({ paid: true }).where(eq(people.id, p.id)).run();
    return c.json(slip(p.token));
  });

  api.all("*", (c) => c.json({ error: "gone" satisfies ErrorCode }, 404));
  app.route("/api", api);
  return app;
}
