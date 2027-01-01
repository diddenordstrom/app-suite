import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { Hono } from "hono";
import { sql } from "drizzle-orm";
import { afterEach, describe, expect, it, vi } from "vitest";
import { createDemo } from "@homelab/server-kit";
import { createApp } from "./app";
import { loadConfig } from "./config";
import { createDb } from "./db";
import { readers } from "./db/schema";
import { openDemo } from "./demo";
import { today } from "./viewer";
import type { BookPage, Club, Feed, GoalPage, Home, ListPage, Lists, Me, Numbers, Profile, SearchResult, SeriesPage, ShelfBook } from "../shared/api";

const dirs: string[] = [];
afterEach(() => { vi.restoreAllMocks(); for (const d of dirs.splice(0)) fs.rmSync(d, { recursive: true, force: true }); });

describe("the demo", () => {
  it("gives a visitor a club in the middle of a book, and calls nobody", async () => {
    const out = vi.spyOn(globalThis, "fetch");
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "hundora-demo-"));
    dirs.push(dir);
    const config = loadConfig({ AUTH_MODE: "oidc", OIDC_ISSUER: "https://i", OIDC_CLIENT_ID: "c" } as NodeJS.ProcessEnv);
    const real = createDb(":memory:");
    const app = new Hono();
    createDemo({ dir, secret: config.sessionSecret, secure: false, open: (file, fresh) => openDemo(file, fresh, config) }).mount(app);
    app.route("/", createApp(real, config));
    const cookie = (await app.request("/demo")).headers.get("set-cookie")!.split(";")[0];
    const get = async <T>(p: string) => {
      const r = await app.request(`/api${p}`, { headers: { cookie } });
      expect(r.status, p).toBe(200);
      return (await r.json()) as T;
    };

    const me = await get<Me>("/me");
    expect(me).toMatchObject({ authMode: "demo", me: { name: "Alex" }, clubs: [{ name: "Söndagsklubben" }] });
    const home = await get<Home>("/home");
    expect(home.picks[0].pick?.placard).toBeTruthy();
    expect(home.picks[0].next?.me).toBe(true);
    expect(home.popular.length).toBeGreaterThan(1);
    expect(home.verdicts).toHaveLength(3);
    expect((await get<Club>(`/clubs/${me.clubs[0].id}`)).meeting?.coming).toHaveLength(3);
    const page = await get<BookPage>(`/books/${home.picks[0].pick!.book.id}`);
    expect(page.slips.filter((s) => s.text !== null).length).toBeGreaterThan(2);
    expect(page.slips.filter((s) => s.text === null && !s.folded).length).toBeGreaterThan(1);
    expect(page.slips.filter((s) => s.mine && s.folded)).toMatchObject([{ text: null }]);
    expect(home.four).toMatchObject({ person: { name: "Ebba" }, books: [{}, {}, {}, {}] });
    expect((await get<Profile>(`/people/${me.me!.id}`)).four).toHaveLength(3);
    const glas = await get<BookPage>(`/books/${(await get<ShelfBook[]>("/shelf")).find((b) => b.book.title === "Doktor Glas")!.book.id}`);
    expect(glas.mine).toMatchObject({ again: true, rating: 9, earlier: [{ rating: 6 }] });
    expect(glas.verdicts.map((v) => v.hearts).sort()).toEqual([1, 2]);
    expect((await get<Feed>("/feed?scope=all")).items.length).toBeGreaterThan(5);
    expect((await get<ShelfBook[]>("/shelf")).length).toBeGreaterThan(4);
    expect(await get<SearchResult>("/books/search?q=glas")).toMatchObject({ books: [{ title: "Doktor Glas" }], found: [], partial: false });

    expect(await get<Numbers>("/numbers")).toMatchObject({ total: 5, times: 6, want: 2, lists: 2, hearts: 1 });
    expect(await get("/trending")).toEqual([]);

    const lists = await get<Lists>("/lists");
    expect(lists.mine.map((l) => l.count)).toEqual([2, 4, 2]);
    expect(lists.clubs).toMatchObject([{ kind: "next", count: 3 }, { kind: "together", count: 1 }]);
    expect(lists.all).toHaveLength(2);
    expect((await get<ListPage>(`/lists/${lists.all.find((l) => !l.mine)!.id}`)).items.filter((i) => i.whyHeld)).toHaveLength(1);
    expect((await get<GoalPage>(`/goals/${today().slice(0, 4)}`)).target).toBe(12);
    expect((await get<Club>(`/clubs/${me.clubs[0].id}`)).shelves.map((s) => s.person.name)).toEqual(["Ebba"]);
    const series = await get<SeriesPage>(`/series/${page.series!.id}`);
    expect(series.parts.map((p) => p.num)).toEqual([1, 1.5, 2, 3]);
    expect(series.parts.filter((p) => p.blurbFolded)).toHaveLength(3);

    expect(out).not.toHaveBeenCalled();
    expect(real.select({ n: sql<number>`count(*)` }).from(readers).get()!.n).toBe(0);
  });
});
