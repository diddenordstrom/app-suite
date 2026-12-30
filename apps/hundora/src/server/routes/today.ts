/** The day's goal and the clock (today.ts). Nobody but the reader gets any of it. */
import { Hono } from "hono";
import { eq } from "drizzle-orm";
import type { Db } from "../db";
import { dayGoals } from "../db/schema";
import { arr, badRequest, idParam, int, oneOf, readBody, type Body } from "../http";
import type { ListeningService } from "../listening";
import { addTime, changeTime, dayOf, dropSitting, endSitting, pauseSitting, removeTime, ringWhen, setGoal, shift, startSitting, todayOf, undoSitting } from "../today";
import { me, today, type AppEnv } from "../viewer";
import { DAY_GOAL_MAX } from "../../shared/api";
import { readPage } from "./reading";

function readDay(v: unknown): string {
  if (typeof v !== "string" || !/^\d{4}-\d\d-\d\d$/.test(v) || Number.isNaN(Date.parse(v)) || shift(v, 0) !== v) throw badRequest("day is a date");
  if (v > today()) throw badRequest("that day hasn't been yet");
  if (v < "2000-01-01") throw badRequest("too long ago");
  return v;
}
function readTime(b: Body) {
  const minutes = int(b.minutes, "minutes", 1);
  if (minutes > 24 * 60) throw badRequest("a day has 24 hours");
  return { minutes, bookId: b.bookId == null ? null : int(b.bookId, "bookId", 1) };
}

export function todayRoutes(db: Db, listening: ListeningService) {
  const app = new Hono<AppEnv>();
  app.get("/today", (c) => c.json(todayOf(db, me(c).id)));

  app.put("/today/goal", async (c) => {
    const readerId = me(c).id;
    const b = await readBody(c);
    const minutes = int(b.minutes, "minutes", 1);
    if (minutes > DAY_GOAL_MAX) throw badRequest(`minutes is at most ${DAY_GOAL_MAX}`);
    const days = [...new Set(arr(b.days, "days", 7).map((d) => int(d, "days", 0)))].sort();
    if (!days.length || days.some((d) => d > 6)) throw badRequest("days are 0 to 6, and one at least");
    setGoal(db, readerId, { minutes, days, listens: b.listens !== false });
    return c.json({ ok: true });
  });
  /** What has been read stays, and so do the days in a row. */
  app.delete("/today/goal", (c) => { db.delete(dayGoals).where(eq(dayGoals.readerId, me(c).id)).run(); return c.json({ ok: true }); });

  app.post("/sitting", async (c) => { startSitting(db, me(c).id, int((await readBody(c)).bookId, "bookId", 1)); return c.json({ ok: true }); });
  app.post("/sitting/pause", (c) => { pauseSitting(db, me(c).id); return c.json({ ok: true }); });
  app.post("/sitting/ring", async (c) => {
    const b = await readBody(c);
    const minutes = b.what === "timer" ? int(b.minutes, "minutes", 1) : 0;
    if (minutes > DAY_GOAL_MAX) throw badRequest(`minutes is at most ${DAY_GOAL_MAX}`);
    ringWhen(db, me(c).id, b.what == null ? null : oneOf(b.what, "what", ["goal", "timer"] as const) === "goal" ? "goal" : { minutes });
    return c.json({ ok: true });
  });
  app.delete("/sitting", (c) => { dropSitting(db, me(c).id); return c.json({ ok: true }); });
  app.post("/sitting/end", async (c) => {
    const readerId = me(c).id;
    const b = await readBody(c);
    const minutes = b.minutes == null ? null : int(b.minutes, "minutes", 1);
    if (minutes !== null && minutes > 24 * 60) throw badRequest("a day has 24 hours");
    const { over, bookId, back } = endSitting(db, readerId, minutes, b.page != null ? readPage(b) : b.pos != null ? { pos: int(b.pos, "pos", 0) } : null);
    if (back && bookId !== null) listening.letGo(readerId, bookId);
    return c.json({ over, bookId });
  });
  app.post("/sitting/:id/undo", (c) => { undoSitting(db, me(c).id, idParam(c, "id")); return c.json({ ok: true }); });

  /** What was read without the phone, and what the clock got wrong. */
  app.get("/times/:day", (c) => c.json(dayOf(db, me(c).id, readDay(c.req.param("day")))));
  app.post("/times", async (c) => { 
    const b = await readBody(c);
    const time = readTime(b);
    const { id, over, back } = addTime(db, me(c).id, readDay(b.day), time, b.page == null ? null : readPage(b));
    if (back) listening.letGo(me(c).id, time.bookId!);
    return c.json({ id, over });
  });
  app.patch("/times/:id", async (c) => { changeTime(db, me(c).id, idParam(c, "id"), readTime(await readBody(c))); return c.json({ ok: true }); });
  app.delete("/times/:id", (c) => { removeTime(db, me(c).id, idParam(c, "id")); return c.json({ ok: true }); });
  return app;
}
