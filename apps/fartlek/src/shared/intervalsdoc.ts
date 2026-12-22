import { pace100Of, stepMetres, stepSecs, wattsOf } from "./sportsteps";
import { amountText, flattenSteps, resolveTarget, type StepDef, type StepRefs, type StepLang, type StepRole, type StepTarget, type WorkoutSteps } from "./steps";
import type { Discipline, Effort, TriSport } from "./types";

/*
 * Structured steps as intervals.icu workout text, so intervals.icu can send the workout on to
 * Garmin (docs/decisions/fartlek-watch-push.md). intervals.icu parses the event's description into
 * steps; only a parsed workout reaches the watch.
 *
 * - Targets resolve with Fartlek's refs on the workout's date, the window planned vs actual judges.
 * - Pace is written absolute (`4:20/km-4:40/km Pace`).
 * - The syntax has no absolute bpm, so HR is written as % of intervals.icu's own LTHR, which it turns
 *   back into the same bpm. Without an LTHR there, an HR step goes without a target.
 * - A repeat's rest only falls between reps (as in flattenSteps): `3x8 min / 2 min` is written as
 *   (rep, rest) × 2 plus a last rep, so the watch makes one lap per planned step.
 */

/** How far ahead planned workouts are sent (intervals.icu sends the next week on to Garmin; two weeks gives moves some room). */
export const PUSH_DAYS = 14;

const INTENSITY: Record<StepRole, string> = { warmup: "warmup", run: "active", work: "active", recovery: "recovery", cooldown: "cooldown" };

function mmss(sec: number) {
  const s = Math.round(sec);
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
}

function amount(def: StepDef): string {
  if (def.min != null) {
    const total = Math.round(def.min * 60);
    const m = Math.floor(total / 60), s = total % 60;
    return m && s ? `${m}m${s}s` : m ? `${m}m` : `${s}s`;
  }
  const km = def.km ?? 0;
  return km < 1 ? `${Math.round(km * 1000)}mtr` : `${Math.round(km * 1000) / 1000}km`;
}

export interface IntervalsDoc {
  /** The event description. */
  text: string;
  /** Steps intervals.icu should parse out of it (repeats expanded), to check the push. */
  steps: number;
  /** Judged targets that couldn't be written, so the step went without one. */
  missing: ("pace" | "hr")[];
}

export function intervalsDoc(s: WorkoutSteps, refs: StepRefs, lthr: number | null): IntervalsDoc {
  const flat = flattenSteps(s);
  const roleOf = (item: number) => flat.find((f) => f.item === item)!.role;
  const missing = new Set<"pace" | "hr">();

  const line = (def: StepDef, role: StepRole) => {
    const r = resolveTarget(def, refs);
    let target = "";
    if (r.judge === "pace" && r.pace) target = ` ${mmss(r.pace[0])}/km-${mmss(r.pace[1])}/km Pace`;
    else if (r.judge === "hr" && r.hr) {
      if (lthr) target = ` ${Math.round((r.hr[0] / lthr) * 100)}-${Math.round((r.hr[1] / lthr) * 100)}% LTHR`;
      else missing.add("hr");
    }
    return `- ${amount(def)}${target} intensity=${INTENSITY[role]}`;
  };

  const blocks: string[] = [];
  let run: string[] = [];
  const flush = () => { if (run.length) blocks.push(run.join("\n")); run = []; };
  s.items.forEach((it, i) => {
    if (it.kind === "step") return run.push(line(it.step, roleOf(i)));
    const work = line(it.work, "work");
    if (!it.rest) {
      if (it.times === 1) return run.push(work);
      flush();
      blocks.push(`${it.times}x\n${work}`);
      return;
    }
    const rest = line(it.rest, "recovery");
    if (it.times === 1) return run.push(work);
    if (it.times === 2) { run.push(work, rest, work); return; }
    flush();
    blocks.push(`${it.times - 1}x\n${work}\n${rest}`);
    run.push(work);
  });
  flush();
  return { text: blocks.join("\n\n"), steps: flat.length, missing: [...missing] };
}

/* ---------- Rides and swims (docs/decisions/fartlek-triathlon.md) ---------- */

/** What intervals.icu knows of a ride's and a swim's thresholds; null when it isn't set there. */
export interface SportAccount { ftp: number | null; lthr: number | null; /** Seconds per 100 m. */ css: number | null }

export interface SportDoc {
  text: string;
  /** Steps intervals.icu should parse out of it: a swim's repeats have a rest after the last rep too. */
  steps: number;
  /** Thresholds a step's target needs and intervals.icu doesn't have. */
  missing: ("ftp" | "lthr" | "css")[];
}

