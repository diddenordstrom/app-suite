import { GYM_MINS } from "../../shared/types";
import type { MiddlewareHandler } from "hono";
import type { Db } from "../db";
import type { Config } from "../config";
import { ctxFor } from "../analysis";
import { simulate, simText, type SimInput } from "../simulate";
import { compareRace, riegelMarathonOf, runColumns, simInputFromUser } from "../compare";
import { parseTuning } from "../../shared/tuning";
import { validAway, type AwayPeriod } from "../../shared/away";
import { applyChange, COMPARE, type ScenarioChange } from "../../shared/compare";
import { MARATHON_M } from "../../shared/racemodels";
import { body, date, idParam, num, oneOf, optStr, router, BadRequest } from "./util";

/*
 * POST /api/sim: the plan simulator (docs/decisions/fartlek-simulator.md) for a made-up runner, in its own in-memory
 * database; nothing of the caller's is read or written. One simulation at a time per server: a long road is a few
 * seconds of CPU. Admin only and never in the demo: no screen uses it, and any signed-in visitor could keep the CPU busy.
 * `?format=text` answers with the terminal table instead of JSON.
 *
 * POST /api/scenarios: the scenario comparison (docs/decisions/fartlek-scenarios.md) from the caller's own data (read,
 * never written): the baseline and up to four changes, simulated one after another under the same lock as /sim.
 */

const day = (v: unknown, name: string) => num(v, name, 0, 6);
const days = (v: unknown, name: string) => {
  if (v === undefined) return undefined;
  if (!Array.isArray(v) || v.length > 7) throw new BadRequest(`${name} must be up to 7 weekdays`);
  return [...new Set(v.map((x, i) => day(x, `${name}[${i}]`)))];
};

/** Absence periods as `POST /api/away` takes them (labels and ids dropped), at most 20. */
function awayList(v: unknown, name: string): AwayPeriod[] {
  if (!Array.isArray(v) || v.length > 20) throw new BadRequest(`${name} must be up to 20 periods`);
  return v.map((x: Record<string, unknown>, i) => {
    const p = { from: x?.from, to: x?.to, kind: x?.kind, runs: x?.kind === "easy" && x?.runs != null ? x.runs : null } as Partial<AwayPeriod>;
    if (!validAway(p)) throw new BadRequest(`${name}[${i}] must have from, to (from <= to), kind (off, easy, nolong) and runs (0–7)`);
    return p;
  });
}

/** One column's change of the scenario comparison, checked. */
export function parseScenarioChange(v: unknown, name: string): ScenarioChange {
  if (!v || typeof v !== "object" || Array.isArray(v)) throw new BadRequest(`${name} must be an object`);
  const b = v as Record<string, unknown>;
  const out: ScenarioChange = {};
  const label = optStr(b.label, `${name}.label`, 40);
  if (label) out.label = label;
  if (b.runDays !== undefined) {
    out.runDays = days(b.runDays, `${name}.runDays`);
    if (!out.runDays?.length) throw new BadRequest(`${name}.runDays must have at least one day`);
  }
  if (b.longRunDay !== undefined) out.longRunDay = day(b.longRunDay, `${name}.longRunDay`);
  if (b.startLater !== undefined) out.startLater = Math.round(num(b.startLater, `${name}.startLater`, 1, 26));
  if (b.peakKm !== undefined) out.peakKm = b.peakKm === null ? null : num(b.peakKm, `${name}.peakKm`, 10, 400);
  if (b.rhythm !== undefined) out.rhythm = oneOf(b.rhythm, ["2:1", "3:1"] as const, `${name}.rhythm`);
  if (b.gymDays !== undefined) out.gymDays = days(b.gymDays, `${name}.gymDays`);
  if (b.doubles !== undefined) out.doubles = oneOf(b.doubles, ["off", "gym", "all", "runs"] as const, `${name}.doubles`);
  if (b.awayAdd !== undefined) out.awayAdd = awayList(b.awayAdd, `${name}.awayAdd`);
  if (b.awayRemove !== undefined) {
    if (!Array.isArray(b.awayRemove) || b.awayRemove.length > 100) throw new BadRequest(`${name}.awayRemove must be up to 100 period ids`);
    out.awayRemove = b.awayRemove.map((x) => idParam(String(x)));
  }
  return out;
}

