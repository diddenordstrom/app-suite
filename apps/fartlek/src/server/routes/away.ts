import { and, eq } from "drizzle-orm";
import type { Db } from "../db";
import * as t from "../db/schema";
import * as repo from "../repo";
import { validAway } from "../../shared/away";
import { BadRequest, body, idParam, optStr, router } from "./util";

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

  r.delete("/away/:id", (c) => {
    const id = idParam(c.req.param("id"));
    db.delete(t.awayPeriods).where(and(eq(t.awayPeriods.userId, uid(c)), eq(t.awayPeriods.id, id))).run();
    return c.json({ ok: true });
  });

  return r;
}
