import dns from "node:dns";
import http from "node:http";
import https from "node:https";
import net from "node:net";
import type { Readable } from "node:stream";
import zlib from "node:zlib";

/**
 * Asking an address that a user gave, without letting it be used to reach this server, its containers or the home
 * network behind it. Every hop is checked, and names are checked when the connection is made.
 */

// One list each: a BlockList looks an IPv4 address up among the IPv6 ranges too, as ::ffff:a.b.c.d.
const inside = { ipv4: new net.BlockList(), ipv6: new net.BlockList() };
for (const [a, n] of [["0.0.0.0", 8], ["10.0.0.0", 8], ["100.64.0.0", 10], ["127.0.0.0", 8], ["169.254.0.0", 16], ["172.16.0.0", 12], ["192.0.0.0", 24], ["192.168.0.0", 16], ["198.18.0.0", 15], ["224.0.0.0", 3]] as const) inside.ipv4.addSubnet(a, n, "ipv4");
// The open IPv6 internet is 2000::/3; 6to4 and Teredo in it carry an IPv4 address.
for (const [a, n] of [["::", 3], ["4000::", 2], ["8000::", 1], ["2002::", 16], ["2001::", 32]] as const) inside.ipv6.addSubnet(a, n, "ipv6");
/** Everything that is not the open internet. What isn't an address counts as inside. */
export const isInside = (ip: string): boolean => {
  const v = net.isIP(ip);
  if (v === 0) return true;
  const kind = v === 6 ? "ipv6" : "ipv4";
  return inside[kind].check(ip, kind);
};

/** `inside`: it leads to the network behind this server. `failed`: no answer, or not one that can be read. */
export class OutsideError extends Error {
  constructor(readonly why: "inside" | "failed", message: string = why) { super(message); }
}

/** Asked when the connection is made, so a name can't point somewhere else after it was checked. */
const lookup: net.LookupFunction = (host, options, done) => {
  dns.lookup(host, { ...options, all: true }, (err, found) => {
    if (err) return done(err, "", 0);
    if (!found.length || found.some((f) => isInside(f.address))) return done(new OutsideError("inside"), "", 0);
    if (options.all) done(null, found); else done(null, found[0]!.address, found[0]!.family);
  });
};

export interface OutsideAsk { method?: string; headers?: Record<string, string>; body?: string; maxBytes: number; timeoutMs?: number; /** How many times it may be sent on. */ hops?: number }
export interface OutsideAnswer { url: string; status: number; type: string; data: Buffer }
export type Outside = (address: string, ask: OutsideAsk) => Promise<OutsideAnswer>;

/**
 * `trusted`: whole origins ("https://books.example.com") that whoever runs the server vouches for, and that may lie on
 * the inside. `anywhere` is for tests against a server of their own.
 */
export function createOutside({ trusted = [], anywhere = false }: { trusted?: string[]; anywhere?: boolean } = {}): Outside {
  const vouched = new Set(trusted.map((t) => new URL(t).origin));

  const once = (url: URL, ask: OutsideAsk, signal: AbortSignal) => new Promise<OutsideAnswer & { to?: string }>((resolve, reject) => {
    const host = url.hostname.replace(/^\[|\]$/g, "");
    const free = anywhere || vouched.has(url.origin);
    if (!/^https?:$/.test(url.protocol) || url.username || url.password) return reject(new OutsideError("failed", "not a web address"));
    if (!free && net.isIP(host) && isInside(host)) return reject(new OutsideError("inside"));
    const failed = (e: unknown) => reject(e instanceof OutsideError ? e : new OutsideError("failed", (e as Error).message));
    const req = (url.protocol === "https:" ? https : http).request(url, { method: ask.method ?? "GET", signal, agent: false, ...(!free && { lookup }), headers: { "accept-encoding": "gzip, br", ...ask.headers } }, (res) => {
      const status = res.statusCode ?? 0;
      const answer = { url: url.href, status, type: res.headers["content-type"] ?? "" };
      if (status >= 300 && status < 400 && res.headers.location) { res.destroy(); return resolve({ ...answer, data: Buffer.alloc(0), to: res.headers.location }); }
      const packed = res.headers["content-encoding"];
      let body: Readable = res;
      if (packed === "gzip" || packed === "br") { body = res.pipe(packed === "br" ? zlib.createBrotliDecompress() : zlib.createGunzip()); res.on("error", (e) => body.destroy(e)); }
      const parts: Buffer[] = [];
      let size = 0;
      body.on("data", (b: Buffer) => { size += b.length; if (size > ask.maxBytes) { failed(new Error("too big")); req.destroy(); body.destroy(); } else parts.push(b); });
      body.on("end", () => resolve({ ...answer, data: Buffer.concat(parts) }));
      body.on("error", failed);
      res.on("aborted", () => failed(new Error("aborted")));
    });
    req.on("error", failed);
    req.end(ask.body);
  });

  return async (address, ask) => {
    const signal = AbortSignal.timeout(ask.timeoutMs ?? 12_000);
    let url: URL;
    try { url = new URL(address); } catch { throw new OutsideError("failed", "not a web address"); }
    for (let hop = 0; hop <= (ask.hops ?? 0); hop++) {
      const { to, ...answer } = await once(url, ask, signal);
      if (to === undefined) return answer;
      try { url = new URL(to, url); } catch { break; }
    }
    throw new OutsideError("failed", "sent on");
  };
}
