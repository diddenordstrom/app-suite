/**
 * Stands in for Fartlek's server: answers its API calls from the recording (recording/api.json) and sets the
 * clock to the day it was made. Import before anything from Fartlek.
 */
import recording from "./recording/api.json";
import { t, type MsgKey } from "../i18n";

export const TODAY = recording.today;
export const ACTIVITY = recording.activity;

/** The demo's own names (the seed mixes English and Swedish), shown in the page's language. */
const NAMES: Record<string, MsgKey> = {
  "Base": "fartlek.landing.demo.base",
  "Build": "fartlek.landing.demo.build",
  "Marathon-specific": "fartlek.landing.demo.specific",
  "Taper": "fartlek.landing.demo.taper",
  "Long run": "fartlek.landing.demo.longRun",
  "Easy run": "fartlek.landing.demo.easyRun",
  "Tröskel 3x2 km": "fartlek.landing.demo.threshold",
  "Commute ride": "fartlek.landing.demo.commute",
  "Demo Marathon": "fartlek.landing.demo.marathon",
  "Demo Half": "fartlek.landing.demo.half",
};
const localize = (_: string, v: unknown) => (typeof v === "string" && Object.hasOwn(NAMES, v) ? t(NAMES[v]) : v);

const USER = { user: { id: 1, sub: "demo", email: null, name: "Demo" }, authMode: "demo", isAdmin: false };
const responses: Record<string, unknown> = { ...recording.responses, "/auth/me": USER };

const RealDate = Date;
const offset = RealDate.parse(`${TODAY}T13:10:00Z`) - RealDate.now();
globalThis.Date = class extends RealDate {
  constructor(...args: unknown[]) {
    if (args.length) super(...(args as [number])); else super(RealDate.now() + offset);
  }
  static now() { return RealDate.now() + offset; }
} as DateConstructor;

const realFetch = globalThis.fetch.bind(globalThis);
globalThis.fetch = async (input, init) => {
  const url = new URL(input instanceof Request ? input.url : input, location.href);
  if (url.origin !== location.origin || !url.pathname.startsWith("/api/")) return realFetch(input, init);
  const path = url.pathname.slice(4) + url.search;
  if (init?.method && init.method !== "GET") return new Response("{}");
  if (!(path in responses)) {
    console.warn(`Fartlek demo: no recorded answer for ${path}`);
    return new Response("{}", { status: 404 });
  }
  return new Response(JSON.stringify(responses[path], localize));
};

// Hints Fartlek shows once per device: they would point at things that cannot be pressed here.
try {
  for (const key of ["fartlek.plan.dragHintSeen", "fartlek.seen:/stats"]) localStorage.setItem(key, "1");
} catch { /* storage blocked: the hints just show */ }
