import crypto from "node:crypto";
import { eq } from "drizzle-orm";
import { createCipher } from "@homelab/server-kit";
import type { Db } from "./db";
import { icaAccounts } from "./db/schema";
import { ApiError } from "./http";

/**
 * ICA's shopping lists, over the undocumented API of ICA's own app. How it works was found out by others:
 * douglasstier/ha-ica, osterbergdesign/ICA_Lists_HA and kanylbullen/ica-mcp (all MIT). It can stop working any day,
 * so every failure says at which step, and Kvitt or a copied list is always the other way.
 *
 * The user's personnummer and PIN are used for one sign-in and never stored or logged. What is kept, encrypted, is the
 * refresh token that sign-in gives.
 */
const IMS = "https://ims.icagruppen.se";
// ICA moved to the first on 2026-10-29; the second still answers.
const HOSTS = ["https://apim-pub.gw.ica.se", "https://apimgw-pub.ica.se"];
const LISTS = "/sverige/digx/mobile/shoppinglistservice/v1/shoppinglists";
const REDIRECT = "icacurity://app";
const ACR = "urn:se:curity:authentication:html-form:IcaCustomers";
const AGENT = "recept/1.0";

interface Keys { clientId: string; clientSecret: string; refresh: string; access: string; expiresAt: number }
export interface IcaRow { text: string }

/** ICA needs the century: 10 digits become 12. null when the check digit says it was mistyped. */
export function fullNumber(v: string, year = new Date().getFullYear()): string | null {
  let n = v.replace(/\D/g, "");
  if (n.length === 10) n = `${Math.floor(year / 100) - (Number(n.slice(0, 2)) > year % 100 ? 1 : 0)}${n}`;
  if (n.length !== 12) return null;
  const sum = [...n.slice(2)].reduce((s, d, i) => { const p = Number(d) * (i % 2 ? 1 : 2); return s + (p > 9 ? p - 9 : p); }, 0);
  return sum % 10 === 0 ? n : null;
}

