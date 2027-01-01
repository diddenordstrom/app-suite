import { Hono, type Context } from "hono";
import { and, eq } from "drizzle-orm";
import type { Db } from "../db";
import { clubGoals, goalClubs, goals, memberships } from "../db/schema";
import { clubsOf } from "../clubs";
import { booksOf, clubGoal, targetOf, thisYear } from "../goals";
import { badRequest, conflict, idParam, int, notFound, readBody } from "../http";
import { me, peopleById, today, toPerson, type AppEnv } from "../viewer";
import { briefs } from "../views";
import { CLUB_GOAL_MAX, GOAL_MAX, type GoalPage } from "../../shared/api";
import { clubOf } from "./clubs";

export function goalRoutes(db: Db) {
  const app = new Hono<AppEnv>();
  const isOpen = (year: number) => year === thisYear() || year === thisYear() + 1;
  const yearIn = (c: Context) => { const y = idParam(c, "year"); if (y < 1900 || y > 2200) throw notFound(); return y; };
  const openYear = (c: Context) => { const y = yearIn(c); if (!isOpen(y)) throw badRequest("that year can't be changed"); return y; };
  const number = (v: unknown, most: number) => { const n = int(v, "target", 1); if (n > most) throw badRequest(`target is at most ${most}`); return n; };

  const shelf = (readerId: number, year: number): GoalPage["books"] => {
    const rows = booksOf(db, [readerId], year);
    const by = briefs(db, rows.map((r) => r.bookId));
    return rows.map((r) => ({ book: by.get(r.bookId)!, nth: r.nth, endedOn: r.endedOn, endedAbout: r.endedAbout, rating: r.rating }));
  };
  const own = (c: Context<AppEnv>, year: number) => {
    const reader = me(c);
    const shown = new Set(db.select().from(goalClubs).where(and(eq(goalClubs.readerId, reader.id), eq(goalClubs.year, year))).all().map((g) => g.clubId));
    const now = thisYear();
    const years = db.select({ year: goals.year }).from(goals).where(eq(goals.readerId, reader.id)).all().map((g) => g.year);
    return c.json({
      year, person: toPerson(reader), mine: true, target: targetOf(db, reader.id, year), books: shelf(reader.id, year),
      clubs: clubsOf(db, reader.id).map((k) => ({
        id: k.id, name: k.name, members: db.select().from(memberships).where(eq(memberships.clubId, k.id)).all().length, shown: shown.has(k.id), goal: clubGoal(db, k.id, year),
      })),
      // In December one starts thinking about the next year.
      years: [...new Set([...years, now, ...(today().slice(5, 7) === "12" ? [now + 1] : [])])].sort((a, b) => a - b), open: isOpen(year),
    } satisfies GoalPage);
  };

  /** This year's; in December the next one's for someone who has none. */
  app.get("/goals", (c) => {
    const year = thisYear();
    return own(c, today().slice(5, 7) === "12" && targetOf(db, me(c).id, year) === null ? year + 1 : year);
  });
  app.get("/goals/:year", (c) => own(c, yearIn(c)));

  /** Somebody else's, when they show it to a club one is in. Otherwise it is as if there were none. */
  app.get("/goals/:year/of/:rid", (c) => {
    const reader = me(c);
    const year = yearIn(c);
    const rid = idParam(c, "rid");
    if (rid === reader.id) return own(c, year);
    const mine = new Set(clubsOf(db, reader.id).map((k) => k.id));
    const theirs = new Set(clubsOf(db, rid).map((k) => k.id));
    const shown = db.select().from(goalClubs).where(and(eq(goalClubs.readerId, rid), eq(goalClubs.year, year))).all().some((g) => mine.has(g.clubId) && theirs.has(g.clubId));
    const target = shown ? targetOf(db, rid, year) : null;
    if (target === null) throw notFound();
    return c.json({ year, person: peopleById(db, [rid]).get(rid)!, mine: false, target, books: shelf(rid, year), clubs: [], years: [], open: false } satisfies GoalPage);
  });

  app.put("/goals/:year", async (c) => {
    const row = { readerId: me(c).id, year: openYear(c), target: number((await readBody(c)).target, GOAL_MAX) };
    db.insert(goals).values(row).onConflictDoUpdate({ target: [goals.readerId, goals.year], set: { target: row.target } }).run();
    return c.json({ ok: true });
  });
  /** Taking it down leaves the books where they are. A new one is private again. */
  app.delete("/goals/:year", (c) => {
    const [readerId, year] = [me(c).id, yearIn(c)];
    db.transaction((tx) => {
      tx.delete(goals).where(and(eq(goals.readerId, readerId), eq(goals.year, year))).run();
      tx.delete(goalClubs).where(and(eq(goalClubs.readerId, readerId), eq(goalClubs.year, year))).run();
    });
    return c.json({ ok: true });
  });
  app.put("/goals/:year/clubs/:id", async (c) => {
    const { club, reader } = clubOf(db, c);
    const row = { readerId: reader.id, year: yearIn(c), clubId: club.id };
    if (targetOf(db, reader.id, row.year) === null) throw conflict("no goal to show");
    if ((await readBody(c)).shown === true) db.insert(goalClubs).values(row).onConflictDoNothing().run();
    else db.delete(goalClubs).where(and(eq(goalClubs.readerId, row.readerId), eq(goalClubs.year, row.year), eq(goalClubs.clubId, row.clubId))).run();
    return c.json({ ok: true });
  });

  /** The club's goal together. Anybody in it may set it, as with the meeting; null takes it away. */
  app.put("/clubs/:id/goal/:year", async (c) => {
    const { club } = clubOf(db, c);
    const year = openYear(c);
    const { target } = await readBody(c);
    if (target === null) db.delete(clubGoals).where(and(eq(clubGoals.clubId, club.id), eq(clubGoals.year, year))).run();
    else {
      const n = number(target, CLUB_GOAL_MAX);
      db.insert(clubGoals).values({ clubId: club.id, year, target: n }).onConflictDoUpdate({ target: [clubGoals.clubId, clubGoals.year], set: { target: n } }).run();
    }
    return c.json({ ok: true });
  });

  return app;
}
