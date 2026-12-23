import type { ReactNode } from "react";
import { cn } from "./ui";
import { courseAmount, fmtDay, sportSession, workoutName, workoutText } from "./bits";
import { usePlanThresholds } from "./slot";
import { stepRowText, stepsSummaryFor } from "./steps";
import { stepRows } from "@/shared/steprows";
import { useFmt } from "./prefs";
import { MarkIcon, SoFarBar, markOf } from "./progress";
import { SportIcon, sportColor, sportName } from "./sport";
import { locale, t } from "./i18n";
import { fmtPlanMin } from "@/shared/format";
import { disciplineOf, effortOf, workoutDiscipline } from "@/shared/sports";
import type { SportWeekRow } from "@/shared/sportweek";
import type { Activity, Discipline, Workout } from "@/shared/types";

/* The planner's words and rows for a week with more than running (docs/decisions/fartlek-triathlon.md): each sport in its own unit. */

type Fmt = ReturnType<typeof useFmt>;
const km = (fmt: Fmt) => (n: number) => fmt.dist(n, Number.isInteger(fmt.distNum(n)) ? 0 : 1);

/** A planned session's own amount: a swim's metres, a ride's or the gym's time, a run's km. Empty when it has none. */
export function planAmount(w: Workout, fmt: Fmt): string {
  const time = w.durationMin != null ? fmtPlanMin(w.durationMin) : "";
  if (effortOf(w)) return workoutText(w, km(fmt)).slice(workoutName(w).length + 3);
  if (w.course) return courseAmount(w.course, km(fmt)) || time;
  return w.distanceKm != null ? km(fmt)(w.distanceKm) : time;
}
export const planText = (w: Workout, fmt: Fmt): string => [workoutName(w), planAmount(w, fmt)].filter(Boolean).join(" · ");

/** A sport as a word in a sentence ("cykling"), not the short name in a legend. */
export const sportWord = (d: Discipline) => (d === "run" ? sportName("run") : t(`sport.${d}`)).toLocaleLowerCase(locale);

/** The session on its own line: "Tröskel, löpning". A session that is no sport of the three stands by its name. */
export function sessionTitle(w: Workout): string {
  const d = workoutDiscipline(w), ride = sportSession(w);
  if (ride) return t("tri.home.title", { session: t(`tri.effort.${ride.effort}`), sport: sportWord(ride.sport) });
  return d === "run" ? t("tri.home.title", { session: workoutName(w), sport: sportWord("run") }) : workoutName(w);
}

/** A session's repeats in one line: a ride's and a swim's in the runner's own numbers ("3 × 12 min, 233–245 W", "8 × 100 m i CSS"), a run's as always. */
export function useRepsLine(): (w: Workout) => string | null {
  const fmt = useFmt(), { sports } = usePlanThresholds();
  return (w) => {
    const ride = sportSession(w);
    if (!ride || !w.steps) return stepsSummaryFor(w.steps, fmt.units);
    const own = sports?.[ride.sport];
    const row = stepRows(w.steps, { sport: ride.sport, thresholdPace: null, thresholdHr: own?.hr ?? null, easyPace: null, zones: null, ftp: own?.ftp ?? null, css: own?.css ?? null }, ride.sport).find((r) => r.times);
    if (!row) return null;
    const css = row.target.find((x) => x.kind === "css" && x.lo === 0 && x.hi === 0);
    const { left, right } = stepRowText({ ...row, target: css ? [css] : row.target.slice(0, 1) }, fmt);
    return css ? t("tri.planner.repsAt", { reps: left, at: right }) : right ? `${left}, ${right}` : left;
  };
}

/** The runs a suggestion takes out of a brick: said before it is saved, since the ride they follow stays. */
export function ReplacedBricks({ kept = [], replaces }: { kept?: Workout[]; replaces: Workout[] }) {
  const fmt = useFmt(), gone = replaces.filter((w) => w.brickOf != null && kept.some((k) => k.id === w.brickOf));
  if (!gone.length) return null;
  return (
    <p className="text-sm text-muted-foreground">
      <span className="font-medium text-foreground">{t("tri.planner.replacesTitle")}.</span>{" "}
      {gone.map((w) => t("tri.planner.replaces", { session: planText(w, fmt), after: afterText(kept.find((k) => k.id === w.brickOf)!), day: fmtDay(w.date, { weekday: "long" }) })).join(" ")}
    </p>
  );
}

