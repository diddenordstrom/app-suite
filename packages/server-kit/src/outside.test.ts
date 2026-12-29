import http from "node:http";
import type { AddressInfo } from "node:net";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createOutside, isInside } from "./outside";

describe("asking an address that a user gave", () => {
  const seen: { url?: string; key?: string; body: string }[] = [];
  const server = http.createServer((req, res) => {
    let body = "";
    req.on("data", (d) => { body += d; }).on("end", () => {
      seen.push({ url: req.url, key: req.headers.authorization, body });
      if (req.url === "/moved") return res.writeHead(302, { location: "/there" }).end();
      if (req.url === "/no") return res.writeHead(401).end("nej");
      res.writeHead(200, { "content-type": "text/plain" }).end("hej");
    });
  });
  let base = "";
  beforeAll(async () => { await new Promise<void>((r) => server.listen(0, "127.0.0.1", r)); base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`; });
  afterAll(() => { server.close(); });
  const ask = { maxBytes: 100 };

  it("knows the inside from the internet", () => {
    for (const ip of ["127.0.0.1", "10.1.2.3", "192.168.1.1", "169.254.169.254", "::1", "::ffff:10.0.0.1", "fd00::1", "nonsense"]) expect(isInside(ip), ip).toBe(true);
    for (const ip of ["1.1.1.1", "2606:4700::1111"]) expect(isInside(ip), ip).toBe(false);
  });
  it("never reaches the inside, whatever it is called", async () => {
    for (const url of [base, base.replace("127.0.0.1", "localhost"), base.replace("127.0.0.1", "2130706433"), "http://[::1]/", "http://192.168.1.1:8080/"]) await expect(createOutside()(url, ask), url).rejects.toMatchObject({ why: "inside" });
    expect(seen).toEqual([]);
    for (const url of ["file:///etc/passwd", "https://u:p@a.example/", "nonsense"]) await expect(createOutside()(url, ask), url).rejects.toMatchObject({ why: "failed" });
  });
  it("reaches an origin that is vouched for, and only that one", async () => {
    const get = createOutside({ trusted: [`${base}/somewhere`] });
    expect(await get(`${base}/x`, { ...ask, method: "POST", headers: { authorization: "nyckel" }, body: "{}" })).toMatchObject({ status: 200, type: "text/plain", data: Buffer.from("hej") });
    expect(seen.at(-1)).toEqual({ url: "/x", key: "nyckel", body: "{}" });
    await expect(get(base.replace("127.0.0.1", "localhost"), ask)).rejects.toMatchObject({ why: "inside" });
  });
  it("isn't sent on unless it may, tells the status, and gives up on what is too big", async () => {
    const get = createOutside({ anywhere: true });
    await expect(get(`${base}/moved`, ask)).rejects.toMatchObject({ why: "failed" });
    expect(await get(`${base}/moved`, { ...ask, hops: 1 })).toMatchObject({ url: `${base}/there`, status: 200 });
    expect((await get(`${base}/no`, ask)).status).toBe(401);
    await expect(get(base, { maxBytes: 2 })).rejects.toMatchObject({ why: "failed" });
  });
});
