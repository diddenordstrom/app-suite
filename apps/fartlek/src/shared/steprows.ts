import { bandOf, type Band } from "./stepedit";
import { pace100Of, sportIntensity, wattsOf } from "./sportsteps";
import { flattenSteps, type StepDef, type StepRefs, type StepRole, type StepTarget, type WorkoutSteps } from "./steps";
import type { TriSport } from "./types";

/*
 * A ride's or a swim's steps as the short list the dialog shows (docs/decisions/fartlek-triathlon.md): one row per step, a repeat as
 * its reps and the rest between them. Only what is in each row; its words and number formats are the client's (`SportStepRows`).
 */

export type RowTarget =
  | { kind: "word"; word: "easy" | "rest" | "free" }
  | { kind: "watts"; lo: number; hi: number }
  /** Share of FTP; `ofFtp` when no watts stand beside it, so it says of what. */
  | { kind: "pct"; lo: number; hi: number; ofFtp: boolean }
  | { kind: "pace100"; fast: number; slow: number }
  | { kind: "css"; lo: number; hi: number }
  | { kind: "zone"; zone: number }
  | { kind: "hr"; bpm: number };

export interface SportStepRow {
  item: number;
  role: StepRole;
  /** What stands before the amount: its role, "rest" between reps, or nothing when the amount says enough. */
  label: "warmup" | "cooldown" | "rest" | "restBetween" | null;
  times: number | null;
  amount: Pick<StepDef, "km" | "min" | "m" | "s">;
  /** In order, the runner's own number first. */
  target: RowTarget[];
  band: Band;
}

/** What a target reads as: the numbers it stands for as they are written, not the wider window it is judged on. */
function targetOf(t: StepTarget | null, refs: StepRefs): RowTarget[] {
  switch (t?.kind) {
    case "easy": case "rest": return [{ kind: "word", word: t.kind }];
    case "ftp": {
      const pct = { kind: "pct" as const, lo: t.lo, hi: t.hi, ofFtp: !refs.ftp };
      return refs.ftp ? [{ kind: "watts", lo: Math.round((refs.ftp * t.lo) / 100), hi: Math.round((refs.ftp * t.hi) / 100) }, pct] : [pct];
    }
    case "watts": return [{ kind: "watts", lo: t.lo, hi: t.hi }];
    case "css": return refs.css ? [{ kind: "pace100", fast: refs.css + t.lo, slow: refs.css + t.hi }, { kind: "css", lo: t.lo, hi: t.hi }] : [{ kind: "css", lo: t.lo, hi: t.hi }];
    case "pace100": return [{ kind: "pace100", fast: t.sec, slow: t.sec }];
    case "zone": {
      const w = refs.sport === "bike" ? wattsOf(t, refs) : null, p = refs.sport === "swim" ? pace100Of(t, refs) : null;
      return [...(w ? [{ kind: "watts" as const, lo: w[0], hi: w[1] }] : p ? [{ kind: "pace100" as const, fast: p[0], slow: p[1] }] : []), { kind: "zone", zone: t.zone }];
    }
    case "hr": return [{ kind: "hr", bpm: t.bpm }];
    default: return [{ kind: "word", word: "free" }];
  }
}

export function stepRows(steps: WorkoutSteps, refs: StepRefs, sport: TriSport): SportStepRow[] {
  const mine = { ...refs, sport }, flat = flattenSteps(steps);
  const row = (item: number, role: StepRole, label: SportStepRow["label"], def: StepDef, times: number | null = null): SportStepRow => {
    const { target, km, min, m, s } = def;
    const amount = m != null ? { m } : s != null ? { s } : min != null ? { min } : { km };
    return { item, role, label, times, amount, target: targetOf(target, mine), band: bandOf(sportIntensity(target, mine, sport), target, sport) };
  };
  return steps.items.flatMap((it, i) => {
    if (it.kind === "repeat") return [row(i, "work", null, it.work, it.times), ...(it.rest && it.times > 1 ? [row(i, "recovery", "restBetween", it.rest)] : [])];
    const role = flat.find((f) => f.item === i)!.role;
    return [row(i, role, role === "warmup" || role === "cooldown" ? role : role === "recovery" ? "rest" : null, it.step)];
  });
}
