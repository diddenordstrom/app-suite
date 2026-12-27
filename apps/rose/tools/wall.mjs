// Takes the pictures on the first page from the app itself, so that they are what one gets. See README.md.
/* global process, console, document, setTimeout, Buffer */
import path from "node:path";
import { createRequire } from "node:module";

const { chromium } = createRequire(import.meta.url)("playwright");
const base = process.argv[2] ?? "http://localhost:5250";
const out = path.resolve(import.meta.dirname, "../public/wall");
const WALL = { kungsleden: "", galdhopiggen: "?motiv=linjer", kebnekaise: "?profil=1", stadjan: "" };

const browser = await chromium.launch({ executablePath: process.env.CHROMIUM });
await Promise.all(Object.entries(WALL).map(async ([place, query]) => {
  const page = await browser.newPage({ viewport: { width: 1500, height: 1000 }, colorScheme: "light" });
  await page.goto(`${base}/${place}${query}`);
  const print = page.locator('main [role="img"]');
  await print.locator("canvas").nth(1).waitFor();
  // Drawn large and scaled down, in the page: a canvas can write webp by itself.
  const data = await print.evaluate(async (box) => {
    box.style.cssText = "position:fixed;left:0;top:0;width:1200px;height:1680px;z-index:99";
    await new Promise((r) => setTimeout(r, 1500));
    const to = Object.assign(document.createElement("canvas"), { width: 600, height: 840 }), c = to.getContext("2d");
    c.fillStyle = "#fff";
    c.fillRect(0, 0, 600, 840);
    c.imageSmoothingQuality = "high";
    for (const from of box.querySelectorAll("canvas")) c.drawImage(from, 0, 0, 600, 840);
    return to.toDataURL("image/webp", 0.82);
  });
  const { writeFile } = await import("node:fs/promises");
  await writeFile(path.join(out, `${place}.webp`), Buffer.from(data.split(",")[1], "base64"));
  console.log(place);
}));
await browser.close();
