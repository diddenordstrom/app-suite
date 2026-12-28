import crypto from "node:crypto";
import Database from "better-sqlite3";
import { drizzle } from "drizzle-orm/better-sqlite3";
import { integer, sqliteTable } from "drizzle-orm/sqlite-core";
import { Hono } from "hono";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createPasskeys, passkeyTables } from "./passkeys";

const b64 = (b: Buffer | Uint8Array) => Buffer.from(b).toString("base64url");
const sha = (b: Buffer | string) => crypto.createHash("sha256").update(b).digest();

/** Just enough CBOR to write what a phone sends: small numbers, strings, bytes and maps. */
function cbor(v: number | string | Buffer | Map<unknown, unknown>): Buffer {
  const head = (type: number, n: number) => (n < 24 ? Buffer.from([(type << 5) | n]) : n < 256 ? Buffer.from([(type << 5) | 24, n]) : Buffer.from([(type << 5) | 25, n >> 8, n & 255]));
  if (typeof v === "number") return v >= 0 ? head(0, v) : head(1, -1 - v);
  if (typeof v === "string") return Buffer.concat([head(3, Buffer.byteLength(v)), Buffer.from(v)]);
  if (Buffer.isBuffer(v)) return Buffer.concat([head(2, v.length), v]);
  return Buffer.concat([head(5, v.size), ...[...v].flatMap(([k, x]) => [cbor(k as number), cbor(x as number)])]);
}

/** A phone with one passkey in it. */
function phone({ origin = "https://bok.example", rp = "bok.example", verified = true } = {}) {
  const { privateKey, publicKey } = crypto.generateKeyPairSync("ec", { namedCurve: "P-256" });
  const id = crypto.randomBytes(16);
  let counter = 0;
  const { x, y } = publicKey.export({ format: "jwk" }) as { x: string; y: string };
  const cose = cbor(new Map<unknown, unknown>([[1, 2], [3, -7], [-1, 1], [-2, Buffer.from(x, "base64url")], [-3, Buffer.from(y, "base64url")]]));
  const authData = (flags: number, more = Buffer.alloc(0)) => {
    const n = Buffer.alloc(4);
    n.writeUInt32BE(counter);
    return Buffer.concat([sha(rp), Buffer.from([flags | (verified ? 4 : 0)]), n, more]);
  };
  const client = (type: string, challenge: string) => Buffer.from(JSON.stringify({ type, challenge, origin, crossOrigin: false }));
  return {
    counting(n: number) { counter = n; },
    create(o: { challenge: string }) {
      const data = authData(0x41, Buffer.concat([Buffer.alloc(16), Buffer.from([0, id.length]), id, cose]));
      return {
        id: b64(id), rawId: b64(id), type: "public-key", clientExtensionResults: {},
        response: { clientDataJSON: b64(client("webauthn.create", o.challenge)), attestationObject: b64(cbor(new Map<unknown, unknown>([["fmt", "none"], ["attStmt", new Map()], ["authData", data]]))), transports: ["internal"] },
      };
    },
    get(o: { challenge: string }) {
      const c = client("webauthn.get", o.challenge);
      const data = authData(0x01);
      return {
        id: b64(id), rawId: b64(id), type: "public-key", clientExtensionResults: {},
        response: { clientDataJSON: b64(c), authenticatorData: b64(data), signature: b64(crypto.sign("sha256", Buffer.concat([data, sha(c)]), privateKey)) },
      };
    },
  };
}

function setup() {
  const sqlite = new Database(":memory:");
  sqlite.pragma("foreign_keys = ON");
  sqlite.exec(`create table people (id integer primary key);
    create table passkeys (id text primary key, owner_id integer not null references people(id) on delete cascade, public_key blob not null, counter integer not null, transports text not null, created_at integer not null, last_used_at integer);
    insert into people values (1), (2);`);
  const people = sqliteTable("people", { id: integer("id").primaryKey() });
  const keys = createPasskeys(drizzle(sqlite), { publicUrl: "https://bok.example", production: true, sessionSecret: "s" }, passkeyTables(people), { name: "Bok" });
  const app = new Hono();
  app.post("/new/:owner", async (c) => c.json(await keys.registrationOptions(c, { id: Number(c.req.param("owner")), name: "Vera" })));
  app.post("/save/:owner", async (c) => c.json(await keys.register(c, Number(c.req.param("owner")), await c.req.json())));
  app.post("/ask", async (c) => c.json(await keys.signInOptions(c)));
  app.post("/in", async (c) => c.json(await keys.signIn(c, await c.req.json())));
  /** One browser: keeps the flow's cookie. */
  const browser = () => {
    let cookie = "";
    return async <T>(path: string, body: unknown = {}): Promise<T> => {
      const r = await app.request(path, { method: "POST", headers: { cookie, "content-type": "application/json" }, body: JSON.stringify(body) });
      const set = r.headers.get("set-cookie");
      if (set) cookie = set.split(";")[0];
      return (await r.json()) as T;
    };
  };
  return { sqlite, keys, browser };
}
type Options = { challenge: string; user: { id: string }; excludeCredentials: { id: string }[] };

