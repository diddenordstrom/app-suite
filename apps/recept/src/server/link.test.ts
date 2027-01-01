import http from "node:http";
import type { AddressInfo } from "node:net";
import zlib from "node:zlib";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { isInside } from "@homelab/server-kit";
import { createGet, get, pictureType, recipeIn } from "./link";

const page = (ld: unknown, type = "application/ld+json") => `<html><head><script type="${type}">${typeof ld === "string" ? ld : JSON.stringify(ld)}</script></head></html>`;
const base = { "@type": "Recipe", name: "Linsgryta", recipeIngredient: ["3 dl röda linser", "salt"], recipeInstructions: "Koka." };
const read = (ld: unknown, tags?: string[]) => recipeIn(page(ld), "https://www.mat.example/recept/linsgryta", tags);

describe("a recipe in a page", () => {
  it("is found in a graph, with sections, times and a picture", () => {
    expect(read({ "@graph": [{ "@type": "WebPage" }, {
      ...base, "@type": ["Recipe"], name: "Linsgryta &amp; lime", totalTime: "PT1H15M", recipeYield: ["6", "6 portioner"], keywords: "Vego, Middag", image: [{ url: "/bild.jpg" }],
      recipeInstructions: [{ "@type": "HowToSection", itemListElement: [{ "@type": "HowToStep", text: "1. Hacka <b>löken</b>." }] }, { "@type": "HowToStep", text: "Koka i 20&nbsp;minuter." }],
    }] }, ["vego", "soppa"])).toEqual({
      title: "Linsgryta & lime", minutes: 75, difficulty: null, servings: 6, tags: ["vego"], source: "mat.example", sourceUrl: "https://www.mat.example/recept/linsgryta", imageUrl: "https://www.mat.example/bild.jpg",
      ingredients: [{ amount: 3, unit: "dl", name: "röda linser", step: null }, { amount: null, unit: "", name: "salt", step: null }], steps: ["Hacka löken.", "Koka i 20 minuter."],
    });
  });
  it("adds preparing and cooking when there is no total, and splits a text into steps", () => {
    expect(read({ ...base, prepTime: "PT10M", cookTime: "PT20M", recipeInstructions: "<p>Hacka.</p><p>Koka.</p>" })).toMatchObject({ minutes: 30, servings: 4, steps: ["Hacka.", "Koka."] });
  });
  it("takes out headings that stand among both ingredients and steps", () => {
    const r = read({ ...base, recipeIngredient: ["Sås", "2 dl grädde"], recipeInstructions: [{ text: "Sås" }, { text: "Vispa." }] })!;
    expect([r.ingredients.map((i) => i.name), r.steps]).toEqual([["grädde"], ["Vispa."]]);
  });
  it("copes with an encoded script type, line breaks in the JSON and a broken script before it", () => {
    const ld = JSON.stringify(base).replace("Koka.", "Koka\n länge.");
    expect(recipeIn(page("{oops") + page(ld, "application/ld&#x2B;json"), "https://a.example/")?.steps).toEqual(["Koka länge."]);
  });
  it("is null when there is none", () => {
    expect(read({ "@type": "Article", name: "Nytt om mat" })).toBeNull();
    expect(recipeIn("<html></html>", "https://a.example/")).toBeNull();
  });
});

describe("fetching", () => {
  it("knows the inside from the internet", () => {
    for (const ip of ["127.0.0.1", "10.1.2.3", "172.20.0.5", "192.168.1.1", "169.254.169.254", "100.64.0.1", "0.0.0.0", "::1", "::ffff:10.0.0.1", "fd00::1", "fe80::1", "64:ff9b::a00:1", "2002:a00:1::", "nonsense"]) expect(isInside(ip), ip).toBe(true);
    for (const ip of ["1.1.1.1", "93.184.216.34", "2606:4700::1111"]) expect(isInside(ip), ip).toBe(false);
  });
  it.each(["http://127.0.0.1/", "http://localhost/", "http://[::1]/", "http://2130706433/", "https://a.example:8080/", "https://u:p@a.example/", "file:///etc/passwd", "ftp://a.example/"])("refuses %s", async (url) => {
    await expect(get(url, 1000)).rejects.toMatchObject({ status: 424 });
  });
  describe("from a server", () => {
    const server = http.createServer((req, res) => {
      if (req.url === "/moved") return res.writeHead(302, { location: "/page" }).end();
      if (req.url === "/round") return res.writeHead(302, { location: "/round" }).end();
      if (req.url === "/page") return res.writeHead(200, { "content-type": "text/html", "content-encoding": "gzip" }).end(zlib.gzipSync("smörgås"));
      if (req.url === "/bomb") return res.writeHead(200, { "content-encoding": "gzip" }).end(zlib.gzipSync(Buffer.alloc(1_000_000)));
      if (req.url === "/broken") return res.writeHead(200, { "content-encoding": "gzip" }).end("not gzip");
      return res.writeHead(404).end();
    });
    let base = "";
    beforeAll(async () => { await new Promise<void>((r) => server.listen(0, "127.0.0.1", r)); base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`; });
    afterAll(() => { server.close(); });
    it("follows on and unpacks", async () => {
      const page = await createGet(true)(`${base}/moved`, 1000);
      expect([page.url, page.data.toString()]).toEqual([`${base}/page`, "smörgås"]);
    });
    it.each(["/bomb", "/round", "/broken", "/gone"])("gives up on %s", async (path) => { await expect(createGet(true)(base + path, 1000)).rejects.toMatchObject({ status: 424 }); });
  });
  it("tells a picture by what is in it", () => {
    expect(pictureType(Buffer.from([0xff, 0xd8, 0xff, 0xe0]))).toBe("image/jpeg");
    expect(pictureType(Buffer.from("<svg onload='x'>"))).toBeNull();
  });
});

it("finds how hard a recipe is where the site keeps it, and leaves it when the word is unknown", () => {
  const page = (own: object, after = "") => `<script type="application/ld+json">${JSON.stringify({ "@type": "Recipe", name: "Paj", recipeIngredient: ["2 ägg"], ...own })}</script>${after}`;
  const level = (html: string) => recipeIn(html, "https://mat.example/")!.difficulty;
  expect([level(page({ difficulty: "Medel" })), level(page({}, '<script>var x = {"difficulty":"Enkel"}, y = {"difficulty":"Avancerad"}</script>')), level(page({}, '<script>"{\\"difficulty\\":\\"Avancerad\\"}"</script>'))]).toEqual(["medium", "easy", "hard"]);
  expect([level(page({})), level(page({ difficulty: "Kul" }))]).toEqual([null, null]);
});
