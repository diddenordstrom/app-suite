import { and, desc, eq } from "drizzle-orm";
import { Hono } from "hono";
import { localNow, startTicker, type AuthEnv, type Push, type PushLang, type PushMessage } from "@homelab/server-kit";
import type { Db } from "./db";
import * as t from "./db/schema";
import * as repo from "./repo";
import { ctxFor, stepMatchFor, weekSummaries } from "./analysis";
import type { SyncRunner } from "./sync";
import { localTimeIn } from "../shared/dates";
import { fmtClock, fmtDist, fmtDuration, toUserDist, type Units } from "../shared/format";
import { POST_RUN, postRunParts, type PostRunParts } from "../shared/postrun";
import { stepSummary } from "../shared/stepmatch";
import { isRunType } from "../shared/types";

/*
 * The notification after a run (docs/decisions/fartlek-post-run-push.md). Fartlek syncs only on a visit, so for
 * runners with a device subscribed and a source connected it looks at the source's newest runs every 20 minutes
 * in the day (one request, the first page). A run that started in the last few hours and isn't stored yet starts a
 * full sync, and the newest such run goes out as a notification that opens it. A run that came in on a visit is
 * already stored, so a runner who opened the app gets none.
 */

const TEXT = {
  sv: {
    title: {
      race: "🏁 Grattis till loppet!", long: "💪 Långpasset är klart!", threshold: "🔥 Starkt jobbat!", intervals: "🔥 Starkt jobbat!",
      easy: "👏 Bra pass!", short: "👍 Bra kämpat!", extra: "⚡ Bonuspass!", free: "👏 Bra pass!",
    },
    type: { easy: "Lugnt", long: "Långpass", threshold: "Tröskel", intervals: "Intervaller", race: "Lopp" },
    run: "Löpning", on: "på", of: "av",
    planned: ", enligt plan.", reps: ", {done} av {total} drag i fart.", short: ". Varje pass räknas.", extra: ", utöver planen.",
  },
  en: {
    title: {
      race: "🏁 Congrats on the race!", long: "💪 Long run done!", threshold: "🔥 Strong work!", intervals: "🔥 Strong work!",
      easy: "👏 Nice run!", short: "👍 Good effort!", extra: "⚡ Bonus run!", free: "👏 Nice run!",
    },
    type: { easy: "Easy", long: "Long run", threshold: "Threshold", intervals: "Intervals", race: "Race" },
    run: "Run", on: "in", of: "of",
    planned: ", as planned.", reps: ", {done} of {total} reps on target.", short: ". Every run counts.", extra: ", on top of the plan.",
  },
} as const;

type RunType = keyof (typeof TEXT)["sv"]["type"];

export function postRunText(p: PostRunParts, activityId: string, lang: PushLang, units: Units): PushMessage {
  const d = TEXT[lang];
  const runType = p.type && p.type in d.type ? (p.type as RunType) : null;
  const titleKey = p.kind === "planned" ? runType ?? "free" : p.kind;
  const what = runType ? d.type[runType] : d.run;
  const km = fmtDist(p.km, units, 1);
  const time = p.type === "race" ? fmtClock(p.durationS) : fmtDuration(p.durationS);
  const body =
    p.kind === "short" && p.plannedKm ? `${what} ${toUserDist(p.km, units).toFixed(1)} ${d.of} ${fmtDist(p.plannedKm, units, p.plannedKm % 1 ? 1 : 0)}${d.short}`
    : p.kind === "short" ? `${what} ${km} ${d.on} ${time}${d.short}`
    : p.kind === "planned" && p.reps ? `${what} ${km} ${d.on} ${time}${d.reps.replace("{done}", String(p.reps.done)).replace("{total}", String(p.reps.total))}`
    : p.kind === "planned" ? `${what} ${km} ${d.on} ${time}${d.planned}`
    : p.kind === "extra" ? `${km} ${d.on} ${time}${d.extra}`
    : `${km} ${d.on} ${time}.`;
  return { title: d.title[titleKey], body, url: `/activities/${encodeURIComponent(activityId)}`, tag: "fartlek-run" };
}

