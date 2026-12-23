import { and, eq, gte, inArray, isNull, lte } from "drizzle-orm";
import type { Db } from "../db";
import * as t from "../db/schema";
import * as repo from "../repo";
import { validAway } from "../../shared/away";
import { addDays, type ISODate } from "../../shared/dates";
import { PAUSE, PAUSE_ACTIONS, PAUSE_REASONS, newPause, pauseKind, pauseOn, pauseSkip, pauseTo, pausesType, type PauseAction, type PauseReason } from "../../shared/pause";
import { PAIN_AREAS, type WorkoutType } from "../../shared/types";
import { ctxFor } from "../analysis";
import { easeWeek, keepWeek, undoEase } from "../back";
import { BadRequest, body, idParam, num, oneOf, optStr, router } from "./util";

/*
 * Known absence (docs/decisions/fartlek-life-calendar.md): periods of days marked in advance. The skeleton and the next
 * "Skapa block" read them at once; blocks already made keep their sessions until they are re-planned.
 */

/** Enough for a year of holidays, trips and heavy weeks. */
export const MAX_AWAY = 100;
/** A period is at most this many days: longer is a break, not an absence. */
export const MAX_AWAY_DAYS = 92;

export function awayRoutes(db: Db) {
  const r = router();
  const uid = (c: { get: (k: "user") => { id: number } }) => c.get("user").id;

  r.get("/away", (c) => c.json(repo.listAway(db, uid(c))));

  r.post("/away", async (c) => {
    const b = await body(c);
    const p = { from: b.from, to: b.to, kind: b.kind, runs: b.kind === "easy" && b.runs != null ? b.runs : null };
    if (!validAway(p as never)) throw new BadRequest("from, to (from <= to), kind (off, easy, nolong) and runs (0–7) must be valid");
    const v = p as { from: string; to: string; kind: string; runs: number | null };
    if ((Date.parse(v.to) - Date.parse(v.from)) / 86400000 + 1 > MAX_AWAY_DAYS) throw new BadRequest(`at most ${MAX_AWAY_DAYS} days`);
    const label = optStr(b.label, "label", 40);
    if (repo.listAway(db, uid(c)).length >= MAX_AWAY) throw new BadRequest(`at most ${MAX_AWAY} periods`);
    const row = db.insert(t.awayPeriods).values({ userId: uid(c), fromDate: v.from, toDate: v.to, kind: v.kind, runs: v.runs, label })
      .returning({ id: t.awayPeriods.id }).get();
    return c.json({ id: row.id }, 201);
  });

  /*
   * Sick mode (docs/decisions/fartlek-sick-mode.md): a pause from today, its sessions skipped as `sick` (or `injury`) so nothing
   * is caught up. Picking again while paused changes the reason and keeps the longer end. An injury names its area (`label`).
   */
  r.post("/pause", async (c) => {
    const b = await body(c);
    const reason = oneOf(b.reason, PAUSE_REASONS, "reason");
    const label = reason === "injury" ? oneOf(b.area, PAIN_AREAS, "area") : null;
    const ctx = ctxFor(db, uid(c));
    const today = ctx.today;
    const now = pauseOn(repo.listAway(db, ctx.userId), today);
    const fresh = newPause(reason, today);
    const { kind, runs } = pauseKind(reason);
    db.transaction((tx) => {
      // Ill again in the week back: the plan's own sizes return first, so the next week back isn't 70 % of 70 %.
      undoEase(tx, ctx, { answer: "kept" });
      if (now) {
        const to = fresh.to > now.to ? fresh.to : now.to;
        tx.update(t.awayPeriods).set({ toDate: to, kind, runs, reason, label }).where(and(eq(t.awayPeriods.userId, ctx.userId), eq(t.awayPeriods.id, now.id!))).run();
        skipDays(tx, ctx.userId, reason, today, to);
      } else {
        if (repo.listAway(db, ctx.userId).length >= MAX_AWAY) throw new BadRequest(`at most ${MAX_AWAY} periods`);
        tx.insert(t.awayPeriods).values({ userId: ctx.userId, fromDate: fresh.from, toDate: fresh.to, kind, runs, label, reason }).run();
        skipDays(tx, ctx.userId, reason, today, fresh.to);
      }
    });
    return c.json({ ok: true });
  });

  /** An answer on Idag while paused: still ill, fever-free today, or back now. */
  r.post("/pause/answer", async (c) => {
    const b = await body(c);
    const action = oneOf(b.action, PAUSE_ACTIONS, "action") as PauseAction;
    const ctx = ctxFor(db, uid(c));
    const today = ctx.today;
    const p = pauseOn(repo.listAway(db, ctx.userId), today);
    if (!p) throw new BadRequest("no pause today");
    const to = pauseTo(p, action, today);
    const where = and(eq(t.awayPeriods.userId, ctx.userId), eq(t.awayPeriods.id, p.id!));
    db.transaction((tx) => {
      if (to == null) tx.delete(t.awayPeriods).where(where).run();
      else tx.update(t.awayPeriods).set({ toDate: to }).where(where).run();
      if (to != null && to > p.to) skipDays(tx, ctx.userId, p.reason, today, to);
      // Days the pause no longer covers get their sessions back, from today on (the days before stay as they were).
      const back = to == null || to < today ? today : addDays(to, 1);
      if (back <= p.to) restoreDays(tx, ctx.userId, back, p.to);
      // The pain that started an injury pause has been answered: the offer waits for pain logged after today.
      if (p.reason === "injury") dismissOffer(tx, ctx.userId, today);
    });
    return c.json({ ok: true, to });
  });

  /*
   * An injury's pain today, as one of the five words (0 is "no pain") (their levels): it goes to the pain log for the injury's area, replacing
   * today's answer, and keeps the pause on at least `stillDays` more days, since only the test jog ends it.
   */
  r.post("/pause/pain", async (c) => {
    const b = await body(c);
    const level = Math.round(num(b.level, "level", 0, 10));
    const ctx = ctxFor(db, uid(c));
    const today = ctx.today;
    const p = pauseOn(repo.listAway(db, ctx.userId), today);
    if (!p || p.reason !== "injury" || !p.label) throw new BadRequest("no injury pause today");
    const area = p.label;
    const want = addDays(today, PAUSE.stillDays.injury - 1);
    const cap = addDays(p.from, PAUSE.maxDays - 1);
    const to = want > p.to ? (want < cap ? want : cap) : p.to;
    db.transaction((tx) => {
      tx.delete(t.painEntries).where(and(eq(t.painEntries.userId, ctx.userId), eq(t.painEntries.date, today), eq(t.painEntries.area, area), isNull(t.painEntries.activityId))).run();
      tx.insert(t.painEntries).values({ userId: ctx.userId, date: today, activityId: null, area, level, note: null }).run();
      if (to > p.to) {
        tx.update(t.awayPeriods).set({ toDate: to }).where(and(eq(t.awayPeriods.userId, ctx.userId), eq(t.awayPeriods.id, p.id!))).run();
        skipDays(tx, ctx.userId, p.reason, today, to);
      }
    });
    return c.json({ ok: true, to });
  });

  /** The first week back at 70 % (docs/decisions/fartlek-sick-mode.md): write what Idag showed, keep the plan, or undo. */
  r.post("/pause/back", async (c) => {
    const b = await body(c);
    const action = oneOf(b.action, ["ease", "keep", "undo"] as const, "action");
    const ctx = ctxFor(db, uid(c));
    if (action === "ease" && !easeWeek(ctx, b.stamp)) return c.json({ error: "the plan changed since it was shown", conflict: "changed" }, 409);
    if (action === "keep") keepWeek(ctx);
    if (action === "undo") db.transaction((tx) => undoEase(tx, ctx));
    return c.json({ ok: true });
  });

  /** "Det är inget" on the injury offer: it stays away until pain is logged after today. */
  r.post("/injury/dismiss", (c) => {
    const ctx = ctxFor(db, uid(c));
    dismissOffer(db, ctx.userId, ctx.today);
    return c.json({ ok: true });
  });

  r.delete("/away/:id", (c) => {
    const id = idParam(c.req.param("id"));
    const ctx = ctxFor(db, uid(c));
    const p = repo.listAway(db, ctx.userId).find((x) => x.id === id);
    db.transaction((tx) => {
      tx.delete(t.awayPeriods).where(and(eq(t.awayPeriods.userId, ctx.userId), eq(t.awayPeriods.id, id))).run();
      // A pause removed from the plan gives its sessions back from today on, as ending it on Idag does.
      if (p?.reason && p.to >= ctx.today) restoreDays(tx, ctx.userId, p.from > ctx.today ? p.from : ctx.today, p.to);
      if (p?.reason === "injury") dismissOffer(tx, ctx.userId, ctx.today);
    });
    return c.json({ ok: true });
  });

  return r;
}

