/** For tests: a small browser that keeps its cookies. */
import { expect } from "vitest";
import { createApp } from "./app";
import { loadConfig } from "./config";
import { noCatalogue, type Catalogue } from "./catalogue";
import { createDb, type Db } from "./db";
import { demoLibraries, type Libraries } from "./library";
import { createListening, type ListeningService } from "./listening";
import { today } from "./viewer";
import type { BookPage, Lists } from "../shared/api";

export const config = loadConfig({ AUTH_MODE: "dev" } as NodeJS.ProcessEnv);
export type App = ReturnType<typeof createApp>;

export function browser(app: App, cookies: Record<string, string> = {}) {
  const jar = new Map(Object.entries(cookies));
  const req = async (method: string, path: string, body?: unknown) => {
    const headers: Record<string, string> = { origin: config.publicUrl };
    if (jar.size) headers.cookie = [...jar].map(([k, v]) => `${k}=${v}`).join("; ");
    if (method !== "GET") headers["content-type"] = "application/json";
    const r = await app.request(`/api${path}`, { method, headers, body: method === "GET" ? undefined : JSON.stringify(body ?? {}) });
    for (const sc of r.headers.getSetCookie()) {
      const kv = sc.split(";")[0];
      const i = kv.indexOf("=");
      if (kv.slice(i + 1)) jar.set(kv.slice(0, i), kv.slice(i + 1)); else jar.delete(kv.slice(0, i));
    }
    return r;
  };
  const call = async <T>(method: string, path: string, body?: unknown, status = 200): Promise<T> => {
    const r = await req(method, path, body);
    const text = await r.text();
    expect(r.status, `${method} ${path}: ${text}`).toBe(status);
    return (r.headers.get("content-type")?.includes("json") ? JSON.parse(text) : text) as T;
  };
  return {
    jar, req,
    get: <T = unknown>(p: string, s?: number) => call<T>("GET", p, undefined, s),
    post: <T = unknown>(p: string, b?: unknown, s?: number) => call<T>("POST", p, b, s),
    put: <T = unknown>(p: string, b?: unknown, s?: number) => call<T>("PUT", p, b, s),
    patch: <T = unknown>(p: string, b?: unknown, s?: number) => call<T>("PATCH", p, b, s),
    del: <T = unknown>(p: string, s?: number) => call<T>("DELETE", p, undefined, s),
  };
}
export type Browser = ReturnType<typeof browser>;

/** Dev mode signs everybody in as the admin unless dev_anon is set, so everyone else has that. */
export const anon = (app: App) => browser(app, { dev_anon: "1" });

/** An admin with a club, and one phone for each name that joins it. */
export async function club(names: string[], { db = createDb(":memory:"), catalogue = noCatalogue, listening = createListening(db, config), libraries = demoLibraries() }: { db?: Db; catalogue?: Catalogue; listening?: ListeningService; libraries?: Libraries } = {}) {
  const app = createApp(db, config, catalogue, listening, libraries);
  const admin = browser(app);
  const { id } = await admin.post<{ id: number }>("/clubs", { name: "Torsdagsklubben" });
  const code = async () => (await admin.get<{ inviteUrl: string }>(`/clubs/${id}`)).inviteUrl.split("/").at(-1)!;
  const people: Browser[] = [];
  for (const name of names) {
    const b = anon(app);
    await b.post(`/in/${await code()}`, { name });
    people.push(b);
  }
  return { app, db, admin, id, code, people };
}

/** Everything a phone can ask for about a book and what is said of it. */
export async function everything(b: Browser, book: number, clubId: number) {
  const paths = [`/books/${book}`, `/books/${book}/ending`, `/clubs/${clubId}`, "/home", "/feed?scope=club", "/feed?scope=all", "/shelf", "/numbers", "/statistics", "/today", "/diary", "/hearts", "/me", "/me/export", "/books/search?q=grannen"];
  const { mine, clubs, all } = await b.get<Lists>("/lists");
  paths.push(...[...mine, ...clubs, ...all].map((l) => `/lists/${l.id}`), `/lists?book=${book}`, ...[1, 2, 3].map((id) => `/people/${id}`), "/goals", `/goals/${today().slice(0, 4)}`,
    "/stamps", "/loans", "/library", `/clubs/${clubId}/reach/${book}`, `/clubs/${clubId}/picks/${today().slice(0, 7)}`, ...[1, 2, 3].flatMap((id) => [`/loans/${id}`, `/books/${book}/longer/${id}`]));
  const { series } = await b.get<BookPage>(`/books/${book}`);
  if (series) paths.push(`/series/${series.id}`);
  return (await Promise.all(paths.map(async (p) => {
    const r = await b.req("GET", p);
    // The ending answers only for someone who has finished, a club only for its members, and a card or a long text only when there is one to see.
    if (!/ending|clubs|people|longer|loans\/\d/.test(p)) expect(r.status, p).toBe(200);
    return r.text();
  }))).join("\n");
}
