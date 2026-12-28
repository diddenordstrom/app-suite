/** Getting in and staying in: who I am, a club's link, the recovery link. */
import { Hono, type Context } from "hono";
import { eq } from "drizzle-orm";
import { clientIp, createRateLimiter } from "@homelab/server-kit";
import type { Config } from "../config";
import type { Db } from "../db";
import { clubs, readers } from "../db/schema";
import { addMember, clubsOf, queueOf } from "../clubs";
import { ApiError, notFound, randomToken, readBody, str } from "../http";
import { addMonths, monthOf } from "../turns";
import { createReader, forgetReader, isInside, me, rememberReader, toPerson, type AppEnv } from "../viewer";
import { currentPick, nextMeeting } from "../views";
import type { Invite, Joined, Me } from "../../shared/api";

export const NAME_MAX = 30;

export function accountRoutes(db: Db, config: Config, countPasskeys: (readerId: number) => number) {
  const app = new Hono<AppEnv>();
  const joins = createRateLimiter({ max: 30, windowMs: 3600_000 });

  app.get("/me", async (c) => {
    const r = c.get("reader");
    if (r) await rememberReader(c, config, r.token);
    const body: Me = {
      authMode: config.authMode, signedIn: c.get("user") !== null, me: r && toPerson(r),
      clubs: r ? clubsOf(db, r.id).map((k) => ({ id: k.id, name: k.name })) : [],
      mayStartClub: !!r && isInside(db, r), passkeys: r ? countPasskeys(r.id) : 0,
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
