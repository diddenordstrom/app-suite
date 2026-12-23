import type { ISODate } from "../../shared/dates";
import type { Discipline, Lap, Stream, SwimDetail, Wellness, Segment } from "../../shared/types";

/** Ingestion sits behind this interface (D19): Garmin first; Strava and FIT upload can be added later. */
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
  /** A swim's time in the water and its whole time with the rests, s, when the source tells them apart; `durationS` stays what it always was. */
  swimTime?: { swumS: number; wholeS: number } | null;
}

/** Which activity a FIT file is read for: a file of several sports holds them all. */
export interface FitHint {
  sport?: Discipline;
  /** The activity's own start, `2026-11-01 07:00:00`, for a sport that comes twice in the file. */
  startLocal?: string;
  /** Read the file as a swimrun while swimrun is picked: `listed` when the source calls it one, `maybe` when only the file can say. */
  swimrun?: "listed" | "maybe";
}

/** `fit` is the raw FIT file when the provider has one; it is kept so a later change can re-parse locally instead of resyncing. */
export interface ProviderDetail { laps: Lap[]; stream: Stream | null; fit?: Uint8Array; /** Only on a swim. */ swim?: SwimDetail | null; /** A ride's watts by the watch's own totals, only when its records have none. */ power?: { avg: number; np: number | null }; /** A swimrun's stretches; null when the file's can't be told apart. Missing on everything else. */ segments?: Segment[] | null }

export interface Provider {
  name: string;
  pageSize: number;
  /** Newest first. Page 0 is the latest. */
  activities(page: number): Promise<ProviderActivity[]>;
  detail(id: string, hint?: FitHint | null): Promise<ProviderDetail>;
  wellness(dates: ISODate[]): Promise<Wellness[]>;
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
