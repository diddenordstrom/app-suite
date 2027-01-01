import { EVENT_KINDS, type EventKind } from "./events";
import type { Kp } from "./rare";
import type { Ring, Spot } from "./spots";
import type { Tle } from "./station";

/** Something found: on what date, and if one likes, where and a few words. */
export interface Find { id: string; date: string; place: string; note: string }
export interface Prefs {
  /** A town's id, or a position of one's own (places.ts). */
  place: string;
  /** Not told later than this, and not about what is best later. */
  latest: string;
  /** What is wanted in the calendar, here and in the phone's own. */
  events: EventKind[];
}
export const DEFAULT_PREFS: Prefs = { place: "stockholm", latest: "23:00", events: [...EVENT_KINDS] };
/** The link that the phone's own calendar subscribes to. */
export type CalendarResponse = { enabled: false } | { enabled: true; url: string; /** When a calendar last asked for it. */ fetchedAt: number | null };
export const LATEST = ["20:00", "21:00", "22:00", "23:00"] as const;
export const MAX_PLACE = 40;
export const MAX_NOTE = 200;
export interface StateResponse { finds: Find[]; prefs: Prefs; spots: Spot[] }
/** Cloud cover in percent, hour by hour from `start` (ms). Empty when it could not be fetched. */
export interface CloudsResponse { place: string; start: number; cover: (number | null)[] }
/** How much brighter than nature the sky is there (light.ts); null when unknown. */
export interface LightResponse { place: string; ratio: number | null }
/** How much darker it gets farther off, a step at a time (spots.ts). Empty when unknown. */
export interface NearbyResponse { place: string; rings: Ring[] }
/** How disturbed the earth's magnetic field is expected to be (rare.ts). Empty when it could not be fetched. */
export interface AuroraResponse { kp: Kp }
/** The space station's orbit; null when it could not be fetched. */
export interface StationResponse { tle: Tle | null }
/** As the night wants them. */
export const cloudMap = (c: Pick<CloudsResponse, "start" | "cover">): Map<number, number> => new Map(c.cover.flatMap((v, i) => (v === null ? [] : [[c.start + i * 3600_000, v] as const])));
