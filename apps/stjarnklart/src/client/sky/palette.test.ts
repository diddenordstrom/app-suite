import fs from "node:fs";
import { describe, expect, it } from "vitest";
import { NAMES } from "./palette";

const css = fs.readFileSync("src/client/ui/tokens.css", "utf8"), [, dusk, red] = /:root \{([\s\S]*?)\n\}[\s\S]*?\[data-look="red"\] \{([\s\S]*?)\n\}/.exec(css)!;
const colors = (block: string) => new Map([...block.matchAll(/--([\w-]+): (#[0-9a-f]{6})/g)].map((m) => [m[1]!, m[2]!]));

describe("the colours of the sky", () => {
  // A canvas draws in black, without a word, with a colour that isn't there.
  it("are all there, in both looks", () => {
    for (const [name, block] of [["dusk", dusk!], ["red", red!]] as const) expect(NAMES.filter((n) => !colors(block).has(n)), name).toEqual([]);
  });
  it("have next to no green or blue in the red look, for eyes that are used to the dark", () => {
    for (const [name, hex] of colors(red!)) { const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)) as [number, number, number]; if (name !== "primary-foreground") expect(Math.max(g, b), `${name} ${hex}`).toBeLessThanOrEqual(r / 2); }
  });
});
