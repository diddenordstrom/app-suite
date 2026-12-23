import { cn } from "./ui";
import { crossSportOf, isStrengthType, RUN_WORKOUT_TYPES, type Activity, type CrossSport, type Discipline, type Workout, type WorkoutType } from "@/shared/types";
import { sportSession, TYPE_COLOR } from "./bits";

/**
 * One icon per session type, and per sport for cross-training (docs/decisions/fartlek-cross-sports.md). Line icons
 * in the type's colour, so the colour code the dots gave stays; the type is always written beside it as well.
 */
export type IconKey = Exclude<WorkoutType, "cross"> | CrossSport | "run" | "ride" | "pool";

const WAVES = ["M2 6c.6.5 1.2 1 2.5 1C7 7 7 5 9.5 5c2.6 0 2.4 2 5 2 2.5 0 2.5-2 5-2 1.3 0 1.9.5 2.5 1",
  "M2 12c.6.5 1.2 1 2.5 1 2.5 0 2.5-2 5-2 2.6 0 2.4 2 5 2 2.5 0 2.5-2 5-2 1.3 0 1.9.5 2.5 1",
  "M2 18c.6.5 1.2 1 2.5 1 2.5 0 2.5-2 5-2 2.6 0 2.4 2 5 2 2.5 0 2.5-2 5-2 1.3 0 1.9.5 2.5 1"];
const BIKE = ["M2 17.5a3.5 3.5 0 1 0 7 0a3.5 3.5 0 1 0-7 0", "M15 17.5a3.5 3.5 0 1 0 7 0a3.5 3.5 0 1 0-7 0", "M14 5a1 1 0 1 0 2 0a1 1 0 1 0-2 0", "M12 17.5V14l-3-3 4-3 2 3h2"];

const PATHS: Record<IconKey, string[]> = {
  // Footprints.
  easy: ["M4 16v-2.38C4 11.5 3 10.5 3 8c0-2.72 1.5-6 4.5-6C9.37 2 10 3.8 10 5.5c0 3.11-2 5.66-2 8.68V16a2 2 0 1 1-4 0Z",
    "M20 20v-2.38c0-2.12 1-3.12 1-5.62 0-2.72-1.5-6-4.5-6C14.63 6 14 7.8 14 9.5c0 3.11 2 5.66 2 8.68V20a2 2 0 1 0 4 0Z"],
  // A winding route.
  long: ["M9 19h8.5a3.5 3.5 0 0 0 0-7h-11a3.5 3.5 0 0 1 0-7H15", "M3 19a3 3 0 1 0 6 0a3 3 0 1 0-6 0", "M15 5a3 3 0 1 0 6 0a3 3 0 1 0-6 0"],
  // A gauge.
  threshold: ["m12 14 4-4", "M3.34 19a10 10 0 1 1 17.32 0"],
  // A bolt.
  intervals: ["M13 2 4 14h7l-1 8 9-12h-7z"],
  // A route that goes up and down: varied pace.
  fartlek: ["M3 17l5-6 4 4 5-8 4 5"],
  // A flag.
  race: ["M4 15s1-1 4-1 5 2 8 2 4-1 4-1V3s-1 1-4 1-5-2-8-2-4 1-4 1z", "M4 22v-7"],
  // A dumbbell.
  strength: ["m6.5 6.5 11 11", "m21 21-1-1", "m3 3 1 1", "m18 22 4-4", "m2 6 4-4", "m3 10 7-7", "m14 21 7-7"],
  // A moon.
  rest: ["M12 3a6 6 0 0 0 9 9 9 9 0 1 1-9-9Z"],
  // Waves.
  swim: WAVES,
  // A bicycle.
  bike: BIKE,
  // An elliptical's pedal path.
  elliptical: ["M3 12a9 5 0 1 0 18 0a9 5 0 1 0-18 0", "M8 12h8"],
  // An oar on the water.
  row: ["M3 19h18", "M5 16 17 4", "M14 7l3 3"],
  // Two skis and a pole.
  ski: ["M3 20h18", "m7 20 4-14", "m13 20 4-14"],
  // A lotus.
  yoga: ["M12 20c-4 0-8-2-9-6 3-1 6 0 9 2 3-2 6-3 9-2-1 4-5 6-9 6Z", "M12 16c-2-2-3-5-2-9 1 0 2 1 2 1s1-1 2-1c1 4 0 7-2 9Z"],
  // A runner mid-stride: running as a sport, beside the other two.
  run: ["M13.2 4.5a1.8 1.8 0 1 0 3.6 0a1.8 1.8 0 1 0-3.6 0", "m13.5 8.5-2.5 5 3.5 3-1 4.5", "m11 13.5-3 3.5-3.5.5", "m13.5 8.5-3.5 1.5-1.5 3", "m13.5 8.5 3.5 2.5 2.5-1"],
  // A ride and a swim as sports of their own, in their own colours; `bike` and `swim` above are cross-training, in its grey.
  ride: BIKE,
  pool: WAVES,
  // A runner over a wave.
  swimrun: ["M13.2 3.5a1.8 1.8 0 1 0 3.6 0a1.8 1.8 0 1 0-3.6 0", "m13.5 7-2.5 4 3.5 2.5-1 3", "m13.5 7-3.5 1-1.5 3", "m13.5 7 3 2.5 3-.5", "M2 20c.6.5 1.2 1 2.5 1 2.5 0 2.5-2 5-2 2.6 0 2.4 2 5 2 2.5 0 2.5-2 5-2 1.3 0 1.9.5 2.5 1"],
  // A plus in a circle.
  other: ["M3 12a9 9 0 1 0 18 0a9 9 0 1 0-18 0", "M8 12h8", "M12 8v8"],
};

