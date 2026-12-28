// Takes the pictures on the first page from the app itself, so that they are what one gets. See README.md.
/* global process, console, document, setTimeout, Buffer */
import { writeFile } from "node:fs/promises";
import path from "node:path";
import { createRequire } from "node:module";

// The names of pictures after the address take only those.
const only = process.argv.slice(3);
const { chromium } = createRequire(import.meta.url)("playwright");
const base = process.argv[2] ?? "http://localhost:5250", out = path.resolve(import.meta.dirname, "../public/wall");
const whole = { x: 0, y: 0, w: 1, h: 1, wide: 700, high: 980 };
/** The splatter alone, or with its lines, cut to a square around it (shares of the print). */
const square = { x: 0.04, y: 0.08, w: 0.92, h: 0.657, wide: 600, high: 600 };
const splatter = (colour) => ["/kebnekaise", `?motiv=splatter&vag=ingen${colour ? `&farg=${colour}` : ""}`];
const PICTURES = {
  kebnekaise: ["/kebnekaise", "?motiv=splatter", whole, "all"],
  kungsleden: ["/kungsleden", "?farg=isbjorn", whole, "all"],
  galdhopiggen: ["/galdhopiggen", "?motiv=splatter&farg=padda", whole, "all"],
  stadjan: ["/stadjan", "?farg=rav", whole, "all"],
  treparksmotet: ["/treparksmotet", "", whole, "all"],
  sonfjallet: ["/sonfjallet", "?farg=padda", whole, "all"],
  flera: ["/flera", "?berg=kungsleden-1,kungsleden-2,kungsleden-3,kungsleden-4&farg=isbjorn", whole, "all"],
  nationalparker: ["/nationalparker", "", whole, "all"],
  "nationalparker-alla": ["/nationalparker", "?visa=alla&farger=utter,isbjorn,padda,rav,humla", whole, "all"],
  skorpionen: ["/stjarntecken/skorpionen", "?bakgrund=terrakotta", whole, "all"],
  lejonet: ["/stjarntecken/lejonet", "", whole, "all"],
  tvillingarna: ["/stjarntecken/tvillingarna", "?bakgrund=midnatt", whole, "all"],
  "foto-dass": ["/foto/dass", "", whole, "all"],
  farg: [...splatter(), { ...square, wide: 900, high: 900 }, "paint"],
  "farg-utter": [...splatter(), square, "lines"],
  "farg-isbjorn": [...splatter("isbjorn"), square, "lines"],
  "farg-padda": [...splatter("padda"), square, "lines"],
  "farg-gravling": [...splatter("gravling"), square, "lines"],
  "farg-rav": [...splatter("rav"), square, "lines"],
  "farg-humla": [...splatter("humla"), square, "lines"],
};

const browser = await chromium.launch({ executablePath: process.env.CHROMIUM });
await Promise.all(Object.entries(PICTURES).filter(([name]) => !only.length || only.includes(name)).map(async ([name, [place, query, cut, what]]) => {
  const page = await browser.newPage({ viewport: { width: 1500, height: 1000 }, colorScheme: "light" });
  await page.goto(`${base}${place}${query}`);
  await page.locator('[data-painted="yes"]').waitFor({ timeout: 60_000 });
  // Drawn large and scaled down, in the page: a canvas can write webp by itself.
  const data = await page.locator('[data-painted="yes"]').evaluate(async (box, { cut, what }) => {
    box.style.cssText = "position:fixed;left:0;top:0;width:1400px;height:1960px;z-index:99";
    await new Promise((r) => setTimeout(r, 1500));
    const to = Object.assign(document.createElement("canvas"), { width: cut.wide, height: cut.high }), c = to.getContext("2d");
    c.fillStyle = what === "all" ? "#fbf9f5" : "#ffffff";
    c.fillRect(0, 0, cut.wide, cut.high);
    c.imageSmoothingQuality = "high";
    // The paint first, then the lines, the route and the words.
    const layers = [...box.querySelectorAll("canvas")].slice(0, { paint: 1, lines: 2, all: 9 }[what]);
    layers.forEach((from, i) => {
      c.globalCompositeOperation = i ? "source-over" : "multiply";
      c.drawImage(from, from.width * cut.x, from.height * cut.y, from.width * cut.w, from.height * cut.h, 0, 0, cut.wide, cut.high);
    });
    return to.toDataURL("image/webp", 0.85);
  }, { cut, what });
  await writeFile(path.join(out, `${name}.webp`), Buffer.from(data.split(",")[1], "base64"));
  console.log(name);
}));
await browser.close();
