import { CROSS_SPORTS } from "./types";

/** What can be logged by hand: a run, the other sports of a cross session, and the gym (docs/decisions/fartlek-light-mode.md). */
export const MANUAL_SPORTS = ["run", ...CROSS_SPORTS, "strength"] as const;
export type ManualSport = (typeof MANUAL_SPORTS)[number];

/** The watch activity type a hand-logged session is stored as, so the rest of Fartlek reads it like a synced one. */
export const MANUAL_TYPE_KEYS: Record<ManualSport, string> = {
  run: "running", swim: "lap_swimming", bike: "cycling", elliptical: "elliptical", row: "indoor_rowing",
  ski: "cross_country_skiing", yoga: "yoga", swimrun: "swimrun", other: "other", strength: "strength_training",
};
