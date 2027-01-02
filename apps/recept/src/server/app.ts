import { Hono } from "hono";
import { bodyLimit } from "hono/body-limit";
import { createMiddleware } from "hono/factory";
import { createAuth, createMcp, createOAuth, createPush, type AuthEnv, type Push, zipStream } from "@homelab/server-kit";
import { COLD_GROUPS, type LinkInfo, MAX_GUEST_NAME, MAX_PEOPLE, MAX_PICTURE_BYTES, MAX_STAPLES, type Prefs, type State } from "../shared/api";
import { countTags } from "../shared/recipes";
import { type Good, goodsFor, listName } from "../shared/shopping";
import { MAX_WEEKS, sentParts, takes } from "../shared/trips";
import { parseTag, QUICK } from "../shared/tags";
import { addDays, mondayOf, today, weekday } from "../shared/week";
import type { Config } from "./config";
import type { Db } from "./db";
import { oauthClients, oauthCodes, oauthTokens, pushKeys, pushSubscriptions, sessions, users } from "./db/schema";
import { exportFiles } from "./export";
import { createGuests } from "./guest";
import { ApiError, bad } from "./http";
import { readAvoid, readCourse, readDay, readId, readNote, readObject, readRecipe, readRemark, readServings, readShopping, readSpan, readSwap, readSwapped, readText, readUrl } from "./input";
import { createIca, fullNumber, type Ica } from "./ica";
import { createKitchen, type Who } from "./kitchen";
import { createKvitt, type Kvitt } from "./kvitt";
import { type Get, getPicture, pictureType, readLink } from "./link";
import { createReminder } from "./reminder";
import { createTimers } from "./timers";
import { MCP_ACCESS, MCP_INSTRUCTIONS, mcpTools } from "./mcp";

interface Hooks { now?: () => Date; fetchPage?: Get; kvitt?: Kvitt; ica?: Ica; push?: Push }

