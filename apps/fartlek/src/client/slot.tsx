import type { Workout } from "@/shared/types";
import { SLOTS, type Slot } from "@/shared/slot";
import { plannedLoad, type PlannedLoadInput } from "@/shared/load";
import { plannedKmOf } from "@/shared/compliance";
import { refsThreshold } from "@/shared/stepedit";
import type { StepRefs } from "@/shared/steps";
import { t } from "./i18n";
import { useApi } from "./http";
import { useFmt } from "./prefs";
import { cn } from "./ui";

/* Two sessions a day (docs/decisions/fartlek-two-sessions-a-day.md): the time-of-day choice and what the day adds up to. */

export const slotName = (s: Slot) => t(`slot.${s}`);

/** Morning, lunch or afternoon; a second tap on the chosen one takes it away again. */
export function SlotChips({ value, onChange }: { value: Slot | null; onChange: (s: Slot | null) => void }) {
  return (
    <div role="group" aria-label={t("slot.label")} className="flex flex-wrap gap-1.5">
      {SLOTS.map((x) => (
        <button key={x} type="button" aria-pressed={value === x} onClick={() => onChange(value === x ? null : x)}
          className={cn("inline-flex min-h-10 min-w-16 items-center justify-center rounded-full border px-4 text-sm font-medium focus-visible:outline-2 focus-visible:outline-ring",
            value === x ? "border-primary bg-accent text-accent-foreground" : "border-border bg-card hover:bg-accent")}>{slotName(x)}</button>
      ))}
    </div>
  );
}

/** The planned load of a day's sessions; null until the runner's threshold is known. */
export function useDayLoad(): ((ws: PlannedLoadInput[]) => number) | null {
  const { data: refs } = useApi<StepRefs>("/workouts/step-refs");
  return refs ? (ws) => ws.reduce((sum, w) => sum + plannedLoad(w, refsThreshold(refs)), 0) : null;
}

/** What a day with two sessions adds up to: the km, and on wider screens the load too. */
export function DaySum({ workouts, narrow = false }: { workouts: Workout[]; narrow?: boolean }) {
  const fmt = useFmt();
  const load = useDayLoad();
  const km = Math.round(workouts.reduce((sum, w) => sum + plannedKmOf(w), 0) * 10) / 10;
  const dist = km ? fmt.dist(km, km % 1 ? 1 : 0) : null;
  if (narrow) return dist && <span className="text-xs text-muted-foreground tabular-nums md:hidden">{dist}</span>;
  return <span className="hidden shrink-0 text-xs text-muted-foreground tabular-nums md:inline">{[dist, load && t("slot.dayLoad", { load: load(workouts) })].filter(Boolean).join(" · ")}</span>;
}
