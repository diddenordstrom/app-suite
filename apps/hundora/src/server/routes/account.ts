/** Getting in and staying in: who I am, a club's link, the recovery link. */
import { Hono, type Context } from "hono";
import { eq } from "drizzle-orm";
import { clientIp, createRateLimiter } from "@homelab/server-kit";
import type { Config } from "../config";
import type { Db } from "../db";
import { books, clubs, goals, listBooks, lists, picks, pickWays, readerLibraries, readers, readings, reviews, sittings, slips, thoughts, users } from "../db/schema";
import { goalOf } from "../today";
import { addMember, clubsOf, queueOf, removeMember } from "../clubs";
import { fourOf } from "../four";
import { maySeeSlip, reached } from "../hold";
import { earlier } from "../reading";
import type { ListeningService } from "../listening";
import { leaveBooks, paperBooks } from "../loans";
import { maySeeList, viewerOf } from "../lists";
import { inSeries } from "../series";
import { drawerFor } from "../stamps";
import { ApiError, notFound, randomToken, readBody, str } from "../http";
import { addMonths, monthOf } from "../turns";
import { createReader, forgetReader, isInside, me, rememberReader, toPerson, type AppEnv } from "../viewer";
import { currentPick, nextMeeting } from "../views";
import type { Invite, Joined, Me } from "../../shared/api";

export const NAME_MAX = 30;