export function parseSimInput(b: Record<string, unknown>): SimInput {
  if (!Array.isArray(b.history) || !b.history.length || b.history.length > 26) throw new BadRequest("history must be 1–26 weeks of km");
  const out: SimInput = { history: b.history.map((x, i) => num(x, `history[${i}]`, 0, 250)) };
  out.runDays = days(b.runDays, "runDays");
  if (b.longRunDay !== undefined) out.longRunDay = day(b.longRunDay, "longRunDay");
  out.gymDays = days(b.gymDays, "gymDays");
  if (b.crossDays !== undefined) {
    if (!Array.isArray(b.crossDays) || b.crossDays.length > 7) throw new BadRequest("crossDays must be up to 7 days");
    out.crossDays = b.crossDays.map((c: Record<string, unknown>, i) => ({ day: day(c?.day, `crossDays[${i}].day`), min: Math.round(num(c?.min, `crossDays[${i}].min`, 5, 600)) }));
  }
  if (b.gymMin !== undefined) {
    const min = GYM_MINS.find((m) => m === b.gymMin);
    if (!min) throw new BadRequest(`gymMin must be one of ${GYM_MINS.join(", ")}`);
    out.gymMin = min;
  }
  if (b.doubles !== undefined) out.doubles = oneOf(b.doubles, ["off", "gym", "all", "runs"] as const, "doubles");
  if (b.threshold !== undefined) {
    const t = b.threshold as Record<string, unknown>;
    out.threshold = { pace: num(t?.pace, "threshold.pace", 150, 600), hr: num(t?.hr, "threshold.hr", 100, 220) };
  }
  if (b.maxHr !== undefined) out.maxHr = num(b.maxHr, "maxHr", 120, 230);
  if (b.race !== undefined) {
    const r = b.race as Record<string, unknown>;
    out.race = {
      inWeeks: Math.round(num(r?.inWeeks, "race.inWeeks", 1, 40)),
      ...(r?.distanceKm !== undefined ? { distanceKm: num(r.distanceKm, "race.distanceKm", 1, 100) } : {}),
      ...(r?.goalSeconds !== undefined ? { goalSeconds: num(r.goalSeconds, "race.goalSeconds", 600, 86400) } : {}),
      ...(r?.priority !== undefined ? { priority: oneOf(r.priority, ["A", "B"] as const, "race.priority") } : {}),
      ...(r?.day !== undefined ? { day: day(r.day, "race.day") } : {}),
      ...(r?.peakKm !== undefined ? { peakKm: num(r.peakKm, "race.peakKm", 10, 400) } : {}),
    };
  }
  if (b.weeks !== undefined) out.weeks = Math.round(num(b.weeks, "weeks", 1, 40));
  if (b.rhythm !== undefined) out.rhythm = oneOf(b.rhythm, ["2:1", "3:1"] as const, "rhythm");
  if (b.racePace !== undefined) out.racePace = oneOf(b.racePace, ["prediction", "goal"] as const, "racePace");
  if (b.acceptAdvice !== undefined) out.acceptAdvice = b.acceptAdvice === true;
  if (b.tuning !== undefined) {
    const t = parseTuning(b.tuning);
    if (!t) throw new BadRequest("invalid tuning");
    out.tuning = t;
  }
  if (b.away !== undefined) out.away = awayList(b.away, "away");
  if (b.start !== undefined) {
    out.start = date(b.start, "start");
    if (new Date(`${out.start}T12:00:00Z`).getUTCDay() !== 1) throw new BadRequest("start must be a Monday");
  }
  return out;
}

export function simRoutes(db: Db, config: Config, requireAdmin: MiddlewareHandler) {
  const r = router();
  // One simulation at a time per server, shared by /sim and /scenarios; a comparison holds it for all its columns.
  let busy = false;
  r.post("/sim", async (c, next) => {
    if (config.authMode === "demo") return c.json({ error: "Not available in the demo" }, 403);
    await next();
  }, requireAdmin, async (c) => {
    const input = parseSimInput(await body(c));
    if (busy) return c.json({ error: "a simulation is already running, try again in a moment" }, 429);
    busy = true;
    try {
      const res = await simulate(input);
      return c.req.query("format") === "text" ? c.text(simText(res)) : c.json(res);
    } finally { busy = false; }
  });

  r.post("/scenarios", async (c) => {
    const b = await body(c);
    const raceId = b.raceId == null ? undefined : idParam(String(b.raceId));
    const raw = b.changes ?? [];
    if (!Array.isArray(raw) || raw.length > COMPARE.maxChanges) throw new BadRequest(`changes must be up to ${COMPARE.maxChanges} changes`);
    const changes = raw.map((x, i) => parseScenarioChange(x, `changes[${i}]`));
    const ctx = ctxFor(db, c.get("user").id);
    const base = simInputFromUser(ctx, raceId);
    // Each column through the simulator's own check, so a change that leaves its range (a start after the race) is a 400.
    const cols = [null, ...changes].map((change, i) => {
      try { return { change, input: parseSimInput(JSON.parse(JSON.stringify(change ? applyChange(base, change) : base)) as Record<string, unknown>) }; }
      catch (e) { throw e instanceof BadRequest && i > 0 ? new BadRequest(`changes[${i - 1}]: ${e.message}`) : e; }
    });
    const race = base.start ? compareRace(ctx, base.start, raceId) : null;
    const marathon = race != null && Math.abs(race.distanceKm * 1000 - MARATHON_M) / MARATHON_M <= 0.02;
    const riegelMarathonS = marathon ? riegelMarathonOf(ctx) : null;
    if (busy) return c.json({ error: "a simulation is already running, try again in a moment" }, 429);
    busy = true;
    try {
      const columns = await runColumns(cols, { riegelMarathonS });
      return c.json({
        start: base.start, input: cols[0].input,
        race: race && { id: race.id, name: race.name, date: race.date, distanceKm: race.distanceKm, goalSeconds: race.goalSeconds, peakKm: race.peakKm },
        columns,
      });
    } finally { busy = false; }
  });
  return r;
}
