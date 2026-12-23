import { useMemo } from "react";
import type { Band } from "../shared/stepedit";
import { stepRows, type RowTarget, type SportStepRow } from "../shared/steprows";
import { amountText, parseSteps, stepsSummary, stepsText, type ParsedSteps, type StepRefs, type WorkoutSteps } from "../shared/steps";
import type { Discipline, TriSport } from "../shared/types";
import { lang, t } from "./i18n";
import { useFmt } from "./prefs";

/*
 * Step text helpers for the client (docs/decisions/fartlek-structured-workouts.md). The rows the
 * runner edits live in sessionbuilder.tsx; the server parses the text again on save.
 */

const stepLang = lang === "sv" ? "sv" : "en";

export const BAND_COLOR: Record<Band, string> = {
  jog: "var(--border)", easy: "var(--type-easy)", steady: "var(--type-steady)", hard: "var(--type-threshold)", fast: "var(--type-intervals)",
};

/** Parse the text the way the server will, in the user's units. */
export function useParsedSteps(text: string, sport: Discipline = "run"): ParsedSteps {
  const fmt = useFmt();
  return useMemo(() => parseSteps(text, fmt.units, stepLang, sport), [text, fmt.units, sport]);
}

/** A week chip's short label for the steps (`3×8 min tröskel`). */
export function stepsSummaryFor(steps: WorkoutSteps | null, units: "metric" | "imperial"): string | null {
  return stepsSummary(steps, stepLang, units);
}

/** The steps as text in the user's language, for the field's starting value. */
export function stepsTextFor(steps: WorkoutSteps | null, units: "metric" | "imperial", sport: Discipline = "run"): string {
  return stepsText(steps, stepLang, units, sport);
}

/* ---------- A ride's or a swim's steps as a list ---------- */

type Fmt = Pick<ReturnType<typeof useFmt>, "units" | "metres" | "pace100">;
const range = (a: number | string, b: number | string) => (a === b ? String(a) : `${a}–${b}`);
const signed = (n: number) => (n < 0 ? `−${-n}` : `+${n}`);

function targetPart(x: RowTarget, fmt: Fmt): string {
  switch (x.kind) {
    case "word": return t(x.word === "easy" ? "tri.sessions.row.easy" : x.word === "rest" ? "tri.sessions.row.still" : "tri.sessions.row.free");
    case "watts": return t("tri.sessions.row.watts", { range: range(x.lo, x.hi) });
    case "pct": return t(x.ofFtp ? "tri.sessions.row.pctOf" : "tri.sessions.row.pct", { range: range(x.lo, x.hi) });
    case "pace100": return x.fast === x.slow ? fmt.pace100(x.fast) : `${fmt.pace100(x.fast).split("/")[0]}–${fmt.pace100(x.slow)}`;
    case "css": return x.lo === 0 && x.hi === 0 ? t("tri.sessions.row.css") : t("tri.sessions.row.cssOff", { off: range(signed(x.lo), signed(x.hi)) });
    case "zone": return t("tri.sessions.row.zone", { n: x.zone });
    case "hr": return t("tri.sessions.row.hr", { n: x.bpm });
  }
}

/** A row's two sides: `3 × 12 min` and `233–245 W · 95–100 %`. */
export function stepRowText(r: SportStepRow, fmt: Fmt): { left: string; right: string } {
  const amount = r.amount.m != null ? fmt.metres(r.amount.m) : amountText(r.amount, fmt.units);
  const left = r.label ? t(`tri.sessions.row.${r.label}`, { amount }) : r.times ? t("tri.sessions.row.reps", { n: r.times, amount }) : amount;
  return { left, right: r.target.map((x) => targetPart(x, fmt)).join(" · ") };
}

/** Where the numbers come from, or that they are missing: said as a fact, never as something to fix. Null when no step needs the threshold. */
function thresholdNote(rows: SportStepRow[], refs: StepRefs, sport: TriSport, fmt: ReturnType<typeof useFmt>): string | null {
  const uses = rows.some((r) => r.target.some((x) => x.kind === "pct" || x.kind === "css" || x.kind === "zone"));
  if (!uses) return null;
  if (sport === "bike") return refs.ftp ? t("tri.sessions.note.ftp", { ftp: fmt.watts(refs.ftp) }) : t("tri.sessions.note.noFtp");
  return refs.css ? t("tri.sessions.note.css", { css: fmt.pace100(refs.css) }) : t("tri.sessions.note.noCss");
}

/** The steps of a ride or a swim as the dialog lists them, with where the numbers come from under it. `note={false}` leaves that out. */
export function SportStepRows({ steps, refs, sport, note = true }: { steps: WorkoutSteps; refs: StepRefs; sport: TriSport; note?: boolean }) {
  const fmt = useFmt();
  const rows = stepRows(steps, refs, sport), under = note ? thresholdNote(rows, refs, sport, fmt) : null;
  return (
    <div className="space-y-1.5">
      <ul aria-label={t("tri.sessions.rows")} className="divide-y divide-border overflow-hidden rounded-md border border-border bg-card">
        {rows.map((r, i) => {
          const { left, right } = stepRowText(r, fmt);
          return (
            <li key={i} className="flex min-h-10 items-center gap-3 px-3 py-2">
              <span aria-hidden className="size-2.5 shrink-0 rounded-[3px]" style={{ background: BAND_COLOR[r.band] }} />
              <span className="min-w-0 flex-1 text-sm font-medium">{left}</span>
              <span className="text-right text-sm tabular-nums text-muted-foreground">{right}</span>
            </li>
          );
        })}
      </ul>
      {under && <p className="text-xs text-muted-foreground">{under}</p>}
    </div>
  );
}