const SPORT_INTENSITY: Record<StepRole, string> = { ...INTENSITY, work: "interval" };
const CUE = {
  easy: { sv: "Lugnt", en: "Easy" }, steady: { sv: "Medel", en: "Steady" }, threshold: { sv: "Tröskel", en: "Threshold" }, hard: { sv: "Hårt", en: "Hard" }, swim: { sv: "Sim", en: "Swim" }, hr: { sv: "Puls", en: "Heart rate" },
};
/** Repeats up to this many reps are written out on a ride: the watch may skip the last rest of a repeat block. */
const WRITE_OUT = 5;

const share = (x: number) => Math.round(x * 100);

/** The target in a word, for a step that goes without numbers. */
function cueOf(t: StepTarget | null, lang: StepLang): string {
  const word = (k: keyof typeof CUE) => CUE[k][lang];
  switch (t?.kind) {
    case "easy": return word("easy");
    case "zone": return word(t.zone <= 2 ? "easy" : t.zone === 3 ? "steady" : t.zone === 4 ? "threshold" : "hard");
    case "ftp": { const p = (t.lo + t.hi) / 2; return word(p <= 75 ? "easy" : p < 88 ? "steady" : p <= 105 ? "threshold" : "hard"); }
    // Numbers in a cue stand in brackets, where intervals.icu doesn't read them as an amount or a target.
    case "css": return t.lo === 0 && t.hi === 0 ? "CSS" : `CSS (${[...new Set([t.lo, t.hi])].map((n) => `${n < 0 ? "-" : "+"}${Math.abs(n)}`).join("..")} s)`;
    case "hr": return `${word("hr")} (${t.bpm})`;
    default: return "";
  }
}

/** A ride's target. Our watts as they are, so another FTP there can't change the session; a share of theirs only when we have none. */
function rideTarget(def: StepDef, role: StepRole, refs: StepRefs, acc: SportAccount, lang: StepLang, missing: Set<SportDoc["missing"][number]>): { cue: string; target: string } {
  const t = def.target, r = resolveTarget(def, refs), none = { cue: "", target: "" };
  // Easy between reps has nothing to hold, as a run's jog.
  if (!t || t.kind === "rest" || (role === "recovery" && t.kind === "easy")) return none;
  const hr = (): string => (r.hr && acc.lthr ? `${share(r.hr[0] / acc.lthr)}-${share(r.hr[1] / acc.lthr)}% LTHR` : "");
  if (t.kind === "hr" || (def.judge === "hr" && r.hr)) {
    if (!acc.lthr) missing.add("lthr");
    return hr() ? { cue: "", target: hr() } : { cue: cueOf(t, lang), target: "" };
  }
  if (!acc.ftp) missing.add("ftp");
  const w = wattsOf(t, refs);
  if (w) return { cue: "", target: `${w[0]}-${w[1]}w` };
  if (acc.ftp) {
    const p = wattsOf(t, { ...refs, ftp: 1000, powerZones: null })!;
    return { cue: "", target: `${Math.round(p[0] / 10)}-${Math.round(p[1] / 10)}%` };
  }
  return hr() ? { cue: "", target: hr() } : { cue: cueOf(t, lang), target: "" };
}

const pace = (p: [number, number]) => (p[0] === p[1] ? mmss(p[0]) : `${mmss(p[0])}-${mmss(p[1])}`);

/** A swim's target. The pace stands in the cue as well: the watch may show the target per km. Never heart rate, which a wrist reads poorly in water. */
function swimTarget(def: StepDef, refs: StepRefs, acc: SportAccount, lang: StepLang, missing: Set<SportDoc["missing"][number]>): { cue: string; target: string } {
  const t = def.target;
  if (!t || t.kind === "rest") return { cue: "", target: "" };
  if (t.kind === "easy" || t.kind === "hr" || def.judge === "hr") return { cue: cueOf(t, lang), target: "" };
  if (!acc.css) missing.add("css");
  const p = pace100Of(t, refs);
  if (p) {
    // One pace is named as the one it is, not as the window it is judged in.
    const aim = t.kind === "pace100" ? mmss(t.sec) : t.kind === "css" ? pace([Math.round(refs.css! + t.lo), Math.round(refs.css! + t.hi)]) : pace(p);
    return { cue: `${t.kind === "css" && t.lo === 0 && t.hi === 0 ? "CSS" : CUE.swim[lang]} (${aim}/100m)`, target: `${mmss(p[0])}-${mmss(p[1])}/100m Pace` };
  }
  if (acc.css) {
    const theirs = pace100Of(t, { ...refs, css: acc.css, swimZones: null })!;
    return { cue: cueOf(t, lang), target: `${share(acc.css / theirs[1])}-${share(acc.css / theirs[0])}% Pace` };
  }
  return { cue: cueOf(t, lang), target: "" };
}

