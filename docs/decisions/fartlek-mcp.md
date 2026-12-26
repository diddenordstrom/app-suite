---
title: Fartlek over MCP, so Claude can read the training data
summary: Why Fartlek has its own small OAuth server and a read-only MCP endpoint instead of handing Claude Pocket ID tokens or an API key, what it exposes, and how to connect and revoke
type: decision
status: accepted
updated: 2026-12-26
---

# Fartlek over MCP, so Claude can read the training data

## Decision

- Fartlek serves a **read-only MCP endpoint** (`POST /mcp`, Streamable HTTP) and a small **OAuth 2.1 authorization server** (`/oauth/register`, `/oauth/authorize`, `/oauth/token`, discovery under `/.well-known/`). Claude adds it as a custom connector at `https://<host>/mcp` and signs in the way the app always does, through Pocket ID.
- The code is generic and lives in `packages/server-kit` (`oauth.ts`, `mcp.ts`); Fartlek only lists its tools in [`mcp.ts`](../../apps/fartlek/src/server/mcp.ts). Another app can connect the same way by adding the three OAuth tables and its own tool list.
- Tools are calls to the app's own GET routes with the connected user: `get_methodology`, `get_today`, `list_activities`, `get_activity`, `get_stats`, `get_trends`, `get_plan`, `get_races`, `get_profile`, `get_gym` (gym statistics, recent sessions, own routines and exercises, since 2026-12-07). Nothing writes, and the Garmin and intervals.icu keys are not reachable.
- **Each user reaches only their own data.** A token belongs to exactly one user (the one who pressed Allow), and every tool runs the app's own routes as that user, so another user's connection sees only theirs and an activity id from someone else is simply "not found". `mcp.test.ts` checks this with two users, including concurrent calls.
- **Off in production unless `MCP_ENABLED=true`**, and never in demo mode. The deployed Fartlek has it set as a plain line in [deploy/compose.yml](../../deploy/compose.yml) (not a Komodo variable: it is no secret); `PUBLIC_URL` there must be the public origin, as the OAuth URLs derive from it.

## The methodology tool

`get_methodology` returns a fixed text from [`methodology.ts`](../../apps/fartlek/src/server/methodology.ts): what easy score, load, fitness and form mean, the plan's rules (spike, ramp, post-race recovery, week-level adaptation), how readiness is built and how to read one run. It is the same for every user and holds no personal data. Its job is to let a model judge sessions with the app's yardsticks instead of generic ones; the server's `instructions` tell the client to read it first. It is hand-kept next to the constants it names, so a change to those rules should update it. *Amended 2026-12-07:* its numbers (spike, growth, form bands, sport factors, on-track share, readiness pain limits and more) are read from the constants in a template literal, so they can't drift; and the growth sentence, which said 10 % over the two weeks before and a 100 → 110 % ramp, now states the engine's rule (+10 % on the week or the three-week mean, +2.5 km at low volume, the 1.3 km ramp, re-entry up to +30 %, +17.5 % in an A marathon's build weeks).

What stays out of the repo: a runner's goals, injuries and preferences. Those go in the client's own prompt (a Claude project) or, later, in per-user coaching notes in the database.

## How a connection works

1. Claude registers itself (dynamic client registration, public client, PKCE with S256 only).
2. `/oauth/authorize` sends a signed-out user through `/api/auth/login` (Pocket ID) and back, then shows an Allow page naming the client.
   The page's `form-action` has to allow the client's address as well as its own: Chrome checks the redirect after the form against it, and with only `'self'` nothing happens on Allow (found 2026-12-26).
3. Claude exchanges the code for an access token (1 h) and a refresh token (90 days, rotated on use). Tokens are stored as SHA-256 hashes.
4. `GET /api/mcp/connections` lists the clients a user has connected and `DELETE /api/mcp/connections/:clientId` ends one. There is no screen for this yet.

## Reasons

- **Why not Pocket ID as the authorization server directly.** Claude's connectors expect dynamic client registration and a resource that validates the token it is handed. That would tie Fartlek to how Pocket ID issues access tokens and audiences, and a Pocket ID token would give full access with no way to limit it to reading. With its own server, sign-in is still Pocket ID, the token is read-only and revocable per client, and nothing depends on Pocket ID's feature set.
- **Why MCP and not a plain REST API with a key.** Claude on the web and in the apps connects to MCP servers, not to arbitrary REST APIs. The tools reuse the REST handlers, so what Claude sees matches what the app shows.
- Anyone can register a client, as dynamic registration allows, but a client gets nothing until a signed-in user presses Allow; redirect URIs must be https (http only on localhost) and match exactly.

## Open

- A Settings section listing connections with a revoke button (the endpoints exist).
- Per-user coaching notes in the database (goals, injury history), which needs a write scope.
- Whether to add write tools later (move a workout, mark a session skipped). Not before reading has proved useful; they would need their own scope.