export function accountRoutes(db: Db, config: Config, countPasskeys: (readerId: number) => number, listening: ListeningService) {
  const app = new Hono<AppEnv>();
  const joins = createRateLimiter({ max: 30, windowMs: 3600_000 });

  app.get("/me", async (c) => {
    const r = c.get("reader");
    if (r) await rememberReader(c, config, r.token);
    const body: Me = {
      authMode: config.authMode, signedIn: c.get("user") !== null, admin: c.get("admin"), me: r && toPerson(r),
      clubs: r ? clubsOf(db, r.id).map((k) => ({ id: k.id, name: k.name })) : [],
      mayStartClub: !!r && isInside(db, r, c.get("admin")), passkeys: r ? countPasskeys(r.id) : 0,
      listens: !!r && listening.connected(r.id),
    };
    return c.json(body);
  });

  app.patch("/me", async (c) => {
    const name = str(await readBody(c), "name", NAME_MAX);
    db.update(readers).set({ name }).where(eq(readers.id, me(c).id)).run();
    return c.json({ ok: true });
  });

  const linkFor = (token: string) => ({ url: `${config.publicUrl}/api/recover/${token}` });
  app.get("/me/link", (c) => c.json(linkFor(me(c).token)));
  /** A new secret: the old link and every other phone stop working. */
  app.post("/me/link", async (c) => {
    const token = randomToken();
    db.update(readers).set({ token }).where(eq(readers.id, me(c).id)).run();
    await rememberReader(c, config, token);
    return c.json(linkFor(token));
  });
  /** Everything about the reader, to take along. A slip folded until the end is folded here too. */
  app.get("/me/export", (c) => {
    const r = me(c);
    const by = db.select().from(readings).innerJoin(books, eq(books.id, readings.bookId)).where(eq(readings.readerId, r.id)).all();
    const thought = db.select().from(thoughts).where(eq(thoughts.readerId, r.id)).all();
    const own = db.select().from(slips).where(eq(slips.readerId, r.id)).all();
    const v = viewerOf(db, r, c.get("admin"));
    const owned = db.select().from(lists).where(eq(lists.ownerId, r.id)).all();
    const added = db.select().from(listBooks).innerJoin(books, eq(books.id, listBooks.bookId)).innerJoin(lists, eq(lists.id, listBooks.listId)).orderBy(listBooks.place).all();
    const paper = paperBooks(db, r.id);
    // A reason somebody else wrote is theirs, and isn't in here.
    const listed = (rows: typeof added) => rows.map(({ books: b, list_books: x }) => ({ title: b.title, author: b.author, why: x.readerId === r.id ? x.why : null }));
    c.header("content-disposition", 'attachment; filename="hundora.json"');
    return c.json({
      name: r.name, since: new Date(r.createdAt).toISOString(), clubs: clubsOf(db, r.id).map((k) => k.name),
      books: by.map(({ readings: x, books: b }) => ({
        title: b.title, author: b.author, year: b.year, series: inSeries(db, b.id), chapters: b.chapters, status: x.status, position: x.pos, unit: b.chapters ? "chapters" : "percent",
        pages: x.pages, started: x.startedOn, ended: x.endedOn, endedAbout: x.endedAbout, rating: x.rating === null ? null : x.rating / 2, stamps: x.stamps.map((s) => ("key" in s ? s.key : s.text)), guess: x.guess, line: x.line, longer: x.longer, review: x.note, thoughts: thought.filter((y) => y.bookId === b.id).map(({ seen, felt, because, example, text }) => ({ seen, felt, because, example, text }))[0] ?? null,
        earlier: earlier(db, r.id, b.id).map((p) => ({ status: p.status, started: p.startedOn, ended: p.endedOn, endedAbout: p.endedAbout, rating: p.rating === null ? null : p.rating / 2 })),
        slips: own.filter((s) => s.bookId === b.id).map((s) => ({ position: s.pos, written: new Date(s.createdAt).toISOString(), folded: s.folded, text: maySeeSlip(s, r.id, reached(x)) ? s.text : null })),
      })),
      dayGoal: goalOf(db, r.id),
      timed: db.select({ day: sittings.day, title: books.title, seconds: sittings.seconds }).from(sittings).leftJoin(books, eq(books.id, sittings.bookId)).where(eq(sittings.readerId, r.id)).orderBy(sittings.startedAt).all().map((s) => ({ day: s.day, title: s.title, minutes: Math.round(s.seconds / 60) })),
      ownStamps: drawerFor(db, r.id).mine.map((s) => s.text),
      four: (fourOf(db, [r.id]).get(r.id) ?? []).map((b) => ({ title: b.title, author: b.author })),
      // The address and what was set, never the key.
      audiobookshelf: listening.state(r.id),
      // One's own and those that are here. Who else has had them is the club's to know.
      paperBooks: [...paper.here, ...paper.away].map((l) => ({ title: l.book.title, author: l.book.author, own: l.own, here: l.here, bought: l.own && !!l.lines[0]?.bought })),
      library: db.select({ name: readerLibraries.name, town: readerLibraries.town }).from(readerLibraries).where(eq(readerLibraries.readerId, r.id)).get() ?? null,
      gotHoldOf: db.select({ title: books.title, month: picks.month, how: pickWays.way }).from(pickWays).innerJoin(picks, eq(picks.id, pickWays.pickId)).innerJoin(books, eq(books.id, picks.bookId)).where(eq(pickWays.readerId, r.id)).all(),
      paperBooksShownTo: paper.clubs.filter((k) => k.shown).map((k) => k.name),
      goals: db.select({ year: goals.year, books: goals.target }).from(goals).where(eq(goals.readerId, r.id)).all(),
      reviews: db.select().from(reviews).innerJoin(books, eq(books.id, reviews.bookId)).where(eq(reviews.addedBy, r.id)).all()
        .map(({ reviews: x, books: b }) => ({ title: b.title, author: b.author, outlet: x.outlet, critic: x.critic, rating: x.rating === null ? null : x.rating / 2, quote: x.quote, link: x.url })),
      lists: owned.map((l) => ({ title: l.title, seenBy: l.see, ranked: l.ranked, books: listed(added.filter((a) => a.lists.id === l.id)) })),
      // In other people's lists and the clubs' "Nästa bok?". A list the reader no longer sees isn't named.
      addedToLists: added.filter((a) => a.lists.ownerId !== r.id && a.list_books.readerId === r.id)
        .map((a) => ({ list: a.lists.nextFor === null && maySeeList(a.lists, v) ? a.lists.title : null, ...listed([a])[0] })),
    });
  });
  /** Gone for good, with everything the reader wrote. Their clubs, and the books they chose or added, stay. */
  app.delete("/me", (c) => {
    const r = me(c);
    for (const k of clubsOf(db, r.id)) removeMember(db, k.id, r.id);
    db.transaction((tx) => {
      leaveBooks(db, r.id);
      tx.delete(readers).where(eq(readers.id, r.id)).run();
      if (r.userId !== null) tx.delete(users).where(eq(users.id, r.userId)).run();
    });
    forgetReader(c);
    return c.json({ ok: true });
  });
  app.post("/me/forget", (c) => { forgetReader(c); return c.json({ ok: true }); });

  const enter = async (c: Context, token: string) => {
    const r = db.select({ id: readers.id }).from(readers).where(eq(readers.token, token)).get();
    if (r) await rememberReader(c, config, token);
    return !!r;
  };
  app.get("/recover/:token", async (c) => c.redirect((await enter(c, c.req.param("token"))) ? "/" : "/?fel=lank"));
  /** The same link pasted into the app: a link opens in the browser, which may not share its cookies with the home screen. */
  app.post("/recover", async (c) => {
    const token = str(await readBody(c), "link", 500).split("/").at(-1)!;
    if (!(await enter(c, token))) throw notFound("that link doesn't work");
    return c.json({ ok: true });
  });

  const byCode = (code: string) => {
    const club = db.select().from(clubs).where(eq(clubs.inviteCode, code)).get();
    if (!club) throw notFound("invite link is invalid or has been replaced");
    return club;
  };

  app.get("/in/:code", (c) => {
    const club = byCode(c.req.param("code"));
    const { turnMonth, members } = queueOf(db, club);
    const viewer = c.get("reader");
    const body: Invite = {
      club: club.name, clubId: club.id, from: (members.find((m) => m.host) ?? members[0]).name,
      people: members.map((m, i) => ({ name: m.name, month: addMonths(turnMonth, i) })),
      meeting: nextMeeting(db, club.id)?.date ?? null, book: currentPick(db, club.id)?.book ?? null,
      member: members.some((m) => m.id === viewer?.id),
    };
    return c.json(body);
  });

  app.post("/in/:code", async (c) => {
    const club = byCode(c.req.param("code"));
    let r = c.get("reader");
    if (!r) {
      const name = str(await readBody(c), "name", NAME_MAX);
      if (!joins.hit(clientIp(c), Date.now())) throw new ApiError(409, "too many at once, try again in a while");
      r = createReader(db, name);
      await rememberReader(c, config, r.token);
    }
    addMember(db, club, r.id);
    const { turnMonth, members } = queueOf(db, club);
    const body: Joined = { clubId: club.id, name: r.name, month: monthOf(members.map((m) => m.id), turnMonth, r.id) };
    return c.json(body);
  });

  return app;
}