/** A sport's own icon and colour, for a ride or swim that is more than cross-training. */
export const SPORT_ICON: Record<Discipline, IconKey> = { run: "run", bike: "ride", swim: "pool" };

/** The icon for a planned session: its type, or its sport for cross-training (none named = "other"). A ride or swim with an effort has the sport's own colour. */
export function workoutIconKey(w: Pick<Workout, "type" | "sport" | "effort">): IconKey {
  const ride = sportSession(w);
  if (ride) return SPORT_ICON[ride.sport];
  return w.type === "cross" ? w.sport ?? "other" : w.type;
}

/**
 * The icon for an activity: the planned run it filled, else threshold when flagged and easy otherwise;
 * gym for strength, and the sport for everything else.
 */
export function activityIconKey(a: Pick<Activity, "typeKey" | "isRun" | "thresholdFlag">, planned: Pick<Workout, "type" | "sport"> | null): IconKey {
  if (isStrengthType(a.typeKey)) return "strength";
  if (!a.isRun) return crossSportOf(a.typeKey);
  if (a.thresholdFlag) return "threshold";
  return planned && RUN_WORKOUT_TYPES.includes(planned.type) ? planned.type as IconKey : "easy";
}

const SPORT_COLOR: Partial<Record<IconKey, string>> = { run: "var(--sport-run)", ride: "var(--sport-bike)", pool: "var(--sport-swim)", swimrun: "var(--sport-swimrun)" };
const colorOf = (k: IconKey) => SPORT_COLOR[k] ?? (k in TYPE_COLOR ? TYPE_COLOR[k as WorkoutType] : TYPE_COLOR.cross);

/** The bare icon, in the type's colour. Rest uses the muted text colour: its own (the border) is too faint for a line. */
export function TypeIcon({ icon, className }: { icon: IconKey; className?: string }) {
  return (
    <svg viewBox="0 0 24 24" aria-hidden className={cn("shrink-0", className)} fill="none" stroke="currentColor" strokeWidth={1.9} strokeLinecap="round" strokeLinejoin="round"
      style={{ color: icon === "rest" ? "var(--muted-foreground)" : colorOf(icon) }}>
      {PATHS[icon].map((d) => <path key={d} d={d} />)}
    </svg>
  );
}

/** The icon on a soft tile of its colour, for lists. */
export function TypeTile({ icon, className }: { icon: IconKey; className?: string }) {
  const c = icon === "rest" ? "var(--muted-foreground)" : colorOf(icon);
  return (
    <span aria-hidden className={cn("grid size-9 shrink-0 place-items-center rounded-lg", className)} style={{ background: `color-mix(in oklab, ${c} 16%, transparent)` }}>
      <TypeIcon icon={icon} className="size-5" />
    </span>
  );
}