const failed = (step: string, what: string | number) => new ApiError(424, `ica: ${step} (${what})`);
const refused = () => new ApiError(400, "ica refused");
const signedOut = () => new ApiError(409, "ica signed out");
const decode = (s: string) => s.replace(/&(?:amp|#38);/g, "&").replace(/&(?:quot|#34);/g, '"').replace(/&#x([0-9a-f]+);/gi, (_, h: string) => String.fromCodePoint(parseInt(h, 16)));
function inputs(html: string): Record<string, string> {
  const out: Record<string, string> = {};
  for (const [tag] of html.matchAll(/<input\b[^>]*>/gi)) {
    const at = (name: string) => new RegExp(`\\b${name}\\s*=\\s*(?:"([^"]*)"|'([^']*)')`, "i").exec(tag);
    const name = at("name"), value = at("value");
    if (name) out[decode(name[1] ?? name[2]!)] = decode(value?.[1] ?? value?.[2] ?? "");
  }
  return out;
}

/** One sign-in, from start to end, with cookies of its own. Only ever talks to ICA's sign-in server. */
async function signIn(fetcher: typeof fetch, appSecret: string, number: string, pin: string): Promise<Keys> {
  const jar = new Map<string, string>();
  type Page = { status: number; text: string; to: string | null; state: string | null };
  async function go(step: string, method: string, address: string, init: { form?: Record<string, string>; json?: unknown; bearer?: string } = {}): Promise<Page> {
    let url = new URL(address, IMS), body: string | undefined, state: string | null = null;
    const headers: Record<string, string> = { "user-agent": AGENT };
    if (init.form) { body = new URLSearchParams(init.form).toString(); headers["content-type"] = "application/x-www-form-urlencoded"; }
    if (init.json) { body = JSON.stringify(init.json); headers["content-type"] = "application/json"; }
    if (init.bearer) headers.authorization = `Bearer ${init.bearer}`;
    for (let hop = 0; hop < 7; hop++) {
      let res: Response;
      try {
        res = await fetcher(url.href, { method, headers: { ...headers, ...(jar.size && { cookie: [...jar].map(([k, v]) => `${k}=${v}`).join("; ") }) }, body, redirect: "manual", signal: AbortSignal.timeout(15_000) });
      } catch { throw failed(step, "no answer"); }
      for (const c of res.headers.getSetCookie()) { const [pair] = c.split(";"); const i = pair!.indexOf("="); jar.set(pair!.slice(0, i), pair!.slice(i + 1)); }
      const to = res.headers.get("location");
      if (!to || res.status < 300 || res.status >= 400) return { status: res.status, text: await res.text(), to: null, state };
      if (to.startsWith(REDIRECT)) return { status: res.status, text: "", to, state };
      url = new URL(to, url);
      // The number and the PIN must not be led anywhere else.
      if (url.origin !== IMS) throw failed(step, "sent elsewhere");
      state = url.searchParams.get("state") ?? state;
      if (res.status < 307) { method = "GET"; body = undefined; delete headers["content-type"]; delete headers.authorization; }
    }
    throw failed(step, "round and round");
  }
  const json = (step: string, p: Page): Record<string, unknown> => { if (p.status !== 200 && p.status !== 201) throw failed(step, p.status); try { return JSON.parse(p.text) as Record<string, unknown>; } catch { throw failed(step, "not json"); } };
  const text = (step: string, o: Record<string, unknown>, key: string): string => { if (typeof o[key] !== "string" || !o[key]) throw failed(step, `no ${key}`); return o[key]; };

  // This installation makes itself known the way the app does when it is started for the first time.
  const boot = json("start", await go("start", "POST", "/oauth/v2/token", { form: { client_id: "ica-app-dcr-registration", client_secret: appSecret, grant_type: "client_credentials", scope: "dcr", response_type: "token" } }));
  const client = json("register", await go("register", "POST", "/register", { json: { software_id: "dcr-ica-app-template" }, bearer: text("start", boot, "access_token") }));
  const clientId = text("register", client, "client_id"), clientSecret = text("register", client, "client_secret"), scope = String(client.scope ?? "");

  const verifier = crypto.randomBytes(48).toString("hex");
  const asked = { client_id: clientId, scope, redirect_uri: REDIRECT, response_type: "code", code_challenge: crypto.createHash("sha256").update(verifier).digest("base64url"), code_challenge_method: "S256", prompt: "login", acr: ACR };
  const form = await go("open", "GET", `/oauth/v2/authorize?${new URLSearchParams(asked)}`);
  if (form.status !== 200) throw failed("open", form.status);

  const hidden = inputs(form.text);
  const done = await go("sign in", "POST", "/authn/authenticate/IcaCustomers", { form: { ...hidden, userName: number, password: pin } });
  let back = done.to;
  if (!back) {
    if (done.status >= 500) throw failed("sign in", done.status);
    const { token, state } = inputs(done.text);
    // Refused: the same form comes again. Never tried twice, as ICA locks accounts after too many.
    if (!token) throw refused();
    back = (await go("allow", "POST", `/oauth/v2/authorize?${new URLSearchParams({ client_id: clientId, forceAuthN: "true", acr: ACR })}`, { form: { token, state: state || form.state || "" } })).to;
  }
  const code = back && new URL(back).searchParams.get("code");
  if (!code) throw failed("allow", "no code");
  const keys = json("finish", await go("finish", "POST", "/oauth/v2/token", { form: { code, client_id: clientId, client_secret: clientSecret, grant_type: "authorization_code", scope, response_type: "token", code_verifier: verifier, redirect_uri: REDIRECT } }));
  return { clientId, clientSecret, refresh: text("finish", keys, "refresh_token"), access: text("finish", keys, "access_token"), expiresAt: Date.now() + Number(keys.expires_in ?? 900) * 1000 };
}

export function createIca(db: Db, config: { sessionSecret: string; icaAppSecret: string }, fetcher: typeof fetch = fetch) {
  const cipher = createCipher(config.sessionSecret);
  const read = (userId: number): Keys | null => {
    const row = db.select().from(icaAccounts).where(eq(icaAccounts.userId, userId)).get();
    if (!row) return null;
    // Written with another SESSION_SECRET: the same as not being connected.
    try { return JSON.parse(cipher.decrypt(row.keys)) as Keys; } catch { return null; }
  };
  const write = (userId: number, k: Keys) => { const keys = cipher.encrypt(JSON.stringify(k)); db.insert(icaAccounts).values({ userId, keys, updatedAt: Date.now() }).onConflictDoUpdate({ target: icaAccounts.userId, set: { keys, updatedAt: Date.now() } }).run(); };
  const disconnect = (userId: number) => { db.delete(icaAccounts).where(eq(icaAccounts.userId, userId)).run(); };

  // A refresh token works once: two at the same time would sign the user out.
  const renewing = new Map<number, Promise<string>>();
  function access(userId: number, anew = false): Promise<string> {
    const k = read(userId);
    if (!k) throw signedOut();
    if (!anew && k.expiresAt > Date.now() + 60_000) return Promise.resolve(k.access);
    const going = renewing.get(userId) ?? (async () => {
      let res: Response;
      try {
        res = await fetcher(`${IMS}/oauth/v2/token`, {
          method: "POST", redirect: "error", signal: AbortSignal.timeout(15_000), body: new URLSearchParams({ grant_type: "refresh_token", refresh_token: k.refresh }).toString(),
          headers: { "user-agent": AGENT, "content-type": "application/x-www-form-urlencoded", authorization: `Basic ${Buffer.from(`${k.clientId}:${k.clientSecret}`).toString("base64")}` },
        });
      } catch { throw failed("renew", "no answer"); }
      if (res.status === 400 || res.status === 401) { disconnect(userId); throw signedOut(); }
      const t = (await res.json().catch(() => ({}))) as { access_token?: string; refresh_token?: string; expires_in?: number };
      if (!res.ok || !t.access_token) throw failed("renew", res.status);
      write(userId, { ...k, access: t.access_token, refresh: t.refresh_token ?? k.refresh, expiresAt: Date.now() + (t.expires_in ?? 900) * 1000 });
      return t.access_token;
    })().finally(() => renewing.delete(userId));
    renewing.set(userId, going);
    return going;
  }

  let host = 0;
  async function api(userId: number, step: string, method: string, path: string, body?: unknown, tries = 0): Promise<unknown> {
    const token = await access(userId, tries === 1);
    const ask = (h: number) => fetcher(`${HOSTS[h]}${LISTS}${path}`, {
      method, redirect: "error", signal: AbortSignal.timeout(15_000), headers: { "user-agent": AGENT, accept: "application/json", authorization: `Bearer ${token}`, ...(body !== undefined && { "content-type": "application/json" }) },
      body: body === undefined ? undefined : JSON.stringify(body),
    }).catch(() => null);
    let res = await ask(host);
    // Only reading looks for the other host: a write that got no answer may have been done.
    if (method === "GET" && (!res || res.status === 404)) { const other = await ask(1 - host); if (other?.ok) { host = 1 - host; res = other; } }
    if (!res) throw failed(step, "no answer");
    if (res.status === 401 && tries === 0) return api(userId, step, method, path, body, 1);
    if (!res.ok) throw failed(step, res.status === 451 ? "451, only from Sweden" : res.status);
    const text = await res.text();
    try { return text ? (JSON.parse(text) as unknown) : null; } catch { return null; }
  }

  return {
    on: !!config.icaAppSecret,
    connected: (userId: number) => read(userId) !== null,
    async connect(userId: number, number: string, pin: string): Promise<void> { write(userId, await signIn(fetcher, config.icaAppSecret, number, pin)); },
    disconnect,
    /** Adds to the list with that name, or makes it. All rows go in one call, so there is no half list. */
    async send(userId: number, title: string, rows: IcaRow[]): Promise<void> {
      const at = new Date().toISOString().replace(/\.\d+Z$/, "Z"), newId = () => crypto.randomUUID().toUpperCase();
      const got = (await api(userId, "read the lists", "GET", "")) as { shoppingLists?: unknown } | unknown[] | null;
      const lists = (Array.isArray(got) ? got : got?.shoppingLists) as { offlineId?: string; title?: string }[] | undefined;
      if (!Array.isArray(lists)) throw failed("read the lists", "unknown answer");
      let id = lists.find((l) => l.title?.trim() === title && l.offlineId)?.offlineId;
      if (!id) {
        id = newId();
        await api(userId, "make the list", "POST", "", { offlineId: id, title, commentText: "", sortingStore: 0, rows: [], latestChange: at });
      }
      // A negative sourceId is free text; ICA sorts it by itself.
      await api(userId, "add to the list", "POST", `/${encodeURIComponent(id)}/sync`, { createdRows: rows.map((r, i) => ({ offlineId: newId(), productName: r.text, sourceId: -(i + 1), isStrikedOver: false, recipes: [], latestChange: at })) });
    },
  };
}
export type Ica = ReturnType<typeof createIca>;
