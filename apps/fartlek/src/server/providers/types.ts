import type { ISODate } from "../../shared/dates";
import type { Lap, Stream, Wellness } from "../../shared/types";

/** Ingestion sits behind this interface (D19): Garmin, intervals.icu, Strava and FIT upload. */
export interface ProviderActivity {
  id: string;
  name: string;
  typeKey: string;
  startTimeLocal: string;
  distanceM: number;
  durationS: number;
  avgHr: number | null;
  maxHr: number | null;
  elevationGain: number | null;
  zoneSecs: [number, number, number, number, number] | null;
  /** The provider's event type, `race` for races (Garmin's eventType.typeKey); null when it has none. */
  eventType?: string | null;
}

/** `fit` is the raw FIT file when the provider has one; it is kept so a later change can re-parse locally instead of resyncing. */
export interface ProviderDetail { laps: Lap[]; stream: Stream | null; fit?: Uint8Array }

export interface Provider {
  name: string;
  pageSize: number;
  /** Newest first. Page 0 is the latest. */
  activities(page: number): Promise<ProviderActivity[]>;
  detail(id: string): Promise<ProviderDetail>;
  /** Recovery per day. Left out by a source that has none (Strava): the stored wellness is then left alone. */
  wellness?(dates: ISODate[]): Promise<Wellness[]>;
  /**
   * Only add activities, never change ones already stored: for a fallback source (intervals.icu) whose
   * numbers differ a little from Garmin's own, so switching source doesn't rewrite history.
   */
  addOnly?: boolean;
  /** Running VO2max per day, when the provider estimates it. */
  vo2max?(from: ISODate, to: ISODate): Promise<DayVo2max[]>;
  /** The runner's running shoes, as gear set up at the source. Optional: only some sources have gear. */
  shoes?(): Promise<ProviderShoe[]>;
}

/** One pair of running shoes as the source has it (docs/decisions/fartlek-wrapped.md). */
export interface ProviderShoe {
  id: string;
  name: string;
  model: string | null;
  distanceM: number;
  /** The runner's own limit for the pair, in metres, when set. */
  limitM: number | null;
  firstUsed: ISODate | null;
  retired: boolean;
}

export interface DayVo2max { date: ISODate; value: number }
