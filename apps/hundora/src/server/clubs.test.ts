import { Hono } from "hono";
import { setSignedCookie } from "hono/cookie";
import { afterEach, describe, expect, it, vi } from "vitest";
import { createApp } from "./app";
import { addMember } from "./clubs";
import { createDb } from "./db";
import { clubs, sessions, users } from "./db/schema";
import { anon, browser, club, config } from "./testing";
import { createReader } from "./viewer";
import type { Club, Invite, Joined, Me } from "../shared/api";

afterEach(() => { vi.useRealTimers(); });
const at = (iso: string) => { vi.useFakeTimers({ toFake: ["Date"] }); vi.setSystemTime(new Date(iso)); };

describe("getting in", () => {
  it("lets a stranger in with a club's link and a name, and nothing without it", async () => {
    at("2027-01-05T12:00:00Z");
    const { app, id, code } = await club(["Vera"]);
    const b = anon(app);
    expect((await b.get<Me>("/me")).me).toBeNull();
    await b.get(`/clubs/${id}`, 401);
    await b.post("/clubs", { name: "Egen" }, 401);
    await b.get("/in/fel", 404);

    const invite = await b.get<Invite>(`/in/${await code()}`);
    expect(invite).toMatchObject({ club: "Torsdagsklubben", from: "Dev", member: false });
    expect(invite.people).toEqual([{ name: "Dev", month: "2027-01" }, { name: "Vera", month: "2027-02" }]);

    await b.post(`/in/${await code()}`, { name: " " }, 400);
    expect(await b.post<Joined>(`/in/${await code()}`, { name: "Alex" })).toEqual({ clubId: id, name: "Alex", month: "2027-03" });
    expect(await b.get<Me>("/me")).toMatchObject({ me: { name: "Alex" }, clubs: [{ id }], signedIn: false });
    // Opening the link again changes nothing.
    await b.post(`/in/${await code()}`, {});
    expect((await b.get<Club>(`/clubs/${id}`)).members).toHaveLength(3);
  });

  it("sends the recovery link's owner back in on another phone, by opening or pasting it", async () => {
    const { app, people: [vera] } = await club(["Vera"]);
    const { url } = await vera.get<{ url: string }>("/me/link");
    const opened = anon(app);
    expect((await opened.req("GET", new URL(url).pathname.slice(4))).headers.get("location")).toBe("/");
    expect((await opened.get<Me>("/me")).me?.name).toBe("Vera");
    const pasted = anon(app);
    await pasted.post("/recover", { link: `${url}` });
    expect((await pasted.get<Me>("/me")).me?.name).toBe("Vera");

    // A new link shuts the others out, and keeps the phone that asked for it.
    await vera.post("/me/link");
    expect((await vera.get<Me>("/me")).me?.name).toBe("Vera");
    expect((await opened.get<Me>("/me")).me).toBeNull();
    await anon(app).post("/recover", { link: url }, 404);
  });

  it("doesn't take a cookie it hasn't signed", async () => {
    const { app, people: [vera] } = await club(["Vera"]);
    const token = (await vera.get<{ url: string }>("/me/link")).url.split("/").at(-1)!;
    expect((await browser(app, { dev_anon: "1", reader: token }).get<Me>("/me")).me).toBeNull();
  });

  it("keeps the shelf of someone who came by a link and then signs in", async () => {
    const db = createDb(":memory:");
    const app = createApp(db, config);
    const host = createReader(db, "Vera");
    const row = db.insert(clubs).values({ name: "A", inviteCode: "kod", turnMonth: "2027-01", createdAt: 1 }).returning().get();
    addMember(db, row, host.id, true);
    const b = anon(app);
    await b.post("/in/kod", { name: "Alex" });
    b.jar.delete("dev_anon");
    expect(await b.get<Me>("/me")).toMatchObject({ me: { name: "Alex" }, signedIn: true, clubs: [{ name: "A" }] });
    // From now on signing in is enough, on any phone.
    expect((await browser(app).get<Me>("/me")).me?.name).toBe("Alex");
  });

  it("doesn't let an account in that isn't the admin's", async () => {
    const db = createDb(":memory:");
    const oidc = { ...config, authMode: "oidc" as const, oidc: { issuer: "https://i", clientId: "c", clientSecret: "" } };
    const app = createApp(db, oidc);
    db.insert(users).values({ sub: "x", name: "Fia Ek", createdAt: 1 }).run();
    db.insert(sessions).values({ id: "sid", userId: 1, expiresAt: Date.now() + 60_000 }).run();
    const sign = async (name: string, value: string) => {
      const a = new Hono();
      a.get("/", async (c) => { await setSignedCookie(c, name, value, oidc.sessionSecret); return c.text(""); });
      return (await a.request("/")).headers.get("set-cookie")!.split(";")[0].split("=").slice(1).join("=");
    };
    const sid = await sign("sid", "sid");
    const plain = browser(app, { sid, grp: await sign("grp", JSON.stringify({ sub: "x", groups: ["fartlek"] })) });
    expect(await plain.get<Me>("/me")).toMatchObject({ signedIn: true, me: null, mayStartClub: false });
    await plain.get("/feed?scope=all", 401);
    await plain.post("/clubs", { name: "Min" }, 401);
    const admin = browser(app, { sid, grp: await sign("grp", JSON.stringify({ sub: "x", groups: ["admin"] })) });
    expect(await admin.get<Me>("/me")).toMatchObject({ me: { name: "Fia" }, mayStartClub: true });
  });
});

