import { Hono } from "hono";
import { triSports } from "../shared/types";
import type { AuthEnv, AuthUser, McpTool } from "@homelab/server-kit";
import type { Config } from "./config";
import type { Db } from "./db";
import { activityRoutes } from "./routes/activities";
import { gymRoutes } from "./routes/gym";
import { overviewRoutes } from "./routes/overview";
import { planRoutes } from "./routes/plan";
import { settingsRoutes } from "./routes/settings";
import { sportRoutes } from "./routes/sports";
import { statsRoutes } from "./routes/stats";
import * as repo from "./repo";
import type { Settings, SwimDetail } from "../shared/types";
import type { Services } from "./app";
import { METHODOLOGY } from "./methodology";

/**
 * What Claude can read over MCP: a handful of GET routes of the app itself, called with the connected user
 * and nothing else, so the answers are exactly what the app shows and no tool can change anything.
 */
export function mcpTools(db: Db, config: Config, services: Services): McpTool[] {
  const inner = new Hono<AuthEnv>();
  // The user travels as the request's env, so concurrent calls never see each other's.
  inner.use("*", async (c, next) => { c.set("user", (c.env as unknown as { user: AuthUser }).user); await next(); });
  inner.route("/", activityRoutes(db, config));
  inner.route("/", overviewRoutes(db));
  inner.route("/", planRoutes(db));
  inner.route("/", settingsRoutes(db, config, services.syncer));
  inner.route("/", statsRoutes(db));
  inner.route("/", gymRoutes(db));
  inner.route("/", sportRoutes(db));

  async function get(user: AuthUser, path: string, query: Record<string, unknown> = {}) {
    const qs = new URLSearchParams();
    for (const [k, v] of Object.entries(query)) if (v !== undefined && v !== null && v !== "") qs.set(k, String(v));
    const res = await inner.request(`${path}${qs.size ? `?${qs}` : ""}`, {}, { user });
    const data = await res.json().catch(() => null) as { error?: string } | null;
    if (!res.ok) throw new Error(data?.error ?? `Request failed (${res.status})`);
    return data;
  }

  /** The sports turned on; everything said about them is added to an answer, so a runner's answers are as before. */
  const sportsOf = async (u: AuthUser) => (await get(u, "/settings") as Settings).sports;
  const sportFitness = async (u: AuthUser, days: number) => ((await sportsOf(u)).length ? { sportFitness: await get(u, "/sports/fitness", { days }) } : {});

  const str = (d: string) => ({ type: "string", description: d });
  const num = (d: string) => ({ type: "number", description: d });
  const date = (d: string) => str(`${d} (YYYY-MM-DD)`);
  const schema = (properties: Record<string, unknown> = {}, required: string[] = []) => ({ type: "object", properties, required, additionalProperties: false });

  return [
    {
      name: "get_methodology",
      description: "How Fartlek reads training: what easy score, load, fitness and form mean, the plan's rules and how to read one run. Read this first, before judging sessions.",
      inputSchema: schema(),
      run: () => METHODOLOGY,
    },
    {
      name: "get_today",
      description: "The home view: today's planned session, this week, readiness, load and form, and what the coach is flagging.",
      inputSchema: schema(),
      run: (u) => get(u, "/home"),
    },
    {
      name: "list_activities",
      description: "Recent activities (runs and other sport), newest first, with distance, time, heart rate, load and easy score. Page with limit and offset.",
      inputSchema: schema({ limit: num("How many, up to 200 (default 30)"), offset: num("How many to skip") }),
      run: (u, a) => get(u, "/activities", { limit: a.limit, offset: a.offset }),
    },
    {
      name: "get_activity",
      description: "One activity in detail: laps, heart-rate histogram, planned session and how the steps went, `reserve` (the lowest share left of the reserve above critical speed or power, null when barely used), log and pain notes, and the weather during it when the weather add-on is on (model values from Open-Meteo: °C, m/s, wind direction it comes from, mm; samples every 10 min). The second-by-second series is left out unless include_series is true. A ride or swim also has `detailStatus` and `detailError` (whether the watch file was read), watts (`activity.avgPower`, `normPower`, per lap `maxPower`), `avgCadence` (rpm on a ride), and for a swim `activity.swimS` (time swum, without rests), `poolM`, `laps[].activeLengths` and `stroke`, and `swim`, a summary of the lengths. A swimrun, while swimrun is picked, has `activity.segments`: each stretch on foot, in the water and changing over, in order; its load is each stretch's own, added up.",
      inputSchema: schema({ id: str("The activity id from list_activities"), include_series: { type: "boolean" } }, ["id"]),
      run: async (u, a) => {
        const d = await get(u, `/activities/${encodeURIComponent(String(a.id))}`) as Record<string, unknown>;
        if (a.include_series !== true) delete d.series;
        const swim = repo.getSwimDetail(db, u.id, String(a.id));
        return swim ? { ...d, swim: lengthSummary(swim) } : d;
      },
    },
    {
      name: "get_stats",
      description: "Totals for a period compared with another: runs, distance, time, time in zones, easy share, planned against done, fitness and form, week by week. Without dates: the default periods.",
      inputSchema: schema({ from: date("Period start"), to: date("Period end"), cmpFrom: date("Comparison start"), cmpTo: date("Comparison end") }),
      run: async (u, a) => ({ ...await get(u, "/stats", { from: a.from, to: a.to, cmpFrom: a.cmpFrom, cmpTo: a.cmpTo }) as object, ...await sportFitness(u, 90) }),
    },
    {
      name: "get_trends",
      description: "Curves over time: fitness, fatigue, form, weekly km and more. range is 3m, 6m, 1y or all. `heat` (when the weather add-on has data) covers the last 12 months whatever the range: easy runs' heartbeats per km against temperature, see get_methodology. With bike or swim turned on, `sportFitness` has fitness, fatigue and form per sport and in total.",
      inputSchema: schema({ range: { type: "string", enum: ["3m", "6m", "1y", "all"] }, weeks: num("Weeks back when no range is given, 4–104") }),
      run: async (u, a) => {
        const days = a.range ? { "3m": 90, "6m": 180, "1y": 365, all: 1100 }[a.range as string] ?? 90 : Math.round((Number(a.weeks) || 12) * 7);
        return { ...await get(u, "/trends", { range: a.range, weeks: a.weeks }) as object, ...await sportFitness(u, days) };
      },
    },
    {
      name: "get_plan",
      description: "The training plan for a date range (at most 200 days): workouts week by week with what was done, targets and races. A workout's `slot` is when on the day the runner put it: am, noon, pm or null (not said). A ride or swim is `type:\"cross\"` with `sport` and `effort`; `brickOf` on a session is the id of the one it follows straight on (a brick). `sportWeek` gives a mixed week in time. Defaults to this week and five weeks ahead.",
      inputSchema: schema({ from: date("First day"), to: date("Last day") }),
      run: (u, a) => get(u, "/plan", { from: a.from, to: a.to }),
    },
    {
      name: "get_races",
      description: "Planned and past races, and the results with what they predict. A triathlon (`kind:\"tri\"`) has `legs` (metres, goal and result seconds, transitions) and no prediction, and neither has a swimrun (`kind:\"swimrun\"`), which has `course` (its legs, run or swim, in metres).",
      inputSchema: schema(),
      run: async (u) => ({ races: await get(u, "/races"), results: await get(u, "/races/results"), predictions: await get(u, "/races/predictions") }),
    },
    {
      name: "get_gym",
      description: "The gym: how it fits the run week (sessions done against planned week by week, heavy leg sessions the day before a key run, sessions followed by a day without a key run), strength per exercise (best set per session: kg, else reps or seconds held) and volume, weighted sets per muscle and week (`stats.muscles`: a set counts 1 for a main muscle, 0.5 for one that helps, half again for holds and slow knee control; running is not counted), plus the latest sessions and the runner's own routines. Exercise ids are Fartlek's catalogue ids; `x:<name>` is the runner's own exercise. Set include_sets for the sets of the latest sessions.",
      inputSchema: schema({ weeks: num("Weeks back for the statistics, 1–52 (default 8)"), limit: num("How many recent sessions, up to 50 (default 10)"), include_sets: { type: "boolean" } }),
      run: async (u, a) => {
        const limit = Math.min(50, Math.max(1, Number(a.limit) || 10));
        const sessions = await get(u, "/gym/sessions", { limit }) as { id: number }[];
        return {
          stats: await get(u, "/gym/stats", { weeks: a.weeks }),
          sessions: a.include_sets === true ? await Promise.all(sessions.map((s) => get(u, `/gym/sessions/${s.id}`))) : sessions,
          routines: await get(u, "/gym/routines"),
          ownExercises: await get(u, "/gym/exercises"),
        };
      },
    },
    {
      name: "get_profile",
      description: "The runner's settings: run days, heart-rate zones and max heart rate, easy band, and the threshold pace history. `settings.sports` is what the runner picked beside running (bike, swim, swimrun, tri). With bike or swim among them, `sports` has each one's FTP or CSS (seconds per 100 m), threshold heart rate, history and zones.",
      inputSchema: schema(),
      run: async (u) => {
        const settings = await get(u, "/settings") as Settings;
        const sports = await Promise.all(triSports(settings.sports).map((s) => get(u, `/sports/${s}`)));
        return { settings, thresholds: await get(u, "/thresholds"), ...(sports.length ? { sports } : {}) };
      },
    },
  ];
}

/** A swim's lengths in figures: how many were swum, the strokes used and the rests at the wall. */
function lengthSummary(d: SwimDetail) {
  const active = d.lengths.filter((l) => l.active);
  const strokes: Record<string, number> = {};
  for (const l of active) strokes[l.stroke ?? "unknown"] = (strokes[l.stroke ?? "unknown"] ?? 0) + 1;
  return {
    poolM: d.poolM, unit: d.unit, swumS: d.swimS, lengths: d.lengths.length, activeLengths: active.length, strokes,
    restS: Math.round(d.lengths.filter((l) => !l.active).reduce((n, l) => n + l.durationS, 0)),
  };
}
