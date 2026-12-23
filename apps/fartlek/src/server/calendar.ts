import { createHash, randomBytes } from "node:crypto";
import { courseText, courseTotals, readCourse } from "../shared/swimrun";
import { TRI_LEGS } from "../shared/trirace";
import { and, eq, gte, lte } from "drizzle-orm";
import { Hono } from "hono";
import { createCipher } from "@homelab/server-kit";
import type { Config } from "./config";
import type { Db } from "./db";
import * as t from "./db/schema";
import * as repo from "./repo";
import { ctxFor, weekSummaries } from "./analysis";
import { body, router } from "./routes/util";
import { addDays } from "../shared/dates";
import { fmtClock, fmtDist, fmtDuration, toUserDist, type Units, fmtMetres } from "../shared/format";
import { disciplineOf, workoutDiscipline } from "../shared/sports";
import { buildCalendar, type DayEvent } from "../shared/ical";
import { readSteps, stepsSummary, stepsText, type StepLang } from "../shared/steps";
import type { Activity, Course, CrossSport, WorkoutType, Effort, RaceLegs } from "../shared/types";

/*
 * The plan as a calendar subscription (docs/decisions/fartlek-calendar-feed.md): a secret link that
 * Apple, Google or Outlook calendars poll. Planned sessions and races as all-day events; read-only.
 */

/** How far back and ahead the feed reaches. */
export const FEED = { pastDays: 56, aheadDays: 366 };

const LABELS: Record<StepLang, Record<WorkoutType, string>> = {
  sv: { easy: "Lugnt", long: "Långpass", threshold: "Tröskel", intervals: "Intervaller", race: "Lopp", fartlek: "Fartlek", cross: "Alternativträning", strength: "Gym", rest: "Vila" },
  en: { easy: "Easy", long: "Long run", threshold: "Threshold", intervals: "Intervals", race: "Race", fartlek: "Fartlek", cross: "Cross-train", strength: "Gym", rest: "Rest" },
};
const SPORTS: Record<StepLang, Record<CrossSport, string>> = {
  sv: { swim: "Simning", bike: "Cykling", swimrun: "Swimrun", elliptical: "Crosstrainer", row: "Rodd", ski: "Längdskidor", yoga: "Yoga", other: "Annat" },
  en: { swim: "Swim", bike: "Bike", swimrun: "Swimrun", elliptical: "Elliptical", row: "Row", ski: "Ski", yoga: "Yoga", other: "Other" },
};
/** A planned ride or swim with its effort, as the plan names it, and the leg names of a triathlon. */
const TRI: Record<StepLang, { sport: Record<"swim" | "bike" | "run", string>; session: Record<"bike" | "swim", Record<Effort, string>>; brick: string }> = {
  sv: { sport: { swim: "Sim", bike: "Cykel", run: "Löpning" }, brick: "Brick: direkt efter passet före.",
    session: { bike: { easy: "Cykel lugnt", long: "Cykel långpass", threshold: "Cykel tröskel", intervals: "Cykel intervaller" }, swim: { easy: "Sim lugnt", long: "Sim långpass", threshold: "Sim tröskel", intervals: "Sim intervaller" } } },
  en: { sport: { swim: "Swim", bike: "Bike", run: "Run" }, brick: "Brick: straight after the session before.",
    session: { bike: { easy: "Easy ride", long: "Long ride", threshold: "Bike threshold", intervals: "Bike intervals" }, swim: { easy: "Easy swim", long: "Long swim", threshold: "Swim threshold", intervals: "Swim intervals" } } },
};
/** A planned swimrun with its effort, as the plan names it. */
const SWIMRUN: Record<StepLang, Record<Effort, string>> = {
  sv: { easy: "Swimrun lugnt", long: "Swimrun långpass", threshold: "Swimrun tröskel", intervals: "Swimrun intervaller" },
  en: { easy: "Easy swimrun", long: "Long swimrun", threshold: "Swimrun threshold", intervals: "Swimrun intervals" },
};
const WORDS = {
  sv: { calendar: "Fartlek – träningsplan", goal: "Mål", result: "Tid", done: "Gjort", open: "Öppna i Fartlek" },
  en: { calendar: "Fartlek – training plan", goal: "Goal", result: "Time", done: "Done", open: "Open in Fartlek" },
};

const json = (s: string | null): unknown => { try { return s ? JSON.parse(s) : null; } catch { return null; } };

const hashToken = (token: string) => createHash("sha256").update(token).digest("hex");

