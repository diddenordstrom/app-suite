/** The book of the month and the meeting. */
import { Hono, type Context } from "hono";
import { and, eq } from "drizzle-orm";
import type { Db } from "../db";
import { attendance, books, meetings, picks, pickWays } from "../db/schema";
import { queueOf } from "../clubs";
import { badRequest, forbidden, idParam, int, notFound, oneOf, optStr, readBody, str } from "../http";
import { copiesIn } from "../loans";
import { addMonths } from "../turns";
import { today, toPerson, type AppEnv } from "../viewer";
import { briefs, currentPick, nextMeeting } from "../views";
import { PLACARD_MAX, WAYS, WHY_MAX, type PickPage, type Reach } from "../../shared/api";
import { clubOf } from "./clubs";

export function monthRoutes(db: Db) {
  const app = new Hono<AppEnv>();

  /** Whoever has the month chooses, or changes their mind. The host can do it for someone who doesn't get round to it. */
  app.put("/:id/picks/:month", async (c) => {
    const { club, reader, host } = clubOf(db, c);
    const month = c.req.param("month");
    const { turnMonth, members } = queueOf(db, club);
    const turn = members.find((_, i) => addMonths(turnMonth, i) === month);
    const old = db.select().from(picks).where(and(eq(picks.clubId, club.id), eq(picks.month, month))).get();
    if (!turn && !old) throw notFound();
    const owner = old?.readerId ?? turn?.id ?? null;
    if (owner !== reader.id && !host) throw forbidden("not your month");
    const b = await readBody(c);
    const bookId = int(b.bookId, "bookId", 1);
    if (!db.select({ id: books.id }).from(books).where(eq(books.id, bookId)).get()) throw badRequest("no such book");
    const row = { bookId, placard: optStr(b, "placard", PLACARD_MAX) ?? null, why: optStr(b, "why", WHY_MAX) ?? null };
    db.transaction((tx) => {
      // How they were to get hold of the other one says nothing about this.
      if (old && old.bookId !== bookId) tx.delete(pickWays).where(eq(pickWays.pickId, old.id)).run();
      tx.insert(picks).values({ clubId: club.id, month, readerId: owner, ...row }).onConflictDoUpdate({ target: [picks.clubId, picks.month], set: row }).run();
    });
    return c.json({ ok: true });
  });

  const pickOf = (c: Context<AppEnv>) => {
    const { club, reader } = clubOf(db, c);
    const pick = db.select().from(picks).where(and(eq(picks.clubId, club.id), eq(picks.month, c.req.param("month") ?? ""))).get();
    if (!pick) throw notFound();
    return { club, reader, pick };
  };
  /** The book of a month, and how everybody gets hold of it. */
  app.get("/:id/picks/:month", (c) => {
    const { club, pick } = pickOf(c);
    const ways = new Map(db.select().from(pickWays).where(eq(pickWays.pickId, pick.id)).all().map((w) => [w.readerId, w.way]));
    return c.json({ month: pick.month, book: briefs(db, [pick.bookId]).get(pick.bookId)!, club: { id: club.id, name: club.name }, people: queueOf(db, club).members.map((m) => ({ person: toPerson(m), way: ways.get(m.id) ?? null })) } satisfies PickPage);
  });
  app.put("/:id/picks/:month/way", async (c) => {
    const { reader, pick } = pickOf(c);
    const { way } = await readBody(c);
    const row = { pickId: pick.id, readerId: reader.id };
    if (way === null) db.delete(pickWays).where(and(eq(pickWays.pickId, pick.id), eq(pickWays.readerId, reader.id))).run();
    else {
      const how = oneOf(way, "way", WAYS);
      db.insert(pickWays).values({ ...row, way: how }).onConflictDoUpdate({ target: [pickWays.pickId, pickWays.readerId], set: { way: how } }).run();
    }
    return c.json({ ok: true });
  });
  /** The copies on paper that the club has of a book, for whoever is about to choose one. */
  app.get("/:id/reach/:book", (c) => {
    const { club } = clubOf(db, c);
    return c.json({ members: queueOf(db, club).members.length, copies: copiesIn(db, club.id, idParam(c, "book")) } satisfies Reach);
  });

  /** One meeting at a time: the next one. Anybody in the club may set it. */
  app.put("/:id/meeting", async (c) => {
    const { club, reader } = clubOf(db, c);
    const b = await readBody(c);
    const date = str(b, "date", 10);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || Number.isNaN(Date.parse(date)) || date < today()) throw badRequest("date must be a day to come");
    const full = currentPick(db, club.id)?.book.chapters ?? 100;
    const readTo = b.readTo == null ? null : Math.min(full, int(b.readTo, "readTo", 1));
    const row = { date, place: optStr(b, "place", 60) ?? null, readTo };
    const old = nextMeeting(db, club.id);
    if (old) db.update(meetings).set(row).where(eq(meetings.id, old.id)).run();
    else {
      const { id } = db.insert(meetings).values({ clubId: club.id, ...row }).returning().get();
      db.insert(attendance).values({ meetingId: id, readerId: reader.id }).run();
    }
    return c.json({ ok: true });
  });
  app.delete("/:id/meeting", (c) => {
    const { club } = clubOf(db, c);
    const m = nextMeeting(db, club.id);
    if (m) db.delete(meetings).where(eq(meetings.id, m.id)).run();
    return c.json({ ok: true });
  });
  app.put("/:id/meeting/:mid/coming", async (c) => {
    const { club, reader } = clubOf(db, c);
    const mid = idParam(c, "mid");
    if (nextMeeting(db, club.id)?.id !== mid) throw notFound();
    const coming = (await readBody(c)).coming === true;
    if (coming) db.insert(attendance).values({ meetingId: mid, readerId: reader.id }).onConflictDoNothing().run();
    else db.delete(attendance).where(and(eq(attendance.meetingId, mid), eq(attendance.readerId, reader.id))).run();
    return c.json({ ok: true });
  });

  return app;
}
