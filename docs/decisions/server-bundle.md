---
title: Each app's server is one bundled file, so the image carries no node_modules
summary: Why esbuild now bundles npm packages into each app's server, how packages with compiled code are handled, what it saved in disk and memory, and why the apps still run as separate containers
type: decision
status: accepted
updated: 2027-01-01
---

# Each app's server is one bundled file, so the image carries no node_modules

## Decision

[`scripts/build-server.mjs`](../../scripts/build-server.mjs) bundles everything an app's server imports into `dist/server/index.js`, npm packages included. Packages with compiled code (`better-sqlite3`, and `sharp` in Autarki) can't go into a JavaScript file; the script copies them to `dist/server/node_modules`, with only the files for the platform it runs on. The image is Node plus the app's `dist` and `drizzle`.

Each app is still bundled by itself and has its own image, container and database.

## Why

The suite runs on a small, old machine with little memory. Workspaces share one `node_modules`, so every image carried every app's packages, browser libraries and binaries for other systems included.

| | Before | After |
| --- | --- | --- |
| Recept's image on top of `node:26-slim` | 205 MB | 5 MB |
| All 14 images on top of it | about 2.9 GB (from two measured) | about 120 MB |
| Memory for all 14 apps at rest, Node 26 | 510 MB | about 370 MB |

Measured on a development machine; the memory is each process's private memory.

## How it works

- **CommonJS packages** call `require("tty")` and the like, which an ES module lacks. This is what crashed the images once (see [ci-image-smoke.md](ci-image-smoke.md)). The bundle starts with a `require` made by `createRequire`.
- **A new package with compiled code** must be added to `NATIVE` in the script. Forgetting it fails the build or the smoke test.
- **Don't load a package through `createRequire` in an app:** esbuild doesn't see it, so it is missing in the image.
- **Not minified:** it made no measurable difference to memory, and stack traces stay readable.
- **`sideEffects: false` in server-kit** lets an app leave out the parts it doesn't use, such as SQLite in Brygga. Its modules must therefore do nothing just by being imported.
- **`npm ci --ignore-scripts`** in the Dockerfile: the compiled packages come ready-made, so the build stage needs no Python or C++ compiler.

Container logs are capped at two files of 5 MB each in [`deploy/compose.yml`](../../deploy/compose.yml), since Docker sets no limit itself.

## Passed over

- **All apps in one process:** about 100 MB at rest in a rough test, but one crash takes down every app, and an app is no longer simple to add or remove.
- **Node flags that keep the heap small** (`--max-semi-space-size`, `--max-old-space-size`): they would save another 25 MB or so at rest, but cost about 25% more processor time on Fartlek's heavy pages.