export function createApp(db: Db, config: Config, { now = () => new Date(), fetchPage, kvitt = createKvitt(config.kvitt), ica = createIca(db, config), push = createPush(db, config, { pushSubscriptions, pushKeys }) }: Hooks = {}) {
  const kitchen = createKitchen(db);
  const auth = createAuth(db, config, { users, sessions });
  const guests = createGuests(kitchen, config);
  const day = () => today(now(), config.timeZone);
  const reminder = createReminder(db, kitchen, push, config.timeZone, now), timers = createTimers(db, push);
  const app = new Hono();
  const api = new Hono<AuthEnv>();

  api.onError((err, c) => {
    if (err instanceof ApiError) return c.json({ error: err.message }, err.status);
    console.error(err);
    return c.json({ error: "server error" }, 500);
  });
  api.get("/health", (c) => c.json({ ok: true }));
  api.route("/auth", auth.routes());

  const tooLarge = (maxSize: number) => bodyLimit({ maxSize, onError: (c) => c.json({ error: "too large" }, 413) });
  const body = async (c: { req: { json(): Promise<unknown> } }) => readObject(await c.req.json().catch(() => null));

  // An account goes before a guest's cookie on the same phone.
  api.get("/me", async (c) => {
    const user = await auth.currentUser(c), guest = user ? null : await guests.current(c);
    if (guest) await guests.enter(c, guest.id, kitchen.inviteCode(kitchen.householdOf(guest.id)));
    const u = user ?? guest;
    return c.json({ user: u && { id: u.id, name: u.name, email: u.email, guest: !!guest } });
  });
  // The household's link: open to anyone who has it.
  api.get("/guest/:code", async (c) => {
    const members = kitchen.invitedBy(c.req.param("code"));
    const u = (await auth.currentUser(c)) ?? (await guests.current(c));
    return c.json({ members, inside: members.some((m) => m.id === u?.id) } satisfies LinkInfo);
  });
  api.post("/guest/:code", tooLarge(4096), async (c) => {
    const name = readText((await body(c)).name, "name", MAX_GUEST_NAME);
    if (!name) throw bad("name is required");
    await guests.enter(c, kitchen.addGuest(c.req.param("code"), name), c.req.param("code"));
    return c.json({ ok: true });
  });
  api.delete("/guest", (c) => { guests.leave(c); return c.json({ ok: true }); });

  const authed = new Hono<AuthEnv & { Variables: { hid: number; guest: boolean; who: Who } }>();
  authed.use("*", async (c, next) => {
    const user = await auth.currentUser(c), guest = user ? null : await guests.current(c);
    const u = user ?? guest;
    if (!u) return c.json({ error: "unauthorized" }, 401);
    c.set("user", u);
    c.set("guest", !!guest);
    const hid = kitchen.householdOf(u.id);
    c.set("hid", hid);
    c.set("who", { hid, guest: !!guest, admin: !!user && (await auth.isAdmin(c, user)) });
    await next();
  });
  /** Who is in the household, Kvitt, Claude and the tags that every household has: those take an account. A guest can do everything with weeks and with the recipes of their household. */
  const account = createMiddleware<AuthEnv & { Variables: { guest: boolean } }>(async (c, next) => { if (c.get("guest")) throw new ApiError(403, "sign in to do this"); await next(); });
  for (const path of ["/tags", "/kvitt", "/ica/*", "/household/invite", "/household/members/*", "/join/*", "/mcp/*"]) authed.use(path, account);
  authed.use("*", async (c, next) => (c.req.path.endsWith("/picture") ? tooLarge(MAX_PICTURE_BYTES) : tooLarge(512 * 1024))(c, next));

  const readWeeks = (v: unknown, most = MAX_WEEKS): number => { if (typeof v !== "number" || !Number.isInteger(v) || v < 1 || v > most) throw bad(`weeks must be 1 to ${most}`); return v; };

  authed.get("/state", (c) => {
    const { hid, guest, admin } = c.get("who");
    return c.json({ me: c.get("user").id, rights: { guest, admin }, members: kitchen.membersOf(hid), recipes: kitchen.list(hid), meals: kitchen.mealsOf(hid), notes: kitchen.notesOf(hid), periods: kitchen.periodsOf(hid), prefs: kitchen.prefsOf(hid), kvitt: kvitt.on && !c.get("guest"), ica: !ica.on || c.get("guest") ? "off" : ica.connected(c.get("user").id) ? "connected" : "possible" } satisfies State);
  });

  authed.get("/export", (c) => {
    const hid = c.get("hid");
    return c.body(zipStream(exportFiles(kitchen.list(hid), kitchen.mealsOf(hid), kitchen.membersOf(hid), day(), kitchen.picture)), 200, {
      "content-type": "application/zip", "content-disposition": `attachment; filename="recept-${day()}.zip"`, "cache-control": "no-store",
    });
  });
  authed.post("/link", async (c) => {
    const url = readUrl((await body(c)).url, "url");
    if (!url) throw bad("url is required");
    return c.json(await readLink(url, countTags(kitchen.list(c.get("hid"))).map((t) => t.tag), fetchPage));
  });
  authed.post("/recipes", async (c) => {
    const b = await body(c);
    const imageUrl = readUrl(b.imageUrl, "imageUrl");
    const [id] = kitchen.add(c.get("hid"), [readRecipe(b)]);
    // A recipe without its picture is better than none.
    const p = imageUrl ? await getPicture(imageUrl, fetchPage) : null;
    if (p) kitchen.setPicture(c.get("who"), id!, p);
    return c.json({ id });
  });
  authed.put("/recipes/:id", async (c) => {
    const id = readId(c.req.param("id"));
    kitchen.update(c.get("who"), id, readRecipe(await body(c), kitchen.recipe(c.get("hid"), id)));
    return c.json({ id });
  });
  authed.delete("/recipes/:id", (c) => { kitchen.remove(c.get("who"), readId(c.req.param("id")), day()); return c.json({ ok: true }); });
  authed.post("/tags", async (c) => {
    const b = await body(c), tag = (v: unknown) => (typeof v === "string" ? parseTag(v) : null), from = tag(b.from), to = tag(b.to);
    if (!from || (b.to !== null && !to) || from === QUICK || to === QUICK) throw bad("not a tag");
    return c.json({ changed: kitchen.changeTag(c.get("hid"), from, to) });
  });
  authed.put("/recipes/:id/remark", async (c) => { kitchen.remark(c.get("hid"), readId(c.req.param("id")), c.get("user").id, readRemark((await body(c)).comment)); return c.json({ ok: true }); });
  authed.put("/recipes/:id/favourite", async (c) => {
    const { favourite } = await body(c);
    if (typeof favourite !== "boolean") throw bad("favourite must be true or false");
    kitchen.favour(c.get("hid"), readId(c.req.param("id")), favourite);
    return c.json({ ok: true });
  });
  authed.put("/recipes/:id/excluded", async (c) => {
    const { excluded } = await body(c);
    if (typeof excluded !== "boolean") throw bad("excluded must be true or false");
    kitchen.exclude(c.get("hid"), readId(c.req.param("id")), excluded);
    return c.json({ ok: true });
  });

  authed.get("/recipes/:id/picture", (c) => {
    const p = kitchen.picture(readId(c.req.param("id")));
    // The address has the picture's version in it (Recipe.picture).
    return c.body(new Uint8Array(p.data), 200, { "content-type": p.mime, "cache-control": "private, max-age=31536000, immutable", "x-content-type-options": "nosniff" });
  });
  authed.put("/recipes/:id/picture", async (c) => {
    const data = Buffer.from(await c.req.arrayBuffer());
    const mime = pictureType(data);
    if (!mime) throw bad("not a picture");
    kitchen.setPicture(c.get("who"), readId(c.req.param("id")), { mime, data });
    return c.json({ ok: true });
  });
  authed.delete("/recipes/:id/picture", (c) => { kitchen.setPicture(c.get("who"), readId(c.req.param("id")), null); return c.json({ ok: true }); });

  authed.post("/meals", async (c) => {
    const b = await body(c);
    const date = readDay(b.date);
    const was = b.was === undefined ? null : readObject(b.was, "was"), sent = b.cooked === true || date < day();
    const id = kitchen.plan(c.get("hid"), { recipeId: readId(b.recipeId, "recipeId"), date, servings: readServings(b.servings), sent: was ? was.sent === true : sent, freshSent: was ? was.freshSent === true : sent, thawed: was?.thawed === true, course: b.course == null ? null : readCourse(b.course), swapped: readSwapped(b.swapped) });
    return c.json({ id });
  });
  authed.post("/meals/:id/trade", async (c) => { kitchen.trade(c.get("hid"), readId(c.req.param("id")), readId((await body(c)).with, "with")); return c.json({ ok: true }); });
  authed.patch("/meals/:id", async (c) => {
    const b = await body(c), hid = c.get("hid"), id = readId(c.req.param("id"));
    if (b.date === undefined && b.servings === undefined && b.course === undefined && b.swap === undefined) throw bad("date, servings, course or swap is required");
    const to = { ...(b.date !== undefined && { date: readDay(b.date) }), ...(b.servings !== undefined && { servings: readServings(b.servings) }), ...(b.course !== undefined && { course: readCourse(b.course) }) };
    if (b.swap !== undefined) kitchen.swap(hid, id, readSwap(b.swap));
    if (Object.keys(to).length) kitchen.change(hid, id, to);
    return c.json({ ok: true });
  });
  authed.put("/meals/:id/thawed", async (c) => { kitchen.setThawed(c.get("hid"), readId(c.req.param("id")), (await body(c)).done === true); return c.json({ ok: true }); });
  authed.post("/periods", async (c) => {
    const b = await body(c), start = readDay(b.start);
    if (weekday(start) !== 1) throw bad("start must be a Monday");
    // A menu from one shop to the next can reach into one calendar week more.
    const mondays = Array.from({ length: b.weeks === undefined ? 2 : readWeeks(b.weeks, MAX_WEEKS + 1) }, (_, w) => addDays(start, w * 7)), end = addDays(mondays.at(-1)!, 7);
    if (!Array.isArray(b.meals) || b.meals.length > mondays.length * 7) throw bad("meals must be a list");
    const meals = b.meals.map((v) => { const m = readObject(v, "each meal"); return { recipeId: readId(m.recipeId, "recipeId"), date: readDay(m.date), servings: readServings(m.servings) }; });
    if (meals.some((m) => m.date < start || m.date >= end)) throw bad("every meal must be within the weeks");
    kitchen.planWeeks(c.get("hid"), mondays, meals);
    return c.json({ ok: true });
  });
  authed.delete("/periods/:start", (c) => {
    const start = readDay(c.req.param("start"));
    if (mondayOf(start) !== start) throw bad("start must be a Monday");
    kitchen.clearWeek(c.get("hid"), start, day());
    return c.json({ ok: true });
  });
  authed.put("/prefs", async (c) => {
    const b = await body(c);
    if (typeof b.people !== "number" || !Number.isInteger(b.people) || b.people < 1 || b.people > MAX_PEOPLE) throw bad(`people must be 1 to ${MAX_PEOPLE}`);
    const people = b.people, lunches = b.lunches === true, weeks = b.weeks === undefined ? null : readWeeks(b.weeks), cold = b.frozen === undefined ? {} : readObject(b.frozen, "frozen");
    kitchen.setPrefs(c.get("hid"), (p) => ({ ...p, people, lunches, weeks: weeks ?? p.weeks, lessWaste: typeof b.lessWaste === "boolean" ? b.lessWaste : p.lessWaste, frozen: Object.fromEntries(COLD_GROUPS.map((g) => [g, typeof cold[g] === "boolean" ? cold[g] : p.frozen[g]])) as Prefs["frozen"] }));
    return c.json({ ok: true });
  });
  /** What they don't eat and when they shop: only what is sent is changed. */
  authed.put("/habits", async (c) => {
    const b = await body(c);
    const avoid = b.avoid === undefined ? null : readAvoid(b.avoid), shopping = b.shopping === undefined ? undefined : readShopping(b.shopping);
    kitchen.setPrefs(c.get("hid"), (p) => ({
      ...p, avoid: avoid ?? p.avoid, lactoseFree: typeof b.lactoseFree === "boolean" ? b.lactoseFree : p.lactoseFree,
      // Planned for as long as it is shopped for, until something else is chosen.
      ...(shopping !== undefined && { shopping, ...(shopping && { weeks: shopping.every }) }),
    }));
    return c.json({ ok: true });
  });
  authed.post("/intro", (c) => { kitchen.setPrefs(c.get("hid"), (p) => ({ ...p, introDone: true })); return c.json({ ok: true }); });
  /** One thing at a time, so that two phones don't undo each other. */
  authed.post("/staples", async (c) => {
    const b = await body(c), name = readText(b.name, "name", 40).toLocaleLowerCase("sv");
    if (!name) throw bad("name is required");
    kitchen.setPrefs(c.get("hid"), (p) => {
      const old = p.staples.find((s) => s.name === name), others = p.staples.filter((s) => s.name !== name);
      if (b.remove === true) return { ...p, staples: others };
      if (old) return { ...p, staples: p.staples.map((s) => (s === old ? { ...s, out: b.out === true } : s)) };
      if (others.length >= MAX_STAPLES) throw bad(`at most ${MAX_STAPLES} staples`);
      return { ...p, staples: [...others, { name, easy: b.easy === true, out: b.out === true }] };
    });
    return c.json({ ok: true });
  });
  authed.route("/", push.routes());
  authed.route("/", reminder.routes());
  authed.route("/", timers.routes());
  authed.put("/days/:date", async (c) => { kitchen.setNote(c.get("hid"), readDay(c.req.param("date")), readNote((await body(c)).kind)); return c.json({ ok: true }); });
  authed.delete("/meals/:id", (c) => { kitchen.unplan(c.get("hid"), readId(c.req.param("id"))); return c.json({ ok: true }); });

  authed.get("/kvitt", async (c) => c.json({ households: kvitt.on ? await kvitt.households(c.get("user").sub) : [] }));
  /** A shop's things, without what is at home, handed to `send`. They are marked first, so it is done once. */
  async function sendGoods(hid: number, b: Record<string, unknown>, send: (title: string, goods: Good[]) => Promise<unknown>): Promise<number> {
    if (!Array.isArray(b.mealIds) || b.mealIds.length > 100 || !Array.isArray(b.skip)) throw bad("mealIds and skip must be lists");
    const ids = [...new Set(b.mealIds.map((id) => readId(id, "mealIds")))], skip = new Set(b.skip), title = readText(b.title, "title", 100);
    if (!title) throw bad("title is required");
    const parts = takes(kitchen.mealsOf(hid), readSpan(b), day());
    if (parts.length !== ids.length || !parts.every((p) => ids.includes(p.meal.id))) throw new ApiError(409, "the week has changed");
    const prefs = kitchen.prefsOf(hid), out = prefs.staples.filter((s) => s.out).map((s) => s.name);
    const goods = goodsFor(parts, kitchen.list(hid), prefs).filter((g) => !skip.has(g.key)).map((g) => ({ ...g, name: g.name.charAt(0).toLocaleUpperCase("sv") + listName(g).slice(1) }));
    const claims = parts.map((p) => ({ id: p.meal.id, keeps: p.keeps, fresh: p.fresh }));
    if (!kitchen.claim(hid, claims, out)) throw new ApiError(409, "the week has changed");
    if (goods.length) try { await send(title, goods); } catch (err) { kitchen.release(hid, claims, out); throw err; }
    return goods.length;
  }
  authed.post("/shopping/again", async (c) => {
    const b = await body(c);
    kitchen.unsend(sentParts(kitchen.mealsOf(c.get("hid")), readSpan(b), day()).map((p) => ({ id: p.meal.id, keeps: p.keeps, fresh: p.fresh })));
    return c.json({ ok: true });
  });
  authed.post("/kvitt", async (c) => {
    if (!kvitt.on) throw new ApiError(404, "kvitt is not set up");
    const b = await body(c), householdId = readId(b.householdId, "householdId");
    return c.json({ sent: await sendGoods(c.get("hid"), b, (title, goods) => kvitt.send(c.get("user").sub, householdId, title, goods.map((g) => ({ text: g.name, quantity: g.amount || null, note: g.dishes.join(", ").slice(0, 300) })))) });
  });

  authed.use("/ica/*", async (_c, next) => { if (!ica.on) throw new ApiError(404, "ica is not set up"); await next(); });
  /** When each user last tried: ICA locks an account after too many wrong PINs. */
  const tried = new Map<number, number[]>();
  authed.post("/ica/account", async (c) => {
    const b = await body(c), userId = c.get("user").id, at = Date.now();
    const number = typeof b.number === "string" ? fullNumber(b.number) : null;
    if (!number || typeof b.pin !== "string" || !b.pin || b.pin.length > 100) throw bad("ica number");
    const recent = (tried.get(userId) ?? []).filter((x) => at - x < 3600_000);
    if (recent.length >= 3) throw new ApiError(409, "ica too many tries");
    tried.set(userId, [...recent, at]);
    await ica.connect(userId, number, b.pin);
    tried.delete(userId);
    return c.json({ ok: true });
  });
  authed.delete("/ica/account", (c) => { ica.disconnect(c.get("user").id); return c.json({ ok: true }); });
  authed.post("/ica/list", async (c) => c.json({ sent: await sendGoods(c.get("hid"), await body(c), (title, goods) => ica.send(c.get("user").id, title, goods.map((g) => ({ text: `${g.name} ${g.amount}`.trim() })))) }));

  const inviteUrl = (code: string) => `${config.publicUrl}/ga-med/${code}`;
  authed.get("/household", (c) => c.json({ inviteUrl: inviteUrl(kitchen.inviteCode(c.get("hid"))) }));
  authed.post("/household/invite", (c) => c.json({ inviteUrl: inviteUrl(kitchen.rotateInvite(c.get("hid"))) }));
  authed.delete("/household/members/:id", (c) => { kitchen.removeMember(c.get("hid"), readId(c.req.param("id"))); return c.json({ ok: true }); });
  authed.post("/join/:code", (c) => { kitchen.join(c.get("user").id, c.req.param("code")); return c.json({ ok: true }); });

  if (config.mcpEnabled) {
    const oauth = createOAuth(db, config, auth, { users, oauthClients, oauthCodes, oauthTokens }, { appName: "Recept", scope: "recipes", access: MCP_ACCESS });
    app.route("/", oauth.routes());
    app.route("/", createMcp(oauth, { name: "recept", version: "1.0.0", instructions: MCP_INSTRUCTIONS }, mcpTools(kitchen, day, fetchPage)).routes());
    authed.get("/mcp/connections", (c) => c.json({ url: oauth.resource, connections: oauth.connectionsOf(c.get("user").id) }));
    authed.delete("/mcp/connections/:id", (c) => { oauth.revoke(c.get("user").id, c.req.param("id")); return c.json({ ok: true }); });
  } else authed.get("/mcp/connections", (c) => c.json({ url: null, connections: [] }));

  api.route("/", authed);
  api.all("*", (c) => c.json({ error: "not found" }, 404));
  app.route("/api", api);
  return Object.assign(app, { tick: reminder.tick });
}