describe("a club", () => {
  it("isn't there for someone outside it", async () => {
    const { app, people: [vera, sixten], admin, id: cid } = await club(["Vera", "Sixten"]);
    await anon(app).get(`/clubs/${cid}`, 401);
    await vera.del(`/clubs/${cid}/members/3`, 403);
    await admin.del(`/clubs/${cid}/members/3`);
    await sixten.get(`/clubs/${cid}`, 404);
    // Outside every club: the own shelf is left, and no way to start a club to get back in.
    expect(await sixten.get<Me>("/me")).toMatchObject({ me: { name: "Sixten" }, clubs: [], mayStartClub: false });
    await sixten.post("/clubs", { name: "Min" }, 403);
  });

  it("changes the link when asked, and when someone is removed", async () => {
    const { app, admin, id, code, people: [vera] } = await club(["Vera"]);
    const old = await code();
    await vera.post(`/clubs/${id}/link`);
    await anon(app).get(`/in/${old}`, 404);
    const next = await code();
    await admin.del(`/clubs/${id}/members/2`);
    await vera.post(`/in/${next}`, {}, 404);
  });

  it("hands over to the one who has been there longest, and goes away with the last", async () => {
    const { admin, id, people: [vera, sixten], code } = await club(["Vera", "Sixten"]);
    const link = await code();
    await admin.post(`/clubs/${id}/leave`);
    expect((await vera.get<Club>(`/clubs/${id}`)).host).toBe(true);
    expect((await sixten.get<Club>(`/clubs/${id}`)).host).toBe(false);
    await vera.post(`/clubs/${id}/leave`);
    await sixten.post(`/clubs/${id}/leave`);
    await vera.get(`/in/${link}`, 404);
  });

  it("moves the turns on with the months", async () => {
    at("2026-12-28T12:00:00Z");
    const { admin, id } = await club(["Vera", "Sixten"]);
    const turns = async () => (await admin.get<Club>(`/clubs/${id}`)).turns.map((t) => `${t.person.name} ${t.month}`);
    expect(await turns()).toEqual(["Dev 2027-01", "Vera 2027-02", "Sixten 2027-03"]);
    at("2027-02-01T12:00:00Z");
    expect(await turns()).toEqual(["Vera 2027-02", "Sixten 2027-03", "Dev 2027-04"]);
    at("2027-07-01T12:00:00Z");
    expect(await turns()).toEqual(["Dev 2027-07", "Vera 2027-08", "Sixten 2027-09"]);
  });
});
