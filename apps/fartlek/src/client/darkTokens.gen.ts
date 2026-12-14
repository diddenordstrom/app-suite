import { readFileSync, writeFileSync } from "node:fs";
import { darkTokenRule } from "./darkTokens";

const read = (p: string) => readFileSync(new URL(p, import.meta.url), "utf8");
const rule = darkTokenRule([read("../../../../packages/ui/src/skymning.css"), read("./ui/tokens.css")]);
writeFileSync(new URL("./ui/wrapped-dark.css", import.meta.url), `/* Generated: npm run wrapped:dark -w apps/fartlek (see darkTokens.ts). */\n${rule}`);