/** What would go out for this stored activity right now, or null when it isn't stored. */
export function postRunFor(db: Db, userId: number, activityId: string): { parts: PostRunParts; units: Units } | null {
  const a = repo.getActivity(db, userId, activityId);
  if (!a) return null;
  const ctx = ctxFor(db, userId);
  const week = weekSummaries(ctx, a.date, a.date)[0];
  const sessions = week?.sessions ?? [];
  const s = sessions.find((x) => x.activity?.id === a.id);
  const reps = s?.workout.steps ? stepSummary(stepMatchFor(ctx, a, s.workout.steps, s.workout.date)) : null;
  return { parts: postRunParts(a, sessions, reps), units: ctx.settings.units };
}

const enabledFor = (db: Db, userId: number) => db.select().from(t.postRunPush).where(eq(t.postRunPush.userId, userId)).get()?.enabled ?? true;
const stored = (db: Db, userId: number, id: string) =>
  !!db.select({ id: t.activities.id }).from(t.activities).where(and(eq(t.activities.userId, userId), eq(t.activities.id, id))).get();

export function createPostRun(db: Db, push: Push, syncer: SyncRunner, now: () => Date = () => new Date()) {
  const lastLook = new Map<number, number>();

  async function tick() {
    for (const userId of push.subscribedUsers()) {
      if (!enabledFor(db, userId) || !syncer.source(userId)) continue;
      const at = now();
      if (at.getTime() - (lastLook.get(userId) ?? 0) < POST_RUN.pollMin * 60_000) continue;
      const tz = repo.getSettings(db, userId).timezone;
      const hour = Number(localNow(at, tz).time.slice(0, 2));
      if (hour < POST_RUN.fromHour || hour >= POST_RUN.toHour) continue;
      lastLook.set(userId, at.getTime());
      const provider = syncer.provider(userId);
      if (!provider) continue;
      let list;
      try {
        list = await provider.activities(0);
      } catch (e) {
        console.warn(`post-run look failed: ${(e as Error).message}`);
        continue;
      }
      const since = localTimeIn(tz, at.getTime() - POST_RUN.freshHours * 3600_000);
      const fresh = list.filter((a) => a.startTimeLocal && isRunType(a.typeKey) && a.startTimeLocal >= since && !stored(db, userId, a.id))
        .sort((a, b) => b.startTimeLocal.localeCompare(a.startTimeLocal));
      if (!fresh.length) continue;
      // The full sync brings the laps and stream, so the run can be held against the plan. A failed sync tries again next look.
      const out = await syncer.run(userId);
      if (!out?.ok) continue;
      // A run the sync left out (the same run already here from another source) is not news.
      const run = fresh.find((a) => stored(db, userId, a.id));
      const m = run && postRunFor(db, userId, run.id);
      if (!run || !m) continue;
      await push.sendTo(userId, (lang) => postRunText(m.parts, run.id, lang, m.units));
    }
  }

  function routes() {
    const r = new Hono<AuthEnv>();
    r.get("/push/after-run", (c) => c.json({ enabled: enabledFor(db, c.get("user").id) }));
    r.put("/push/after-run", async (c) => {
      const b = await c.req.json().catch(() => ({})) as { enabled?: unknown };
      if (typeof b.enabled !== "boolean") return c.json({ error: "enabled must be true or false" }, 400);
      const userId = c.get("user").id;
      db.insert(t.postRunPush).values({ userId, enabled: b.enabled }).onConflictDoUpdate({ target: t.postRunPush.userId, set: { enabled: b.enabled } }).run();
      return c.json({ enabled: b.enabled });
    });
    /** The latest run's notification, now, to every device: to see what it says. */
    r.post("/push/after-run/test", async (c) => {
      const userId = c.get("user").id;
      const last = db.select({ id: t.activities.id }).from(t.activities)
        .where(and(eq(t.activities.userId, userId), eq(t.activities.isRun, true))).orderBy(desc(t.activities.startTimeLocal)).limit(1).get();
      const m = last && postRunFor(db, userId, last.id);
      if (!last || !m) return c.json({ error: "no run yet" }, 404);
      return c.json(await push.sendTo(userId, (lang) => postRunText(m.parts, last.id, lang, m.units)));
    });
    return r;
  }

  return { tick, routes, start: () => startTicker(tick) };
}