/** What was done, in the sport's own numbers: `78 min · 212 W`, `1 800 m · 45 min`, `9 km · 52 min`. */
export function resultText(a: Activity, fmt: Fmt): string {
  const time = fmtPlanMin(a.durationS / 60), d = a.isRun ? "run" : disciplineOf(a.typeKey);
  if (d === "bike") return [time, a.avgPower ? fmt.watts(a.avgPower) : null].filter(Boolean).join(" · ");
  if (d === "swim") return [a.distanceM > 0 ? fmt.metres(a.distanceM) : null, time].filter(Boolean).join(" · ");
  if (d === "run") return `${km(fmt)(Math.round(a.distanceM / 100) / 10)} · ${time}`;
  return time;
}

/** "efter cykeln", for the second half of a brick. */
export const afterText = (first: Pick<Workout, "type" | "sport">): string => t(`tri.planner.after.${workoutDiscipline(first) ?? "run"}`);

export interface SportLine { sport: Discipline; done: number; soFar: number; total: number; text: (n: number) => string; unit: string; /** What in the sums is worked out. */ note?: string }
/** Rows for the three sports; gym and the rest only count in the time. `run`: the week's own km, which know its target. */
export function sportLines(rows: SportWeekRow[], fmt: Fmt, run?: { done: number; soFar: number; total: number }): SportLine[] {
  return rows.flatMap((r): SportLine[] => {
    if (r.sport === "swim") return [{ sport: "swim", done: r.doneM, soFar: r.soFarM, total: r.weekM, text: (n) => fmt.metres(n).replace(/\sm$/, ""), unit: "m", ...(r.metresGuessed ? { note: t("tri.planner.metresGuessed") } : {}) }];
    if (r.sport === "bike") return [{ sport: "bike", done: r.doneS, soFar: r.soFarS, total: r.weekS, text: (n) => fmt.hours(n).replace(/\sh$/, ""), unit: "h", ...(r.estimated ? { note: t("tri.planner.estimated") } : {}) }];
    if (r.sport === "run") return [{ sport: "run", ...(run ?? { done: r.doneM / 1000, soFar: r.soFarM / 1000, total: r.weekM / 1000 }), text: (n) => fmt.num(n), unit: fmt.unit }];
    return [];
  });
}

/** One row per sport: its bar with a tick at "so far", done / so far in its own unit, and the whole week or month under. */
export function SportRows({ lines, finished, of, className }: { lines: SportLine[]; finished: boolean; /** "av {n}" */ of: (n: string) => string; className?: string }) {
  // A sport whose sessions have no amount has nothing to show yet; one that was done without being planned has no plan to be set against.
  const shown = lines.filter((l) => l.done > 0 || l.total > 0);
  if (!shown.length) return null;
  return (
    <ul className={cn("divide-y divide-border rounded-xl bg-card px-3.5 py-1", className)}>
      {shown.map((l) => {
        const due = finished ? l.total : l.soFar;
        return (
          <li key={l.sport} className="grid grid-cols-[18px_62px_minmax(0,1fr)_minmax(7.375rem,auto)] items-center gap-x-2.5 py-[9px]" title={l.note}>
            <SportIcon sport={l.sport} className="size-[17px]" />
            <span className="text-sm font-medium">{sportName(l.sport)}</span>
            {l.total > 0 ? <SoFarBar done={l.done} soFar={due} total={l.total} color={sportColor(l.sport)} /> : <span />}
            <span className="text-right tabular-nums">
              <span className="block whitespace-nowrap text-sm leading-[18px]"><b className="font-bold">{l.text(l.done)}</b><span className="text-muted-foreground">{l.total > 0 && ` / ${l.text(due)}`}{"\u00a0"}{l.unit}</span></span>
              <span className="flex items-center justify-end gap-1 text-xs text-muted-foreground">{l.total > 0 ? <><MarkIcon mark={markOf(l.done, due, finished)} />{of(`${l.text(l.total)}\u00a0${l.unit}`)}</> : t("tri.planner.beside")}</span>
            </span>
          </li>
        );
      })}
    </ul>
  );
}

/** The same sums in the month calendar's narrow first column: icon, done / whole week. */
export function SportSums({ lines }: { lines: SportLine[] }) {
  return (
    <ul className="space-y-0.5 tabular-nums">
      {lines.map((l) => (
        <li key={l.sport} className="flex items-center gap-1.5">
          <SportIcon sport={l.sport} className="size-3.5" /><span className="sr-only">{sportName(l.sport)}</span>
          <span className="whitespace-nowrap"><b className="font-semibold text-foreground">{l.text(l.done)}</b> / {l.text(l.total)}{"\u00a0"}{l.unit}</span>
        </li>
      ))}
    </ul>
  );
}

/** A line of advice or arithmetic on the soft ground the dialogs use. */
export const Note = ({ children }: { children: ReactNode }) => <p className="rounded-xl bg-muted px-3 py-2.5 text-[13px] leading-[18px] text-muted-foreground">{children}</p>;
