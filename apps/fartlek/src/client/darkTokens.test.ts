import { readFileSync } from "node:fs";
import { expect, test } from "vitest";
import { darkTokenRule } from "./darkTokens";

const read = (p: string) => readFileSync(new URL(p, import.meta.url), "utf8");

test("ui/wrapped-dark.css has the dark value of every light-dark token", () => {
  const rule = darkTokenRule([read("../../../../packages/ui/src/skymning.css"), read("./ui/tokens.css")]);
  expect(read("./ui/wrapped-dark.css")).toBe(`/* Generated: npm run wrapped:dark -w apps/fartlek (see darkTokens.ts). */\n${rule}`);
});