describe("passkeys", () => {
  beforeEach(() => { vi.spyOn(console, "warn").mockImplementation(() => {}); });
  afterEach(() => { vi.restoreAllMocks(); vi.useRealTimers(); });

  it("saves one, and lets its owner in on it from another browser", async () => {
    const { keys, browser } = setup();
    const p = phone();
    const b = browser();
    const o = await b<Options>("/new/1");
    expect(await b("/save/1", p.create(o))).toBe(true);
    expect(keys.count(1)).toBe(1);
    const other = browser();
    expect(await other("/in", p.get(await other<Options>("/ask")))).toBe(1);
    expect(keys.list(1)[0].lastUsedAt).toBeGreaterThan(0);
    // Asked again, it names what is already there and has the same user, so the phone doesn't make a second one.
    const again = await b<Options>("/new/1");
    expect(again.excludeCredentials).toHaveLength(1);
    expect(again.user.id).toBe(o.user.id);
    expect((await b<Options>("/new/2")).user.id).not.toBe(o.user.id);
  });

  it("takes an answer once, from the browser that asked, and in time", async () => {
    const { browser } = setup();
    const p = phone();
    const b = browser();
    await b("/save/1", p.create(await b<Options>("/new/1")));
    const answer = p.get(await b<Options>("/ask"));
    expect(await browser()("/in", answer)).toBeNull();
    expect(await b("/in", answer)).toBe(1);
    expect(await b("/in", answer)).toBeNull();
    const late = p.get(await b<Options>("/ask"));
    vi.useFakeTimers({ toFake: ["Date"], now: Date.now() + 6 * 60_000 });
    expect(await b("/in", late)).toBeNull();
  });

  it("refuses another site, a phone that didn't check who held it, a stranger's key and a wrong signature", async () => {
    const { keys, browser } = setup();
    const b = browser();
    for (const p of [phone({ origin: "https://evil.example" }), phone({ rp: "evil.example" }), phone({ verified: false })]) {
      expect(await b("/save/1", p.create(await b<Options>("/new/1")))).toBe(false);
    }
    expect(keys.count(1)).toBe(0);
    const p = phone();
    expect(await b("/in", p.get(await b<Options>("/ask")))).toBeNull();
    await b("/save/1", p.create(await b<Options>("/new/1")));
    const a = p.get(await b<Options>("/ask"));
    a.response.signature = phone().get({ challenge: "x" }).response.signature;
    expect(await b("/in", a)).toBeNull();
  });

  it("only saves for the owner who asked, and never takes over somebody's", async () => {
    const { keys, browser } = setup();
    const b = browser();
    const p = phone();
    expect(await b("/save/2", p.create(await b<Options>("/new/1")))).toBe(false);
    expect(await b("/save/1", p.create(await b<Options>("/new/1")))).toBe(true);
    expect(await b("/save/2", p.create(await b<Options>("/new/2")))).toBe(false);
    expect(await b("/in", p.get(await b<Options>("/ask")))).toBe(1);
    // An answer to signing in is not an answer to saving.
    expect(await b("/save/1", phone().create(await b<Options>("/ask")))).toBe(false);
    expect(keys.remove(2, keys.list(1)[0].id)).toBe(false);
    expect(keys.remove(1, keys.list(1)[0].id)).toBe(true);
    expect(await b("/in", p.get(await b<Options>("/ask")))).toBeNull();
  });

  it("refuses a counter that has gone back, and takes one that stays at zero", async () => {
    const { browser } = setup();
    const b = browser();
    const p = phone();
    await b("/save/1", p.create(await b<Options>("/new/1")));
    expect(await b("/in", p.get(await b<Options>("/ask")))).toBe(1);
    expect(await b("/in", p.get(await b<Options>("/ask")))).toBe(1);
    p.counting(9);
    expect(await b("/in", p.get(await b<Options>("/ask")))).toBe(1);
    p.counting(4);
    expect(await b("/in", p.get(await b<Options>("/ask")))).toBeNull();
  });

  it("goes away with its owner", async () => {
    const { sqlite, keys, browser } = setup();
    const b = browser();
    await b("/save/1", phone().create(await b<Options>("/new/1")));
    sqlite.exec("delete from people where id = 1");
    expect(keys.count(1)).toBe(0);
  });
});
