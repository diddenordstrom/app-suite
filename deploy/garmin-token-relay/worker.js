/* global TextEncoder, crypto, Response, fetch */
/**
 * Cloudflare Worker that sends Fartlek's Garmin token request from Cloudflare's addresses instead of
 * the server's, for when Garmin refuses the API key from the server (docs/decisions/fartlek-connectors.md).
 * One request a day per user; the data calls still go straight from the server.
 *
 * Settings on the Worker: RELAY_SECRET (a secret, the same value as Fartlek's GARMIN_RELAY_SECRET).
 * It only ever calls Garmin's token endpoint, and only for a caller that knows the secret.
 */
const GARMIN_TOKEN = "https://personal.connectapi.garmin.com/personalapitoken-service/personal-api/personal-api-key/token";

async function sameSecret(a, b) {
  const enc = new TextEncoder();
  const [x, y] = await Promise.all([crypto.subtle.digest("SHA-256", enc.encode(a)), crypto.subtle.digest("SHA-256", enc.encode(b))]);
  return crypto.subtle.timingSafeEqual(x, y);
}

export default {
  async fetch(req, env) {
    if (req.method !== "POST") return new Response("", { status: 405 });
    // 407, not 401/403: Fartlek reads those as "Garmin rejected the key".
    if (!env.RELAY_SECRET || !(await sameSecret(req.headers.get("x-relay-secret") ?? "", env.RELAY_SECRET))) return new Response("", { status: 407 });
    const auth = req.headers.get("authorization") ?? "";
    if (!auth.startsWith("ApiKey ")) return new Response("", { status: 400 });
    const r = await fetch(GARMIN_TOKEN, { method: "POST", headers: { Accept: "*/*", Authorization: auth } });
    return new Response(r.body, { status: r.status, headers: { "content-type": r.headers.get("content-type") ?? "text/plain" } });
  },
};
