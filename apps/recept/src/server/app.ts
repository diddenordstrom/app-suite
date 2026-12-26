import { Hono } from "hono";
import { bodyLimit } from "hono/body-limit";
import { createMiddleware } from "hono/factory";
import { createAuth, createMcp, createOAuth, type AuthEnv, zipStream } from "@homelab/server-kit";
import { type LinkInfo, MAX_GUEST_NAME, MAX_PICTURE_BYTES, type State } from "../shared/api";
import { countTags } from "../shared/recipes";
import { type Good, shoppingList } from "../shared/shopping";
import { today } from "../shared/week";
import type { Config } from "./config";
import type { Db } from "./db";
import { oauthClients, oauthCodes, oauthTokens, sessions, users } from "./db/schema";
import { exportFiles } from "./export";
import { createGuests } from "./guest";
import { ApiError, bad } from "./http";
import { readDay, readId, readNote, readObject, readRecipe, readReview, readServings, readText, readUrl } from "./input";
import { createIca, fullNumber, type Ica } from "./ica";
import { createKitchen } from "./kitchen";
import { createKvitt, type Kvitt } from "./kvitt";
import { type Get, getPicture, pictureType, readLink } from "./link";
import { MCP_ACCESS, MCP_INSTRUCTIONS, mcpTools } from "./mcp";

interface Hooks { now?: () => Date; fetchPage?: Get; kvitt?: Kvitt; ica?: Ica }

export function createApp(db: Db, config: Config, { now = () => new Date(), fetchPage, kvitt = createKvitt(config.kvitt), ica = createIca(db, config) }: Hooks = {}) {
  const kitchen = createKitchen(db);
  const auth = createAuth(db, config, { users, sessions });
  const guests = createGuests(kitchen, config);
  const day = () => today(now(), config.timeZone);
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

  const authed = new Hono<AuthEnv & { Variables: { hid: number; guest: boolean } }>();
  authed.use("*", async (c, next) => {
    const user = await auth.currentUser(c), guest = user ? null : await guests.current(c);
    const u = user ?? guest;
    if (!u) return c.json({ error: "unauthorized" }, 401);
    c.set("user", u);
    c.set("guest", !!guest);
    c.set("hid", kitchen.householdOf(u.id));
    await next();
  });
  /** Who is in the household, Kvitt and Claude: those take an account. A guest can do everything with recipes and weeks. */
  const account = createMiddleware<AuthEnv & { Variables: { guest: boolean } }>(async (c, next) => { if (c.get("guest")) throw new ApiError(403, "sign in to do this"); await next(); });
  for (const path of ["/kvitt", "/ica/*", "/household/invite", "/household/members/*", "/join/*", "/mcp/*"]) authed.use(path, account);
  authed.use("*", async (c, next) => (c.req.path.endsWith("/picture") ? tooLarge(MAX_PICTURE_BYTES) : tooLarge(512 * 1024))(c, next));

  authed.get("/state", (c) => {
    const hid = c.get("hid");
    return c.json({ me: c.get("user").id, members: kitchen.membersOf(hid), recipes: kitchen.list(hid), meals: kitchen.mealsOf(hid), notes: kitchen.notesOf(hid), kvitt: kvitt.on && !c.get("guest"), ica: !ica.on || c.get("guest") ? "off" : ica.connected(c.get("user").id) ? "connected" : "possible" } satisfies State);
  });

  authed.get("/export", (c) => {
    const hid = c.get("hid");
    return c.body(zipStream(exportFiles(kitchen.list(hid), kitchen.mealsOf(hid), kitchen.membersOf(hid), day(), (id) => kitchen.picture(hid, id))), 200, {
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
    if (p) kitchen.setPicture(c.get("hid"), id!, p);
    return c.json({ id });
  });
  authed.put("/recipes/:id", async (c) => {
    const id = readId(c.req.param("id"));
    kitchen.update(c.get("hid"), id, readRecipe(await body(c), kitchen.recipe(c.get("hid"), id)));
    return c.json({ id });
  });
  authed.delete("/recipes/:id", (c) => { kitchen.remove(c.get("hid"), readId(c.req.param("id"))); return c.json({ ok: true }); });
  authed.put("/recipes/:id/review", async (c) => { kitchen.review(c.get("hid"), readId(c.req.param("id")), c.get("user").id, readReview(await body(c))); return c.json({ ok: true }); });

  authed.get("/recipes/:id/picture", (c) => {
    const p = kitchen.picture(c.get("hid"), readId(c.req.param("id")));
    // The address has the picture's version in it (Recipe.picture).
    return c.body(new Uint8Array(p.data), 200, { "content-type": p.mime, "cache-control": "private, max-age=31536000, immutable", "x-content-type-options": "nosniff" });
  });
  authed.put("/recipes/:id/picture", async (c) => {
    const data = Buffer.from(await c.req.arrayBuffer());
    const mime = pictureType(data);
    if (!mime) throw bad("not a picture");
    kitchen.setPicture(c.get("hid"), readId(c.req.param("id")), { mime, data });
    return c.json({ ok: true });
  });
  authed.delete("/recipes/:id/picture", (c) => { kitchen.setPicture(c.get("hid"), readId(c.req.param("id")), null); return c.json({ ok: true }); });

  authed.post("/meals", async (c) => {
    const b = await body(c);
    const date = readDay(b.date);
    const id = kitchen.plan(c.get("hid"), { recipeId: readId(b.recipeId, "recipeId"), date, servings: readServings(b.servings), sent: b.cooked === true || date < day() });
    return c.json({ id });
  });
  authed.patch("/meals/:id", async (c) => { kitchen.move(c.get("hid"), readId(c.req.param("id")), readDay((await body(c)).date)); return c.json({ ok: true }); });
  authed.put("/days/:date", async (c) => { kitchen.setNote(c.get("hid"), readDay(c.req.param("date")), readNote((await body(c)).kind)); return c.json({ ok: true }); });
  authed.delete("/meals/:id", (c) => { kitchen.unplan(c.get("hid"), readId(c.req.param("id"))); return c.json({ ok: true }); });

  authed.get("/kvitt", async (c) => c.json({ households: kvitt.on ? await kvitt.households(c.get("user").sub) : [] }));
  /** The things for the meals, without what is at home, handed to `send`. The meals are marked first, so it is done once. */
  async function sendGoods(hid: number, b: Record<string, unknown>, send: (title: string, goods: Good[]) => Promise<unknown>): Promise<number> {
    if (!Array.isArray(b.mealIds) || !b.mealIds.length || b.mealIds.length > 100 || !Array.isArray(b.skip)) throw bad("mealIds and skip must be lists");
    const ids = [...new Set(b.mealIds.map((id) => readId(id, "mealIds")))];
    const skip = new Set(b.skip);
    const title = readText(b.title, "title", 100);
    if (!title) throw bad("title is required");
    const goods = shoppingList(kitchen.mealsOf(hid).filter((m) => ids.includes(m.id)), kitchen.list(hid)).filter((g) => !skip.has(g.key)).map((g) => ({ ...g, name: g.name.charAt(0).toLocaleUpperCase("sv") + g.name.slice(1) }));
    if (!kitchen.claim(hid, ids)) throw new ApiError(409, "the week has changed");
    if (goods.length) try { await send(title, goods); } catch (err) { kitchen.release(hid, ids); throw err; }
    return goods.length;
  }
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
  return app;
}
