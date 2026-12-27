import type { AuthEnv, Push } from "@homelab/server-kit";
import { and, count, eq, lte, min } from "drizzle-orm";
import { Hono } from "hono";
import { MAX_STEPS } from "../shared/api";
import type { Db } from "./db";
import { recipes, timers } from "./db/schema";
import { ApiError, bad } from "./http";
import { readId, readObject } from "./input";

const DAY_MS = 24 * 3600_000;
const MAX_TIMERS = 20;
/** A timer that ran out longer ago than this, while the server was down, is of no use any more. */
const TOO_LATE_MS = 15 * 60_000;

/** A web app that is put away gets no time to ring, so the server tells the phone when a timer runs out. Kept in the database, so that a deploy doesn't lose one. */
export function createTimers(db: Db, push: Push) {
  let next: ReturnType<typeof setTimeout> | undefined;
  /** Waits for the one that is first to run out. */
  function wait(): void {
    clearTimeout(next);
    const at = db.select({ at: min(timers.endsAt) }).from(timers).get()?.at;
    if (at == null) return;
    next = setTimeout(() => void ring(), Math.max(0, at - Date.now()));
    // The web server is what keeps the process going, not a timer.
    next.unref();
  }
  async function ring(): Promise<void> {
    const now = Date.now();
    // Taken away first: a timer rings once, also when a phone can't be reached.
    const over = db.delete(timers).where(lte(timers.endsAt, now)).returning().all().filter((x) => now - x.endsAt < TOO_LATE_MS);
    wait();
    await Promise.all(over.map(async (x) => {
      const title = db.select({ title: recipes.title }).from(recipes).where(eq(recipes.id, x.recipeId)).get()?.title ?? "";
      await push.sendTo(x.userId, (lang) => ({ title: lang === "en" ? `Step ${x.step + 1}: time's up` : `Steg ${x.step + 1}: tiden är ute`, body: title, url: `/recept/${x.recipeId}?laga=1`, tag: `timer-${x.id}-${x.endsAt}`, urgentFor: TOO_LATE_MS / 1000 }));
    })).catch((e: unknown) => console.warn(`timer: ${(e as Error).message}`));
  }

  function routes() {
    const r = new Hono<AuthEnv>();
    const readKey = (v: string) => { if (!/^[\d:]{1,40}$/.test(v)) throw bad("not a timer"); return v; };
    r.put("/timers/:id", async (c) => {
      const b = readObject(await c.req.json().catch(() => null)), userId = c.get("user").id, id = readKey(c.req.param("id"));
      const { step, left } = b, recipeId = readId(b.recipe, "recipe");
      if (!Number.isInteger(step) || (step as number) < 0 || (step as number) >= MAX_STEPS) throw bad("step must be a step");
      // How long is left and not when: the clock of the phone may be wrong.
      if (typeof left !== "number" || !(left > 0 && left <= DAY_MS)) throw bad("left must be milliseconds, at most a day");
      if (!db.select().from(recipes).where(eq(recipes.id, recipeId)).get()) throw new ApiError(404, "there is no such recipe");
      const row = { recipeId, step: step as number, endsAt: Date.now() + Math.round(left) };
      const known = db.select().from(timers).where(and(eq(timers.userId, userId), eq(timers.id, id))).get();
      if (!known && db.select({ n: count() }).from(timers).where(eq(timers.userId, userId)).get()!.n >= MAX_TIMERS) throw new ApiError(409, "too many timers");
      db.insert(timers).values({ userId, id, ...row }).onConflictDoUpdate({ target: [timers.userId, timers.id], set: row }).run();
      wait();
      return c.json({ ok: true });
    });
    r.delete("/timers/:id", (c) => {
      db.delete(timers).where(and(eq(timers.userId, c.get("user").id), eq(timers.id, readKey(c.req.param("id"))))).run();
      wait();
      return c.json({ ok: true });
    });
    return r;
  }
  wait();
  return { routes };
}
