/** For tests: a small browser that keeps its cookies. */
import { expect } from "vitest";
import { createApp } from "./app";
import { loadConfig } from "./config";
import { noCatalogue, type Catalogue } from "./catalogue";
import { createDb, type Db } from "./db";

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
export async function club(names: string[], { db = createDb(":memory:"), catalogue = noCatalogue }: { db?: Db; catalogue?: Catalogue } = {}) {
  const app = createApp(db, config, catalogue);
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