/** A done session or race gets a tick in front of its title, so the calendar doubles as a log. */
const DONE = "✓ ";

/**
 * The feed's events for one user: planned sessions (not skipped or dropped, no rest days) and races.
 * Past sessions the plan counts as done (or short) carry a tick and what was run.
 */
export function feedEvents(db: Db, userId: number, lang: StepLang, publicUrl: string): DayEvent[] {
  const ctx = ctxFor(db, userId);
  const units: Units = ctx.settings.units;
  const locale = lang === "sv" ? "sv-SE" : "en-GB";
  const today = ctx.today;
  const from = addDays(today, -FEED.pastDays), to = addDays(today, FEED.aheadDays);
  const host = new URL(publicUrl).host;
  const planUrl = `${publicUrl.replace(/\/$/, "")}/plan`;
  const dist = (km: number) => fmtDist(km, units, Number.isInteger(km) ? 0 : 1, locale);

  /** A race leg as the race list writes it: a decimal when the number shown has one. */
  const far = (km: number) => { const n = Math.round(toUserDist(km, units) * 10) / 10; return fmtDist(km, units, Number.isInteger(n) ? 0 : 1, locale); };
  const legsText = (json: string | null) => {
    const legs = JSON.parse(json ?? "null") as RaceLegs | null;
    if (!legs) return "Triathlon";
    return TRI_LEGS.map((k) => `${TRI[lang].sport[k]} ${k === "swim" ? fmtMetres(legs[k].m, locale) : far(legs[k].m / 1000)}`).join(" · ");
  };

  /** A swimrun's run and swim totals. */
  const courseSums = (c: Course | null) => {
    const sums = courseTotals(c);
    if (!c) return "Swimrun";
    return [sums.runM ? `${TRI[lang].sport.run} ${far(sums.runM / 1000)}` : "", sums.swimM ? `${TRI[lang].sport.swim} ${fmtMetres(sums.swimM, locale)}` : ""].filter(Boolean).join(" · ");
  };

  const races = db.select().from(t.races).where(and(eq(t.races.userId, userId), gte(t.races.date, from), lte(t.races.date, to))).all();
  const raceDays = new Set(races.map((r) => r.date));
  const events: DayEvent[] = races.map((r) => ({
    uid: `race-${r.id}@${host}`, date: r.date,
    summary: `${r.resultSeconds ? DONE : ""}${LABELS[lang].race}: ${r.name} (${r.kind === "tri" ? legsText(r.legs) : r.kind === "swimrun" ? courseSums(readCourse(json(r.legs))) : dist(r.distanceKm)})`,
    description: [
      r.resultSeconds ? `${WORDS[lang].result} ${fmtClock(r.resultSeconds)}` : "",
      r.goalSeconds ? `${WORDS[lang].goal} ${fmtClock(r.goalSeconds)}` : "",
      `${WORDS[lang].open}: ${planUrl}/races`,
    ].filter(Boolean).join("\n"),
    url: `${planUrl}/races`,
  }));

  // What was run for each past session, as the plan page judges it.
  const runFor = new Map<number, Activity>();
  for (const week of weekSummaries(ctx, from, today)) {
    for (const v of week.sessions) if (v.activity && (v.outcome === "done" || v.outcome === "short")) runFor.set(v.workout.id, v.activity);
  }
  const ran = (a: Activity) => `${WORDS[lang].done}: ${[a.distanceM >= 100 ? (ctx.settings.sports.includes("swim") && disciplineOf(a.typeKey) === "swim" ? fmtMetres(a.distanceM, locale) : dist(Math.round(a.distanceM / 100) / 10)) : "", fmtDuration(a.durationS)].filter(Boolean).join(" · ")}`;

  const workouts = db.select().from(t.workouts)
    .where(and(eq(t.workouts.userId, userId), gte(t.workouts.date, from), lte(t.workouts.date, to), eq(t.workouts.status, "planned"))).all();
  const bricks = new Set(repo.listWorkouts(db, userId, from, to).filter((w) => w.brickOf != null).map((w) => w.id)); // only links that hold
  for (const w of workouts) {
    const type = w.type as WorkoutType;
    // A race session on a race's day is that race, which already has its event.
    if (type === "rest" || (type === "race" && raceDays.has(w.date))) continue;
    const steps = readSteps(w.steps);
    // A ride or swim with an effort is named by it; any other cross session as before.
    const tri = type === "cross" && w.effort && (w.sport === "bike" || w.sport === "swim") ? w.sport : null;
    const course = type === "cross" && w.sport === "swimrun" ? readCourse(json(w.course)) : null;
    const label = tri ? TRI[lang].session[tri][w.effort as Effort] : type === "cross" && w.sport === "swimrun" ? SWIMRUN[lang][(w.effort ?? "easy") as Effort] : type === "cross" && w.sport ? SPORTS[lang][w.sport as CrossSport] ?? LABELS[lang].cross : LABELS[lang][type] ?? w.type;
    const amount = course ? courseSums(course) : w.distanceKm ? (tri === "swim" ? fmtMetres(w.distanceKm * 1000, locale) : dist(w.distanceKm)) : w.durationMin ? `${Math.round(w.durationMin)} min` : "";
    const summary = stepsSummary(steps, lang, units);
    const done = runFor.get(w.id);
    events.push({
      uid: `workout-${w.id}@${host}`, date: w.date,
      summary: `${done ? DONE : ""}${label}${amount ? ` ${amount}` : ""}${summary ? ` (${summary})` : ""}`,
      description: [done ? ran(done) : "", bricks.has(w.id) ? TRI[lang].brick : "", course && !course.totals ? courseText(course, units, lang) : "", stepsText(steps, lang, units, workoutDiscipline({ type, sport: w.sport as CrossSport | null }) ?? "run"), w.notes ?? "", `${WORDS[lang].open}: ${planUrl}`].filter(Boolean).join("\n\n"),
      url: planUrl,
    });
  }
  return events.sort((a, b) => a.date.localeCompare(b.date) || a.uid.localeCompare(b.uid));
}