/**
 * A ride's or a swim's steps as workout text. `m` is minutes to intervals.icu, so metres are always `mtr`. A swim's repeat is written
 * whole, rest and all: the watch skips the last rest of a block, so the runs' (n−1) + last would lose the one before the last rep.
 * `poolM` is written only when known, as the watch locks to it.
 */
export function sportDoc(s: WorkoutSteps, refs: StepRefs, sport: TriSport, acc: SportAccount, lang: StepLang = "en", poolM: number | null = null): SportDoc {
  const mine: StepRefs = { ...refs, sport }, flat = flattenSteps(s);
  const missing = new Set<SportDoc["missing"][number]>();
  const line = (def: StepDef, role: StepRole) => {
    const still = def.target?.kind === "rest", { cue, target } = sport === "bike" ? rideTarget(def, role, mine, acc, lang, missing) : swimTarget(def, mine, acc, lang, missing);
    const secs = stepSecs(def), far = stepMetres(def);
    const long = secs != null ? amount({ min: secs / 60, target: null }) : sport === "swim" || far! < 1000 ? `${Math.round(far!)}mtr` : amount({ km: far! / 1000, target: null });
    return `- ${[cue, long, target, `intensity=${still ? "rest" : SPORT_INTENSITY[role]}`].filter(Boolean).join(" ")}`;
  };
  const blocks: string[] = sport === "swim" && poolM && Number.isInteger(poolM) ? [`pool length: ${poolM}m`] : [];
  let run: string[] = [], steps = 0;
  const flush = () => { if (run.length) blocks.push(run.join("\n")); run = []; };
  const add = (...lines: string[]) => { run.push(...lines); steps += lines.length; };
  const block = (times: number, ...lines: string[]) => { flush(); blocks.push([`${times}x`, ...lines].join("\n")); steps += times * lines.length; };
  s.items.forEach((it, i) => {
    if (it.kind === "step") return add(line(it.step, flat.find((f) => f.item === i)!.role));
    const work = line(it.work, "work"), rest = it.rest && line(it.rest, "recovery");
    if (it.times === 1) return add(work);
    if (sport === "swim") return block(it.times, work, ...(rest ? [rest] : []));
    if (!rest) return block(it.times, work);
    if (it.times <= WRITE_OUT) return add(...Array.from({ length: it.times }, (_, k) => (k ? [rest, work] : [work])).flat());
    block(it.times - 1, work, rest);
    add(work);
  });
  flush();
  return { text: blocks.join("\n\n"), steps, missing: [...missing] };
}

const NAME: Record<TriSport, Record<Effort | "plain", { sv: string; en: string }>> = {
  bike: { plain: { sv: "Cykel", en: "Ride" }, easy: { sv: "Cykel lugnt", en: "Easy ride" }, long: { sv: "Cykel långpass", en: "Long ride" }, threshold: { sv: "Cykel tröskel", en: "Bike threshold" }, intervals: { sv: "Cykel intervaller", en: "Bike intervals" } },
  swim: { plain: { sv: "Sim", en: "Swim" }, easy: { sv: "Sim lugnt", en: "Easy swim" }, long: { sv: "Sim långpass", en: "Long swim" }, threshold: { sv: "Sim tröskel", en: "Swim threshold" }, intervals: { sv: "Sim intervaller", en: "Swim intervals" } },
};
/** The event's name: what the session is and its reps, `Cykel tröskel 3×12 min`. */
export function sportEventName(s: WorkoutSteps, sport: TriSport, effort: Effort | null, lang: StepLang): string {
  const rep = s.items.find((i) => i.kind === "repeat");
  return [NAME[sport][effort ?? "plain"][lang], rep?.kind === "repeat" ? `${rep.times}×${amountText(rep.work, "metric")}` : null].filter(Boolean).join(" ");
}

const AFTER: Record<Discipline, { sv: string; en: string }> = {
  run: { sv: "Direkt efter löpningen", en: "Right after the run" }, bike: { sv: "Direkt efter cykeln", en: "Right after the ride" }, swim: { sv: "Direkt efter simningen", en: "Right after the swim" },
};
/** The line that says a session follows straight on another: intervals.icu has no workout of two sports, so a brick is two events. */
export const brickNote = (first: Discipline, lang: StepLang): string => AFTER[first][lang];

/** Notes under a ride's or a swim's steps: a list in them would be read as more steps. */
export const plainNotes = (notes: string): string => notes.replace(/^([ \t]*)[-*]\s+/gm, "$1• ").replace(/^([ \t]*)(\d+)x[ \t]*$/gim, "$1$2 ×");
