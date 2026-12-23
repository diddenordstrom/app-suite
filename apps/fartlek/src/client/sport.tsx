import type { SportKey } from "@/shared/sportweek";
import { TypeIcon, type IconKey } from "./typeicon";
import { t } from "./i18n";

/*
 * A sport's name, icon and colours in one place (docs/decisions/fartlek-triathlon.md): rows, bars and settings that set the
 * sports side by side. The name is always written beside the colour, never colour alone.
 */

const ICON: Record<SportKey, IconKey> = { run: "run", bike: "ride", swim: "pool", swimrun: "swimrun", gym: "strength", other: "other" };

/** The sport's icon in its colour (running as a runner in lavender; a planned run keeps its type's icon). */
export const SportIcon = ({ sport, className = "size-5" }: { sport: SportKey; className?: string }) => <TypeIcon icon={ICON[sport]} className={className} />;

export const sportName = (s: SportKey) => t(`tri.sport.${s}`);

/** Colours as CSS values: the line or solid fill, the soft fill of something planned, and the one for text. Other sports share the gym's grey. */
const token = (s: SportKey) => `--sport-${s === "other" ? "gym" : s}`;
export const sportColor = (s: SportKey) => `var(${token(s)})`;
export const sportSoft = (s: SportKey) => `var(${token(s)}-soft)`;
export const sportText = (s: SportKey) => `var(${token(s)}-foreground)`;