/** The public feed: no session, the token in the path is the key. */
export function calendarFeedRoutes(db: Db, config: Config) {
  const r = new Hono();
  r.get("/calendar/:token/fartlek.ics", (c) => {
    const feed = db.select().from(t.calendarFeeds).where(eq(t.calendarFeeds.tokenHash, hashToken(c.req.param("token")))).get();
    if (!feed) return c.text("Not found", 404);
    db.update(t.calendarFeeds).set({ lastFetchAt: Date.now() }).where(eq(t.calendarFeeds.userId, feed.userId)).run();
    const lang: StepLang = feed.lang === "en" ? "en" : "sv";
    const ics = buildCalendar(WORDS[lang].calendar, feedEvents(db, feed.userId, lang, config.publicUrl));
    return c.body(ics, 200, {
      "Content-Type": "text/calendar; charset=utf-8",
      "Content-Disposition": 'inline; filename="fartlek.ics"',
      "Cache-Control": "private, max-age=300",
      "X-Robots-Tag": "noindex",
    });
  });
  return r;
}

/** Settings: show, create or replace, and turn off the link. */
export function calendarRoutes(db: Db, config: Config) {
  const r = router();
  const cipher = createCipher(config.masterKey);
  const feedUrl = (token: string) => `${config.publicUrl.replace(/\/$/, "")}/api/calendar/${token}/fartlek.ics`;
  const status = (userId: number) => {
    const f = db.select().from(t.calendarFeeds).where(eq(t.calendarFeeds.userId, userId)).get();
    if (!f) return { enabled: false as const };
    return { enabled: true as const, url: feedUrl(cipher.decrypt(f.tokenEnc)), lang: f.lang, createdAt: f.createdAt, lastFetchAt: f.lastFetchAt };
  };

  r.get("/calendar", (c) => c.json(status(c.get("user").id)));

  /** Turn on, or replace the link (the old one stops working at once). */
  r.post("/calendar", async (c) => {
    if (config.authMode === "demo") return c.json({ error: "Not available in the demo" }, 403);
    const userId = c.get("user").id;
    const lang = (await body(c)).lang === "en" ? "en" : "sv";
    const token = randomBytes(24).toString("base64url");
    const vals = { tokenHash: hashToken(token), tokenEnc: cipher.encrypt(token), lang, createdAt: Date.now(), lastFetchAt: null };
    db.insert(t.calendarFeeds).values({ userId, ...vals }).onConflictDoUpdate({ target: t.calendarFeeds.userId, set: vals }).run();
    return c.json(status(userId));
  });

  r.delete("/calendar", (c) => {
    db.delete(t.calendarFeeds).where(eq(t.calendarFeeds.userId, c.get("user").id)).run();
    return c.json({ enabled: false });
  });

  return r;
}
