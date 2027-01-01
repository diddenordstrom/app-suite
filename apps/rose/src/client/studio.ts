import type { Point } from "@/shared/draw";
import type { Grid } from "@/shared/heights";
import type { Peak } from "@/shared/names";
import type { View } from "@/shared/places";

/** A way to draw on a print; most are one line, some come in pieces. Metres from the middle of the place. */
export interface Track { slug: string; title: string; facts: string; note?: string; /** The row under the title when nothing else is written. */ under: string; lines: Point[][] }

/** What the studio needs to know of a place, be it one from the wall or one of somebody's own. */
export interface Ground {
  /** Changes with everything that changes the ground: place, crop and scale. */
  id: string;
  name: string;
  /** The row under the title when there is no trail. */
  under: string;
  view: View;
  grid: Grid;
  tracks: readonly Track[];
  borders: readonly (readonly Point[])[];
  standard: number;
  /** Peaks that can be named; null while they are being looked for. */
  peaks: readonly Peak[] | null;
}
