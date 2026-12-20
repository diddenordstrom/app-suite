import type { ComponentType } from "react";
import { ActivityScreen, BlockScreen, FuelScreen, GymScreen, LoadScreen, PaceScreen, RaceScreen, ToolsScreen, WeekScreen } from "./screens";

/**
 * The feature sections of the Fartlek page, in order: each one's copy (`fartlek.landing.feature.<id>.*`),
 * the live Fartlek screen beside it and the frame it sits in. `tall` screens get their text at the top,
 * sticky while the screen scrolls past; `scroll` screens scroll inside a phone of normal height. `link`: a path in Fartlek the section links to
 * (`fartlek.landing.feature.<id>.link`). Remove an entry to drop a section.
 */
export const FEATURES = [
  { id: "load", frame: "card", Screen: LoadScreen },
  { id: "pace", frame: "card", Screen: PaceScreen },
  { id: "race", frame: "card", Screen: RaceScreen },
  { id: "week", frame: "phone", Screen: WeekScreen },
  { id: "block", frame: "card", Screen: BlockScreen },
  { id: "activity", frame: "card", Screen: ActivityScreen, tall: true },
  { id: "fuel", frame: "card", Screen: FuelScreen },
  { id: "gym", frame: "phone", Screen: GymScreen },
  { id: "tools", frame: "phone", Screen: ToolsScreen, scroll: true, link: "/tools/pace" },
] as const satisfies readonly { id: string; frame: "phone" | "card"; Screen: ComponentType; tall?: boolean; scroll?: boolean; link?: string }[];
