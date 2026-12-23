import { disciplineOf } from "./sports";
import { segmentSums } from "./swimrun";
import { isSwimrunType, type Activity, type SportChoice } from "./types";

/*
 * The runner's equipment (docs/decisions/fartlek-equipment.md): what each kind is counted in, which sports it belongs to and what
 * one session puts on it. Shoes wear by the step and a bike by the road, so km; goggles by time in the water, so hours.
 */

export const GEAR_KINDS = ["shoes", "goggles", "bike", "other"] as const;
export type GearKind = (typeof GEAR_KINDS)[number];
export const GEAR_UNITS = ["km", "h", "session"] as const;
export type GearUnit = (typeof GEAR_UNITS)[number];
export const GEAR_SPORTS = ["run", "swim", "bike", "swimrun"] as const;
export type GearSport = (typeof GEAR_SPORTS)[number];

/** The unit a kind is always counted in; null when the runner picks it. */
export const KIND_UNIT: Record<GearKind, GearUnit | null> = { shoes: "km", goggles: "h", bike: "km", other: null };
/** The sports a kind can be used in. */
export const KIND_SPORTS: Record<GearKind, readonly GearSport[]> = { shoes: ["run", "swimrun"], goggles: ["swim", "swimrun"], bike: ["bike"], other: GEAR_SPORTS };
/** A session has one pair of shoes, one pair of goggles and one bike, but any number of other things. */
export const isSingle = (k: GearKind) => k !== "other";

/** Amounts are stored in metres, seconds and sessions; this many make one of the unit shown. */
export const UNIT_SIZE: Record<GearUnit, number> = { km: 1000, h: 3600, session: 1 };
/** As shown: km and hours to 0.1, sessions whole. */
export const toUnit = (n: number, u: GearUnit) => (u === "session" ? Math.round(n) : Math.round((n / UNIT_SIZE[u]) * 10) / 10);

/** The sports gear can be used in with these choices on: running always is. */
export const gearSportsOn = (sports: readonly SportChoice[]): GearSport[] => GEAR_SPORTS.filter((s) => s === "run" || sports.includes(s));
/** The kinds there is a sport for; "other" always. */
export const kindsOn = (sports: readonly SportChoice[]): GearKind[] => { const on = gearSportsOn(sports); return GEAR_KINDS.filter((k) => KIND_SPORTS[k].some((s) => on.includes(s))); };

type Done = Pick<Activity, "typeKey" | "isRun" | "distanceM" | "durationS" | "swimS" | "segments">;

/** The sport a session's gear goes by; null for a gym session, a walk and everything else. */
export const gearSportOf = (a: Pick<Activity, "typeKey" | "isRun">): GearSport | null => (isSwimrunType(a.typeKey) ? "swimrun" : a.isRun ? "run" : disciplineOf(a.typeKey));

/**
 * What a session puts on a thing, in metres, seconds or sessions. In a swimrun shoes take the legs on foot and goggles the legs in the
 * water. Null when that can't be read: goggles in a swimrun without legs. Shoes then take the whole distance, which is mostly run.
 */
export function gearUse(a: Done, g: { kind: GearKind; unit: GearUnit }): number | null {
  if (g.unit === "session") return 1;
  const sums = a.segments?.length ? segmentSums(a.segments) : null;
  if (g.kind === "shoes") return sums ? sums.runM : a.distanceM;
  if (g.kind === "goggles") return sums ? sums.swimS : isSwimrunType(a.typeKey) ? null : a.swimS ?? a.durationS;
  return g.unit === "km" ? a.distanceM : a.durationS;
}

/** A thing on a session, or one to choose for it. */
export interface GearOption { id: string; name: string; kind: GearKind; unit: GearUnit; amount: number }
export interface GearOnActivity extends GearOption {
  /** The bike this part came along with; null for what is picked itself. */
  via: string | null;
  /** What this session added, in the thing's unit. Null when it can't be read, or when `before`. */
  added: number | null;
  /** The session is from before the thing's starting amount was given, which already holds it. */
  before: boolean;
}
export interface ActivityGear { sport: GearSport; on: GearOnActivity[]; options: GearOption[] }

export interface GearRow {
  id: string;
  /** "manual" things can be edited and picked; shoes from a sync are read-only. */
  source: string;
  kind: GearKind;
  unit: GearUnit;
  name: string;
  model: string | null;
  /** The total: what it was given plus the sessions since, in its unit. */
  amount: number;
  limit: number | null;
  /** The day the starting amount was given, which is where counting starts. */
  since: string | null;
  retired: boolean;
  /** New sessions in these sports get it by themselves. */
  defaultFor: GearSport[];
  /** The bike a part sits on. */
  hostId: string | null;
  sessions: number;
  lastUsed: string | null;
}
