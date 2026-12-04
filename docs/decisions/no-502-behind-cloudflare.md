---
title: Apps never answer 502 or 504 themselves
summary: Cloudflare replaces an origin 502/504 with its own HTML page, so upstream failures use 424 and the client tolerates non-JSON answers
type: decision
status: accepted
updated: 2026-12-04
---

The apps sit behind a Cloudflare tunnel. When the origin answers 502 or 504, Cloudflare swaps the body for its own HTML error page, so a JSON `{ error }` never reaches the browser and the client showed "JSON Parse error: Unrecognized token '<'".

- A route whose outside service failed (Garmin sync, lap or detail downloads in Fartlek) answers **424** with `{ error }`, never 502 or 504.
- The client's `api()` ([http.ts](../../apps/fartlek/src/client/http.ts)) turns a body that is not JSON into "Request failed (status)" instead of a parse error, for the answers a proxy still makes itself (timeouts, restarts).

Found in December 2026, when Garmin answered the token exchange from the homelab with an empty HTTP 500 while the same key and request got 200 from another network. Garmin seems to answer a refused caller with a bare 5xx rather than 403 or 429, so the token error now says Garmin is refusing the server and the key is fine ([garmin.ts](../../apps/fartlek/src/server/providers/garmin.ts)).
