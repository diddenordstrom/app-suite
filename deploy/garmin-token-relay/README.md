# Garmin token relay

A Cloudflare Worker that makes Fartlek's daily Garmin token request from another address, for when Garmin refuses the personal API key from the server but accepts it elsewhere. Background: [docs/decisions/fartlek-connectors.md](../../docs/decisions/fartlek-connectors.md).

## Set up

1. Cloudflare → Workers & Pages → Create → "Hello World" Worker, named e.g. `garmin-token-relay`. Replace its code with [worker.js](worker.js) and deploy.
2. Make a secret: `openssl rand -hex 32`. On the Worker, Settings → Variables and Secrets → add `RELAY_SECRET` (type Secret) with it.
3. In Komodo, add two variables: `GARMIN_RELAY_SECRET` (secret, the same value) and `GARMIN_TOKEN_URL` (the Worker's URL, `https://garmin-token-relay.<account>.workers.dev`). [app-suite.toml](../komodo/app-suite.toml) passes them to Fartlek; redeploy.
4. In Fartlek, save the Garmin key again (Settings → Garmin → Replace API key): that request goes through the relay, and clears any back-off.

The Worker also answers with `x-relay-egress-ip` (its outgoing address, from api.ipify.org) and `x-relay-colo` (Cloudflare's data centre); Fartlek logs both with every token request. After changing [worker.js](worker.js), paste it into the Worker again and deploy.

To stop using it, comment the two lines out in app-suite.toml and redeploy.

## Check it

From any computer (it answers 407 without the right secret, 401 for a wrong key, 200 with a token):

```bash
read -rs "S?Relay secret: " && echo && curl -s -o /dev/null -w "%{http_code}\n" -X POST -H "X-Relay-Secret: $S" -H "Authorization: ApiKey wrong-key" https://garmin-token-relay.<account>.workers.dev; unset S
```
