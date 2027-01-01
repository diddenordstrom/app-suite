// Bundle an app's server for production. Run from the app folder (npm run build:server).
// Everything the server imports goes into one file, npm packages included, so the image needs no
// node_modules of its own. See docs/decisions/server-bundle.md.
import { build } from "esbuild";
import fs from "node:fs";
import path from "node:path";
import process from "node:process";

const OUT = "dist/server";
const target = `${process.platform}-${process.arch}`;

// Packages with compiled code can't go into a JavaScript file. The ones a server uses are copied next to
// the bundle, where Node finds them, with only the files they need to run on this platform.
const NATIVE = {
  "better-sqlite3": [{ name: "better-sqlite3", files: ["package.json", "LICENSE", "lib", `prebuilds/${target}.node`] }],
  sharp: ["sharp", "@img/colour", "detect-libc", "semver", `@img/sharp-${target}`, `@img/sharp-libvips-${target}`].map((name) => ({ name })),
};

fs.rmSync(OUT, { recursive: true, force: true });

const { metafile } = await build({
  entryPoints: ["src/server/index.ts"],
  bundle: true,
  platform: "node",
  format: "esm",
  target: "node22",
  outfile: `${OUT}/index.js`,
  external: Object.keys(NATIVE),
  // CommonJS packages call require("tty") and the like, which an ES module doesn't have by itself.
  banner: { js: 'import { createRequire as __createRequire } from "node:module";\nconst require = __createRequire(import.meta.url);' },
  metafile: true,
  logLevel: "info",
});

const imported = new Set(Object.values(metafile.outputs).flatMap((o) => o.imports.filter((i) => i.external).map((i) => i.path)));
for (const [name, parts] of Object.entries(NATIVE)) {
  if (!imported.has(name)) continue;
  for (const part of parts) copyPackage(part);
}

function copyPackage({ name, files = ["."] }) {
  const from = ["node_modules", "../../node_modules"].map((d) => path.join(d, name)).find((d) => fs.existsSync(d));
  if (!from) throw new Error(`${name} is not installed, but the server needs it`);
  for (const f of files) fs.cpSync(path.join(from, f), path.join(OUT, "node_modules", name, f), { recursive: true });
}