type Tx = Parameters<Parameters<Db["transaction"]>[0]>[0];

/** The planned sessions from `from` to `to` that the pause stops, skipped as its reason (a session with a run linked stays). */
function skipDays(tx: Tx, userId: number, reason: PauseReason, from: ISODate, to: ISODate) {
  const rows = tx.select().from(t.workouts).where(and(eq(t.workouts.userId, userId), gte(t.workouts.date, from), lte(t.workouts.date, to), eq(t.workouts.status, "planned"))).all();
  for (const w of rows) {
    if (w.manualActivityId || !pausesType(reason, w.type as WorkoutType)) continue;
    tx.update(t.workouts).set({ status: "skipped", skipReason: pauseSkip(reason) }).where(eq(t.workouts.id, w.id)).run();
  }
}

/** Sessions a pause skipped from `from` to `to` (as either reason, since a pause can change reason), planned again. */
function restoreDays(tx: Tx, userId: number, from: ISODate, to: ISODate) {
  tx.update(t.workouts).set({ status: "planned", skipReason: null })
    .where(and(eq(t.workouts.userId, userId), gte(t.workouts.date, from), lte(t.workouts.date, to), eq(t.workouts.status, "skipped"), inArray(t.workouts.skipReason, ["sick", "injury", "tired"]))).run();
}

/** The injury offer waits for pain logged after `on`. */
function dismissOffer(tx: Tx | Db, userId: number, on: ISODate) {
  tx.insert(t.injuryOffers).values({ userId, dismissedOn: on }).onConflictDoUpdate({ target: t.injuryOffers.userId, set: { dismissedOn: on } }).run();
}
