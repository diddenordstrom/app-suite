/*
 * The golden net for the engine's refactor into a governor and training styles (docs/decisions/fartlek-training-styles.md).
 *
 * The edge-matrix baseline only holds flags, so a refactor could change a plan and still pass. This one holds the plans:
 * every planning scenario and a spread of edge-matrix roads, with every planned item (day, km, sessions, a hash of the steps),
 * written as text to `golden/*.txt` and compared by the golden*.test.ts files. A refactor step must leave them unchanged.
 * When a change to the plans is meant, regenerate them and say why in the commit:
 *
 *   npx vitest run golden -u      (from apps/fartlek)
 *
 * The clock is fixed: the app reads it, so a road must start on the same Monday every day the tests run.
 */
import { runEdge, RACES, RUNNERS, roadId } from "./edgecases";
import { runScenario, SCENARIOS } from "./scenarios";
import { planCode } from "./simulate";
import type { SuggestItem } from "../shared/nextweek";
import type { ISODate } from "../shared/dates";

/** A fixed Wednesday for the scenarios (as scenarios.test.ts), and the Monday after the next one for the edge roads. */
export const GOLDEN_TODAY: ISODate = "2026-11-18";
export const GOLDEN_START: ISODate = "2026-11-23";

/** The roads per runner: a half and a marathon, followed and planned ahead, short and long. */
const ROADS: { kind: "half" | "marathon"; weeks: number; follow: boolean }[] = [
  { kind: "half", weeks: 12, follow: true },
  { kind: "half", weeks: 12, follow: false },
  { kind: "marathon", weeks: 20, follow: true },
  { kind: "marathon", weeks: 28, follow: false },
];

/** One runner's roads as text: a header per road, then a line per week with every planned item and the form. */
export async function goldenEdge(name: string): Promise<string> {
  const runner = RUNNERS.find((r) => r.name === name)!;
  const out: string[] = [];
  for (const road of ROADS) {
    const race = RACES.find((r) => r.kind === road.kind)!;
    const r = await runEdge(runner, race, road.weeks, road.follow, GOLDEN_START);
    out.push(`## ${roadId(r)} raceForm=${r.sim.raceForm}`);
    for (const w of r.sim.weeks) out.push(`${w.weekStart} ${w.role} ${w.phase ?? "-"} ${w.km} form=${w.formPct}/${w.endPct} ${w.plan}`);
    for (const b of r.sim.blocks) out.push(`block ${b.start} ${b.chosen} tol=${b.tolerance} | ${b.tries.join(" | ")}`);
    out.push("");
  }
  return out.join("\n");
}

/** An item as its plan code, anywhere in a value (`J`), so a scenario's weeks read as lines and not as nested JSON. */
const isItem = (v: unknown): v is SuggestItem => typeof v === "object" && v !== null && "date" in v && "type" in v && "km" in v && "steps" in v;
const J = (v: unknown) => JSON.stringify(v, (_, x: unknown) => (isItem(x) ? planCode(x) : x));

/** Every planning scenario: what "Föreslå veckan", "Föreslå block" and "Skapa block" made of it, a line per part and per week. */
export async function goldenScenarios(): Promise<string> {
  const out: string[] = [];
  for (const sc of SCENARIOS) {
    const r = await runScenario(sc, GOLDEN_TODAY);
    out.push(`## ${sc.name}`, `week ${J(r.week)}`, `weekStart ${r.weekStart}`, ...r.blocks.map((b) => `block ${J(b)}`));
    if (r.race) {
      const { weeks, ...rest } = r.race;
      out.push(`race ${J(rest)}`, ...weeks.map((w) => `race.week ${J(w)}`));
    }
    if (r.road) {
      const { weeks, ...rest } = r.road;
      out.push(`road ${J(rest)}`, ...weeks.map((w) => `road.week ${J(w)}`));
    }
    out.push("");
  }
  return out.join("\n");
}

/** The runner groups of the test files, every runner of the matrix in one. */
export const GOLDEN_GROUPS = [["beginner-0", "beginner-10", "novice-20", "knee", "comeback", "mallorca", "spike"], ["steady-40", "steady-60", "high-80", "elite-100", "extreme-130", "erratic", "weekends", "misses", "careful-40", "verycareful-40"], ["norsk-40", "norsk-60"]];
