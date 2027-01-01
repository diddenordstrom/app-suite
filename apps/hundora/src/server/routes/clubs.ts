import { Hono, type Context } from "hono";
import { and, eq } from "drizzle-orm";
import type { Config } from "../config";
import type { Db } from "../db";
import { clubs, memberships } from "../db/schema";
import { addMember, newInviteCode, removeMember } from "../clubs";
import { forbidden, idParam, notFound, readBody, str } from "../http";
import { firstMonth } from "../turns";
import { isInside, me, today, type AppEnv } from "../viewer";
import { clubView } from "../views";

/** The club in the path, for a member of it. To anyone else it doesn't exist. */
export function clubOf(db: Db, c: Context<AppEnv>) {
  const id = idParam(c, "id");
  const reader = me(c);
  const m = db.select().from(memberships).where(and(eq(memberships.clubId, id), eq(memberships.readerId, reader.id))).get();
  const club = m && db.select().from(clubs).where(eq(clubs.id, id)).get();
  if (!club) throw notFound();
  return { club, reader, host: m.host || c.get("admin") };
}

export function clubRoutes(db: Db, config: Config) {
  const app = new Hono<AppEnv>();

  app.post("/", async (c) => {
    const r = me(c);
    if (!isInside(db, r, c.get("admin"))) throw forbidden("only someone in a club can start one");
    const club = db.insert(clubs).values({
      name: str(await readBody(c), "name", 40), inviteCode: newInviteCode(), turnMonth: firstMonth(today()), createdAt: Date.now(),
    }).returning().get();
    addMember(db, club, r.id, true);
    return c.json({ id: club.id });
  });

  app.get("/:id", (c) => {
    const { club, reader } = clubOf(db, c);
    return c.json(clubView(db, config, club, reader, c.get("admin")));
  });

  app.patch("/:id", async (c) => {
    const { club } = clubOf(db, c);
    db.update(clubs).set({ name: str(await readBody(c), "name", 40) }).where(eq(clubs.id, club.id)).run();
    return c.json({ ok: true });
  });

  const newLink = (id: number) => db.update(clubs).set({ inviteCode: newInviteCode() }).where(eq(clubs.id, id)).run();
  app.post("/:id/link", (c) => {
    newLink(clubOf(db, c).club.id);
    return c.json({ ok: true });
  });

  app.post("/:id/leave", (c) => {
    const { club, reader } = clubOf(db, c);
    removeMember(db, club.id, reader.id);
    return c.json({ ok: true });
  });

  /** The link changes too, or whoever was removed could walk straight back in. */
  app.delete("/:id/members/:rid", (c) => {
    const { club, host, reader } = clubOf(db, c);
    const rid = idParam(c, "rid");
    if (!host || rid === reader.id) throw forbidden();
    removeMember(db, club.id, rid);
    newLink(club.id);
    return c.json({ ok: true });
  });

  return app;
}
