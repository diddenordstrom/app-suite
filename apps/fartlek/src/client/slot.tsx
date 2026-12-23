import { plannedSecs } from "@/shared/sportweek";
import type { TriSport, Workout } from "@/shared/types";
import { SLOTS, type Slot } from "@/shared/slot";
import { plannedLoad, type PlannedLoadInput, type SportRefs } from "@/shared/load";
import { sumInTime, timeOf } from "@/shared/plannerview";
import type { PlanRefs } from "@/shared/sportweek";
import { plannedKmOf } from "@/shared/compliance";
import { refsThreshold } from "@/shared/stepedit";
import type { StepRefs } from "@/shared/steps";
import { t } from "./i18n";
import { useApi } from "./http";
import { useFmt, useSettings } from "./prefs";
import { cn } from "./ui";

/* Two sessions a day (docs/decisions/fartlek-two-sessions-a-day.md): the time-of-day choice and what the day adds up to. */

export const slotName = (s: Slot) => t(`slot.${s}`);

/** A session this one can go straight after, to make a brick of the two (docs/decisions/fartlek-triathlon.md). */
export interface AfterChoice { id: number; label: string }

/** Morning, lunch or afternoon; a second tap on the chosen one takes it away again. `after`: beside them, straight after another session. */
export function SlotChips({ value, onChange, after = [], afterId = null, onAfter }: {
  value: Slot | null; onChange: (s: Slot | null) => void; after?: AfterChoice[]; afterId?: number | null; onAfter?: (id: number | null) => void;
}) {
  const chip = (key: string | number, label: string, on: boolean, onClick: () => void) => (
    <button key={key} type="button" aria-pressed={on} onClick={onClick}
      className={cn("inline-flex min-h-10 items-center justify-center rounded-full border text-sm font-medium focus-visible:outline-2 focus-visible:outline-ring", after.length ? "min-w-12 px-3" : "min-w-16 px-4",
        on ? "border-primary bg-accent text-accent-foreground" : "border-border bg-card hover:bg-accent")}>{label}</button>
  );
  return (
    <div role="group" aria-label={t("slot.label")} className="flex flex-wrap gap-1.5">
      {SLOTS.map((x) => chip(x, slotName(x), value === x, () => onChange(value === x ? null : x)))}
      {after.map((x) => chip(x.id, x.label, afterId === x.id, () => onAfter?.(afterId === x.id ? null : x.id)))}
    </div>
  );
}

/** The runner's thresholds and, for the sports that are on, FTP and CSS; `sports` is null while they load. */
export function usePlanThresholds(): { run: StepRefs | null; sports: SportRefs | null } {
  const { settings: { sports } } = useSettings();
  const { data: run } = useApi<StepRefs>("/workouts/step-refs");
  const of = (s: TriSport) => (sports.includes(s) ? `/workouts/step-refs?sport=${s}` : null);
  const bike = useApi<StepRefs>(of("bike")).data, swim = useApi<StepRefs>(of("swim")).data;
  if ((sports.includes("bike") && !bike) || (sports.includes("swim") && !swim)) return { run, sports: null };
  const ref = (r: StepRefs | null) => (r ? { ftp: r.ftp ?? null, css: r.css ?? null, hr: r.thresholdHr } : null);
  return { run, sports: { bike: ref(bike), swim: ref(swim) } };
}

/** What a session's time is worked out from when it only has a distance; null while it loads. */
export function usePlanRefs(): PlanRefs | null {
  const { run, sports } = usePlanThresholds();
  return run && sports ? { thresholdPace: run.thresholdPace, css: sports.swim?.css ?? null } : null;
}

/** The planned load of a day's sessions; null until the runner's threshold is known. */
export function useDayLoad(): ((ws: PlannedLoadInput[]) => number) | null {
  const { run, sports } = usePlanThresholds();
  return run && sports ? (ws) => ws.reduce((sum, w) => sum + plannedLoad(w, refsThreshold(run), sports), 0) : null;
}

/** What a day with two sessions adds up to: the km, or in a week with more than running the time, and on wider screens the load too. */
export function DaySum({ workouts, narrow = false, mixed = false }: { workouts: Workout[]; narrow?: boolean; mixed?: boolean }) {
  const fmt = useFmt();
  const load = useDayLoad(), refs = usePlanRefs();
  const km = Math.round(workouts.reduce((sum, w) => sum + plannedKmOf(w), 0) * 10) / 10;
  const time = mixed && refs && sumInTime(workouts) ? timeOf(workouts, refs) : null;
  const sum = time ? (!time.s ? null : workouts.every((w) => plannedSecs(w, refs!).s) ? fmt.hours(time.s) : t("tri.planner.atLeast", { time: fmt.hours(time.s) })) : km ? fmt.dist(km, km % 1 ? 1 : 0) : null;
  const about = time?.estimated ? { title: t("tri.planner.estimated") } : {};
  if (narrow) return sum && <span className="text-xs text-muted-foreground tabular-nums md:hidden" {...about}>{sum}</span>;
  return <span className="hidden shrink-0 text-xs text-muted-foreground tabular-nums md:inline" {...about}>{[sum, load && t("slot.dayLoad", { load: load(workouts) })].filter(Boolean).join(" · ")}</span>;
}
